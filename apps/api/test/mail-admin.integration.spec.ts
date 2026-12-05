import { beforeAll, expect, test } from "bun:test";
import { db, GoogleSyncStatus } from "@crm/db";
import { plainMailDocument } from "@crm/db/mail-content";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import { MailAdminService } from "../src/mail-admin/mail-admin.service";
import { MailLibraryService } from "../src/mail-library/mail-library.service";
import { mailFixture } from "./support/mail-fixture";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();

const owner = "owned-mail-admin-owner";
const admin = "owned-mail-admin-admin";
const member = "owned-mail-admin-member";
const disabled = "owned-mail-admin-disabled";
const outsider = "owned-mail-admin-outsider";
const directory = new MailAdminService(db);
const library = new MailLibraryService(db);

beforeAll(async () => {
	for (const id of [WORKSPACE_ID, "somewhere-else"]) {
		await db.organization.create({
			data: { id, name: id, slug: id, createdAt: new Date() },
		});
	}
	for (const [id, role, name] of [
		[owner, "owner", "Workspace Owner"],
		[admin, "admin", "Workspace Admin"],
		[member, "member", "Binding Member"],
		[disabled, "admin", "Disabled Admin"],
		[outsider, "owner", "Other Workspace Owner"],
	] as const) {
		await db.user.create({
			data: {
				id,
				name,
				email: `${id}@example.test`,
				disabledAt: id === disabled ? new Date() : null,
			},
		});
		await db.member.create({
			data: {
				id,
				userId: id,
				organizationId: id === outsider ? "somewhere-else" : WORKSPACE_ID,
				role,
				createdAt: new Date(),
			},
		});
	}
	await db.mailboxAccount.createMany({
		data: [
			{ userId: owner, email: "p%literal@example.test", provider: "ZOHO" },
			{
				userId: member,
				email: "healthy@example.test",
				provider: "ZOHO",
				status: GoogleSyncStatus.RUNNING,
				encryptedPassword: "not-a-real-credential",
			},
			{
				userId: member,
				email: "error@example.test",
				provider: "ZOHO",
				lastError: "synthetic error containing identifying detail",
			},
			{
				userId: member,
				email: "reconnect@example.test",
				provider: "ZOHO",
				status: GoogleSyncStatus.NEEDS_RECONNECT,
			},
			{
				userId: member,
				email: "failed@example.test",
				provider: "ZOHO",
				status: GoogleSyncStatus.FAILED,
			},
			{
				userId: member,
				email: "off@example.test",
				provider: "ZOHO",
				enabled: false,
			},
			{
				userId: disabled,
				email: "disabled-owner@example.test",
				provider: "ZOHO",
			},
			{ userId: outsider, email: "external@example.test", provider: "ZOHO" },
			...Array.from({ length: 21 }, (_, index) => ({
				userId: member,
				email: `page-${String(index).padStart(2, "0")}@example.test`,
				provider: "ZOHO",
			})),
		],
	});
});

test("workspace admins see directory metadata and a management link only for their own mailbox", async () => {
	await expect(directory.bindings(member, 1, "")).rejects.toBeInstanceOf(
		ForbiddenException,
	);
	await expect(directory.bindings(disabled, 1, "")).rejects.toBeInstanceOf(
		ForbiddenException,
	);
	await expect(directory.bindings(outsider, 1, "")).rejects.toBeInstanceOf(
		ForbiddenException,
	);
	expect(await directory.bindings(admin, 1, "healthy")).toEqual({
		rows: [
			{
				email: "healthy@example.test",
				status: "NORMAL",
				owner: "Binding Member",
			},
		],
		total: 1,
		pageSize: 20,
	});
	for (const search of [
		"error",
		"reconnect",
		"failed",
		"off@",
		"disabled-owner",
	]) {
		const result = await directory.bindings(owner, 1, search);
		expect(result.total).toBe(1);
		expect(result.rows[0]?.status).toBe("ABNORMAL");
		expect(Object.keys(result.rows[0] ?? {}).sort()).toEqual([
			"email",
			"owner",
			"status",
		]);
	}
	expect((await directory.bindings(owner, 1, "external")).total).toBe(0);
	const own = await db.mailboxAccount.findFirstOrThrow({
		where: { userId: owner, email: "p%literal@example.test" },
		select: { id: true },
	});
	expect(
		(await directory.bindings(owner, 1, "p%literal")).rows[0]?.manageAccountId,
	).toBe(own.id);
	expect(
		(await directory.bindings(admin, 1, "p%literal")).rows[0]?.manageAccountId,
	).toBeUndefined();
});

test("email or owner search is case insensitive and paginates a stable result", async () => {
	const first = await directory.bindings(admin, 1, "bInDiNg MeMbEr");
	const second = await directory.bindings(admin, 2, "bInDiNg MeMbEr");
	expect(first.total).toBe(26);
	expect(first.rows).toHaveLength(20);
	expect(second.rows).toHaveLength(6);
	expect(
		new Set([...first.rows, ...second.rows].map(({ email }) => email)).size,
	).toBe(26);
	expect((await directory.bindings(admin, 3, "Binding Member")).rows).toEqual(
		[],
	);
	expect((await directory.bindings(admin, 1, "%")).rows).toEqual([
		{
			email: "p%literal@example.test",
			owner: "Workspace Owner",
			status: "NORMAL",
		},
	]);
});

test("team templates keep existing visibility, version guards and admin-only writes", async () => {
	const shared = {
		name: "Company template",
		subject: "Company subject",
		document: plainMailDocument("Test team template body"),
		scope: "TEAM" as const,
		confirmTeamSharing: true,
	};
	const team = await library.saveTemplate(shared, admin);
	const personal = await library.saveTemplate(
		{ ...shared, scope: "PERSONAL", name: "Personal template" },
		member,
	);
	expect(
		(await library.list({ scope: "TEAM" }, member)).rows.map((row) => row.id),
	).toEqual([team.id]);
	expect(
		(await library.list({ scope: "TEAM" }, admin)).rows.map((row) => row.id),
	).toEqual([team.id]);
	await expect(library.saveTemplate(shared, member)).rejects.toBeInstanceOf(
		ForbiddenException,
	);
	await expect(
		library.removeTemplate(team.id, team.version, member),
	).rejects.toBeInstanceOf(ForbiddenException);
	const updated = await library.saveTemplate(
		{
			...shared,
			id: team.id,
			expectedVersion: team.version,
			name: "Updated company template",
		},
		owner,
	);
	expect(updated.version).toBe(team.version + 1);
	await expect(
		library.removeTemplate(team.id, team.version, admin),
	).rejects.toBeInstanceOf(ConflictException);
	await library.removeTemplate(team.id, updated.version, admin);
	expect((await library.list({ scope: "TEAM" }, member)).rows).toEqual([]);
	expect(
		(await library.list({ scope: "PERSONAL" }, member)).rows.map(
			(row) => row.id,
		),
	).toEqual([personal.id]);
});

test("the authenticated endpoint denies member access and returns the metadata-only contract for admins", async () => {
	const fixture = mailFixture();
	try {
		await fixture.start();
		const [fixtureAdmin, fixtureMember] = fixture.current.actors;
		if (!fixtureAdmin || !fixtureMember)
			throw new Error("Missing test accounts");
		for (const [userId, role] of [
			[fixtureAdmin, "admin"],
			[fixtureMember, "member"],
		] as const)
			await db.member.update({
				where: {
					organizationId_userId: { organizationId: WORKSPACE_ID, userId },
				},
				data: { role },
			});
		const denied = await fixture.rpc(
			"mailAdmin.bindings",
			{ q: "healthy" },
			false,
			1,
		);
		expect(denied.status).toBe(403);
		const allowed = await fixture.rpc("mailAdmin.bindings", { q: "healthy" });
		expect(allowed.status).toBe(200);
		expect(allowed.data).toEqual({
			rows: [
				{
					email: "healthy@example.test",
					status: "NORMAL",
					owner: "Binding Member",
				},
			],
			total: 1,
			pageSize: 20,
		});
		expect(
			(await fetch(`${fixture.current.url}/api/trpc/mailAdmin.bindings`))
				.status,
		).toBe(401);
	} finally {
		await fixture.stop();
	}
}, 35000);

test("customer creation shows effective per-mailbox settings and only the mailbox owner can change them", async () => {
	const fixture = mailFixture();
	try {
		await fixture.start();
		const [fixtureAdmin, fixtureMember] = fixture.current.actors;
		if (!fixtureAdmin || !fixtureMember)
			throw new Error("Missing test accounts");
		for (const [userId, role] of [
			[fixtureAdmin, "admin"],
			[fixtureMember, "member"],
		] as const) {
			await db.member.update({
				where: {
					organizationId_userId: { organizationId: WORKSPACE_ID, userId },
				},
				data: { role },
			});
		}
		const legacy = await db.zohoMailbox.create({
			data: {
				userId: fixtureMember,
				email: "wp12-zoho@example.test",
				encryptedPassword: "synthetic",
				autoCreate: true,
			},
		});
		const gmail = await db.mailboxAccount.create({
			data: {
				userId: fixtureMember,
				provider: "GMAIL",
				email: "wp12-gmail@example.test",
				autoCreate: true,
				lastError: "synthetic mail error",
			},
		});
		const gmailSync = await db.mailboxSync.create({
			data: {
				userId: fixtureMember,
				mailboxAccountId: gmail.id,
				source: "gmail",
			},
		});
		const input = { q: "WP12-" };
		expect(
			(await fixture.rpc("mailAdmin.customerCreation", input, false, 1)).status,
		).toBe(403);
		expect(
			(
				await fetch(
					`${fixture.current.url}/api/trpc/mailAdmin.customerCreation`,
				)
			).status,
		).toBe(401);
		for (const actor of [member, disabled, outsider]) {
			await expect(
				directory.customerCreation(actor, 1, ""),
			).rejects.toBeInstanceOf(ForbiddenException);
		}
		const read = () => fixture.rpc("mailAdmin.customerCreation", input);
		const memberName = (
			await db.user.findUniqueOrThrow({ where: { id: fixtureMember } })
		).name;
		const gmailRow = {
			email: gmail.email,
			owner: memberName,
			autoCreate: false,
		};
		const zohoRow = {
			email: legacy.email,
			owner: memberName,
			autoCreate: true,
		};
		expect(await read()).toEqual({
			status: 200,
			data: { rows: [gmailRow, zohoRow], total: 2, pageSize: 20 },
		});
		expect(
			await db.mailboxAccount.count({
				where: { legacyZohoMailboxId: legacy.id },
			}),
		).toBe(0);
		expect(
			(await directory.customerCreation(owner, 1, "external@")).total,
		).toBe(0);
		expect(
			(await directory.customerCreation(owner, 2, "page-")).rows,
		).toHaveLength(1);
		expect((await directory.customerCreation(owner, 1, "%")).total).toBe(1);

		const list = await fixture.rpc<{
			items: { id: string; autoCreate: boolean }[];
		}>("mailAccounts.list", undefined, false, 1);
		expect(list.data.items.find(({ id }) => id === gmail.id)?.autoCreate).toBe(
			false,
		);
		const zoho = await db.mailboxAccount.findUniqueOrThrow({
			where: { legacyZohoMailboxId: legacy.id },
		});
		await db.mailboxAccount.update({
			where: { id: zoho.id },
			data: { autoCreate: false },
		});
		expect(await read()).toEqual({
			status: 200,
			data: { rows: [gmailRow, zohoRow], total: 2, pageSize: 20 },
		});
		const change = {
			accountId: gmail.id,
			version: gmail.version,
			autoCreate: true,
		};
		expect(
			(await fixture.rpc("mailAccounts.update", change, true)).status,
		).toBe(404);
		expect(
			(await fixture.rpc("mailAccounts.update", change, true, 1)).status,
		).toBe(200);
		expect(
			(await fixture.rpc("mailAccounts.update", change, true, 1)).status,
		).toBe(409);
		expect(
			(
				await fixture.rpc(
					"mailAccounts.update",
					{
						accountId: zoho.id,
						version: zoho.version,
						autoCreate: false,
					},
					true,
					1,
				)
			).status,
		).toBe(200);
		expect(
			(await db.mailboxSync.findUniqueOrThrow({ where: { id: gmailSync.id } }))
				.autoCreate,
		).toBe(true);
		expect(
			(await db.zohoMailbox.findUniqueOrThrow({ where: { id: legacy.id } }))
				.autoCreate,
		).toBe(false);
		expect(await read()).toEqual({
			status: 200,
			data: {
				rows: [
					{ ...gmailRow, autoCreate: true },
					{ ...zohoRow, autoCreate: false },
				],
				total: 2,
				pageSize: 20,
			},
		});
	} finally {
		await fixture.stop();
	}
}, 35000);

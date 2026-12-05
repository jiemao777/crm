import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { db, type Prisma } from "@crm/db";
import {
	defaultMailPreferences,
	type MailComposePreferenceKey,
	type MailPreferenceOverride,
} from "@crm/db/mail-preferences";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { MailLibraryService } from "../src/mail-library/mail-library.service";
import { MailSettingsService } from "../src/mail-settings/mail-settings.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
if (
	process.env.MAIL_SENDING_ENABLED !== "false" ||
	process.env.MAIL_AUTO_SYNC_ENABLED !== "false" ||
	process.env.AGENT_BACKGROUND_TASKS_ENABLED !== "false"
)
	throw new Error("Mail and Agent background work must be disabled.");

const run = `mail-compose-preferences-${randomUUID()}`;
const actor = `${run}-actor`;
const foreign = `${run}-foreign`;
const users = [actor, foreign];
const roleId = `${run}-role`;
const readonlyRoleId = `${run}-readonly-role`;
const primary = `${run}-primary`;
const secondary = `${run}-secondary`;
const foreignAccount = `${run}-foreign-account`;
const guarded = accessDatabase(db);
const access = new AccessService(guarded);
const settings = new MailSettingsService(
	guarded,
	new MailLibraryService(guarded),
);
let beforePolicy: Prisma.AccessPolicyGetPayload<object> | null = null;
let capturedPolicy = false;
let createdWorkspace = false;

async function scoped<T>(
	path: string,
	mutation: boolean,
	operation: () => Promise<T>,
) {
	const context = await access.requestContext(actor, path, mutation);
	return context ? withAccess(context, operation) : operation();
}
async function read(mailboxAccountId?: string) {
	return scoped("mailSettings.preferences", false, () =>
		settings.preferences({ mailboxAccountId }, actor),
	);
}
async function save(
	values: MailPreferenceOverride,
	mailboxAccountId?: string,
	inherit?: MailComposePreferenceKey[],
) {
	const expectedVersion = (await read()).version;
	return scoped("mailSettings.savePreferences", true, () =>
		settings.savePreferences(
			{ expectedVersion, settings: values, mailboxAccountId, inherit },
			actor,
		),
	);
}

beforeAll(async () => {
	beforePolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
	});
	capturedPolicy = true;
	if (!(await db.organization.findUnique({ where: { id: WORKSPACE_ID } }))) {
		createdWorkspace = true;
		await db.organization.create({
			data: {
				id: WORKSPACE_ID,
				name: "Compose preference fixture",
				slug: "compose-preference-fixture",
				createdAt: new Date(),
			},
		});
	}
	await db.accessRole.createMany({
		data: [
			{
				id: roleId,
				name: roleId,
				grants: [
					{ resource: "mail", action: "read", scope: "own" },
					{ resource: "mail", action: "update", scope: "own" },
				],
			},
			{
				id: readonlyRoleId,
				name: readonlyRoleId,
				grants: [{ resource: "mail", action: "read", scope: "own" }],
			},
		],
	});
	for (const userId of users) {
		await db.user.create({
			data: { id: userId, name: userId, email: `${userId}@example.test` },
		});
		await db.member.create({
			data: {
				id: `${userId}-member`,
				userId,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({ data: { userId, roleIds: [roleId] } });
	}
	await db.mailboxAccount.createMany({
		data: [
			{
				id: primary,
				userId: actor,
				provider: "IMAP",
				email: `${actor}@example.test`,
				smtpHost: "smtp.example.test",
				encryptedPassword: "synthetic-no-network",
			},
			{
				id: secondary,
				userId: actor,
				provider: "GMAIL",
				email: `gmail-${actor}@example.test`,
				enabled: false,
			},
			{
				id: foreignAccount,
				userId: foreign,
				provider: "IMAP",
				email: `${foreign}@example.test`,
				smtpHost: "smtp.example.test",
				encryptedPassword: "synthetic-no-network",
			},
		],
	});
	await db.mailboxAccountGrant.create({
		data: {
			mailboxAccountId: foreignAccount,
			recipientId: actor,
			canRead: true,
			canSend: true,
			canDownload: true,
		},
	});
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
});

afterAll(async () => {
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.member.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.accessRole.deleteMany({
		where: { id: { in: [roleId, readonlyRoleId] } },
	});
	if (capturedPolicy) {
		if (beforePolicy)
			await db.accessPolicy.upsert({
				where: { id: WORKSPACE_ID },
				create: beforePolicy,
				update: beforePolicy,
			});
		else await db.accessPolicy.deleteMany({ where: { id: WORKSPACE_ID } });
	}
	if (
		createdWorkspace &&
		!(await db.member.count({ where: { organizationId: WORKSPACE_ID } }))
	)
		await db.organization.deleteMany({ where: { id: WORKSPACE_ID } });
	for (const remaining of [
		await db.user.count({ where: { id: { in: users } } }),
		await db.accessMember.count({ where: { userId: { in: users } } }),
		await db.member.count({ where: { userId: { in: users } } }),
		await db.accessRole.count({
			where: { id: { in: [roleId, readonlyRoleId] } },
		}),
		await db.mailPreference.count({ where: { userId: { in: users } } }),
		await db.mailboxAccount.count({ where: { userId: { in: users } } }),
		await db.mailboxAccountGrant.count({
			where: { recipientId: { in: users } },
		}),
		await db.accessAudit.count({ where: { actorId: { in: users } } }),
	])
		expect(remaining).toBe(0);
	if (capturedPolicy)
		expect(
			await db.accessPolicy.findUnique({ where: { id: WORKSPACE_ID } }),
		).toEqual(beforePolicy);
});

describe("persistent personal compose preference defaults", () => {
	it("upgrades legacy JSON on read without losing unrelated values or overrides", async () => {
		const { defaultCc, defaultBcc, defaultTracking, pasteFormat, ...legacy } =
			defaultMailPreferences();
		expect([defaultCc, defaultBcc, defaultTracking, pasteFormat]).toEqual([
			[],
			[],
			false,
			"preserve",
		]);
		await db.mailPreference.create({
			data: {
				userId: actor,
				settings: {
					defaults: { ...legacy, fontFamily: "Arial", pageSize: 25 },
					accounts: { [primary]: { fontColor: "#0A6AFF" } },
				},
			},
		});
		expect((await read()).effective).toMatchObject({
			fontFamily: "Arial",
			pageSize: 25,
			defaultCc: [],
			defaultBcc: [],
			defaultTracking: false,
			pasteFormat: "preserve",
		});
		expect((await read(primary)).effective.fontColor).toBe("#0A6AFF");
		await save({ readingMode: "list" });
		expect((await read()).effective).toMatchObject({
			fontFamily: "Arial",
			pageSize: 25,
			readingMode: "list",
			pasteFormat: "preserve",
		});
		expect((await read(primary)).override).toEqual({ fontColor: "#0A6AFF" });
	});
	it("normalizes and persists personal cc, bcc, tracking and paste defaults", async () => {
		await save({
			defaultCc: [" SALES@EXAMPLE.TEST ", "sales@example.test"],
			defaultBcc: [" Archive@Example.Test ", "archive@example.test"],
			defaultTracking: true,
			pasteFormat: "ask",
		});
		const fresh = new MailSettingsService(
			guarded,
			new MailLibraryService(guarded),
		);
		const result = await scoped("mailSettings.preferences", false, () =>
			fresh.preferences({}, actor),
		);
		expect(result.effective).toMatchObject({
			defaultCc: ["sales@example.test"],
			defaultBcc: ["archive@example.test"],
			defaultTracking: true,
			pasteFormat: "ask",
		});
		expect((await read(primary)).effective).toMatchObject({
			defaultCc: ["sales@example.test"],
			defaultBcc: ["archive@example.test"],
			defaultTracking: true,
			pasteFormat: "ask",
		});
		expect(await db.mailPreference.count({ where: { userId: foreign } })).toBe(
			0,
		);
	});
	it("persists explicit empty and false account values without changing inherited personal defaults", async () => {
		await save(
			{
				defaultCc: [],
				defaultBcc: [],
				defaultTracking: false,
				pasteFormat: "plain",
			},
			primary,
		);
		expect((await read(primary)).override).toEqual({
			defaultCc: [],
			defaultBcc: [],
			defaultTracking: false,
			pasteFormat: "plain",
		});
		expect((await read(primary)).effective).toMatchObject({
			defaultCc: [],
			defaultBcc: [],
			defaultTracking: false,
			pasteFormat: "plain",
		});
		expect((await read()).effective).toMatchObject({
			defaultCc: ["sales@example.test"],
			defaultBcc: ["archive@example.test"],
			defaultTracking: true,
			pasteFormat: "ask",
		});
	});
	it("preserves new account fields when old clients save old fields and permits explicit per-field inheritance", async () => {
		await save({ fontFamily: "Verdana" }, primary);
		expect((await read(primary)).override).toEqual({
			fontFamily: "Verdana",
			defaultCc: [],
			defaultBcc: [],
			defaultTracking: false,
			pasteFormat: "plain",
		});
		await save({ fontFamily: "Calibri" }, primary, [
			"defaultCc",
			"defaultTracking",
		]);
		expect((await read(primary)).override).toEqual({
			fontFamily: "Calibri",
			defaultBcc: [],
			pasteFormat: "plain",
		});
		expect((await read(primary)).effective).toMatchObject({
			defaultCc: ["sales@example.test"],
			defaultBcc: [],
			defaultTracking: true,
			pasteFormat: "plain",
		});
		const before = await db.mailPreference.findUnique({
			where: { userId: actor },
		});
		await expect(
			save({ defaultCc: [] }, primary, ["defaultCc"]),
		).rejects.toBeInstanceOf(BadRequestException);
		expect(
			await db.mailPreference.findUnique({ where: { userId: actor } }),
		).toEqual(before);
	});
	it("keeps existing optimistic CAS and restores full inheritance through account reset", async () => {
		const stale = (await read()).version;
		await save({ mergeSubjectPrefixes: false });
		const before = await db.mailPreference.findUnique({
			where: { userId: actor },
		});
		await expect(
			scoped("mailSettings.savePreferences", true, () =>
				settings.savePreferences(
					{ expectedVersion: stale, settings: { defaultTracking: false } },
					actor,
				),
			),
		).rejects.toBeInstanceOf(ConflictException);
		expect(
			await db.mailPreference.findUnique({ where: { userId: actor } }),
		).toEqual(before);
		const expectedVersion = (await read()).version;
		await scoped("mailSettings.resetAccountPreferences", true, () =>
			settings.resetAccountPreferences(
				{ mailboxAccountId: primary, expectedVersion },
				actor,
			),
		);
		expect((await read(primary)).override).toEqual({});
		expect((await read(primary)).hasOverride).toBe(false);
		expect((await read(primary)).effective).toMatchObject({
			defaultCc: ["sales@example.test"],
			defaultBcc: ["archive@example.test"],
			defaultTracking: true,
			pasteFormat: "ask",
		});
	});
	it("rejects invalid addresses and inappropriate inheritance without changing stored settings", async () => {
		const before = await db.mailPreference.findUnique({
			where: { userId: actor },
		});
		for (const values of [
			{ defaultCc: ["not-an-email"] },
			{
				defaultBcc: Array.from(
					{ length: 51 },
					(_, i) => `recipient${i}@example.test`,
				),
			},
		])
			await expect(save(values)).rejects.toBeInstanceOf(BadRequestException);
		await expect(save({}, undefined, ["pasteFormat"])).rejects.toBeInstanceOf(
			BadRequestException,
		);
		expect(
			await db.mailPreference.findUnique({ where: { userId: actor } }),
		).toEqual(before);
	});
	it("keeps all compose preferences private to owned accounts despite explicit mailbox grants", async () => {
		const before = await db.mailPreference.findUnique({
			where: { userId: actor },
		});
		await expect(read(foreignAccount)).rejects.toBeInstanceOf(
			NotFoundException,
		);
		await expect(
			save({ defaultCc: [] }, foreignAccount),
		).rejects.toBeInstanceOf(NotFoundException);
		await expect(
			scoped("mailSettings.resetAccountPreferences", true, () =>
				settings.resetAccountPreferences(
					{
						mailboxAccountId: foreignAccount,
						expectedVersion: before?.version ?? null,
					},
					actor,
				),
			),
		).rejects.toBeInstanceOf(NotFoundException);
		const options = await scoped("mailSettings.options", false, () =>
			settings.options(actor),
		);
		expect(options.accounts.map((account) => account.id).sort()).toEqual(
			[primary, secondary].sort(),
		);
		expect(JSON.stringify(options)).not.toContain("synthetic-no-network");
		expect(
			await db.mailPreference.findUnique({ where: { userId: actor } }),
		).toEqual(before);
		await save(
			{ defaultCc: [], defaultTracking: false, pasteFormat: "preserve" },
			secondary,
		);
		expect((await read(secondary)).effective).toMatchObject({
			defaultCc: [],
			defaultTracking: false,
			pasteFormat: "preserve",
		});
	});
	it("requires fresh role and active membership for reads and settings mutations", async () => {
		const before = await db.mailPreference.findUnique({
			where: { userId: actor },
		});
		await db.accessMember.update({
			where: { userId: actor },
			data: { roleIds: [readonlyRoleId] },
		});
		try {
			expect((await read()).effective.defaultTracking).toBe(true);
			await expect(save({ defaultTracking: false })).rejects.toBeInstanceOf(
				ForbiddenException,
			);
		} finally {
			await db.accessMember.update({
				where: { userId: actor },
				data: { roleIds: [roleId] },
			});
		}
		await db.user.update({
			where: { id: actor },
			data: { disabledAt: new Date() },
		});
		try {
			await expect(read()).rejects.toBeInstanceOf(ForbiddenException);
			await expect(save({ defaultTracking: false })).rejects.toBeInstanceOf(
				ForbiddenException,
			);
		} finally {
			await db.user.update({
				where: { id: actor },
				data: { disabledAt: null },
			});
		}
		expect(
			await db.mailPreference.findUnique({ where: { userId: actor } }),
		).toEqual(before);
	});
});

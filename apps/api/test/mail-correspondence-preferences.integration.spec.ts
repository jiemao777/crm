import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { defaultCustomerDuplicatePolicy } from "@crm/db/customer-duplicate-policy";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { mailCollisions } from "../src/google/mail-collision";
import { correspondenceMessageIds } from "../src/mail/mail-correspondence";
import {
	countMailFolders,
	listMailThreads,
	mailListScope,
} from "../src/mail/mail-list";
import { MailLibraryService } from "../src/mail-library/mail-library.service";
import { MailSettingsService } from "../src/mail-settings/mail-settings.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned database required");
if (
	process.env.MAIL_SENDING_ENABLED !== "false" ||
	process.env.MAIL_AUTO_SYNC_ENABLED !== "false"
)
	throw Error("Sending and sync must be disabled");

test("identity classification, collision boundaries and executable preferences use real scoped records", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Mail identity fixture",
			slug: "mail-identity",
			createdAt: new Date(),
		},
	});
	for (const id of ["actor", "colleague", "disabled"]) {
		await db.user.create({
			data: {
				id,
				name: id,
				email: `${id}@staff.test`,
				disabledAt: id === "disabled" ? new Date() : null,
			},
		});
		await db.member.create({
			data: {
				id: `${id}-member`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
	}
	await db.mailboxAccount.create({
		data: {
			id: "actor-box",
			userId: "actor",
			provider: "IMAP",
			email: "alias@staff.test",
		},
	});
	await db.mailboxAccount.create({
		data: {
			id: "colleague-box",
			userId: "colleague",
			provider: "IMAP",
			email: "coworker-alias@staff.test",
		},
	});
	await db.company.create({
		data: {
			id: "customer",
			name: "Visible customer",
			customerType: "CUSTOMER",
			email: "buyer@buyer.test",
			ownerId: "actor",
		},
	});
	await db.customerFollower.createMany({
		data: [
			{ companyId: "customer", userId: "colleague" },
			{ companyId: "customer", userId: "disabled" },
		],
	});
	await db.company.create({
		data: {
			id: "hidden-customer",
			name: "Secret customer",
			customerType: "CUSTOMER",
			email: "hidden@secret.test",
			ownerId: "colleague",
		},
	});
	await db.contact.create({
		data: {
			id: "book-contact",
			firstName: "Book",
			lastName: "Contact",
			email: "book@book.test",
			ownerId: "actor",
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	await db.accessRole.create({
		data: {
			id: "reader",
			name: "Reader",
			grants: [
				{ resource: "mail", action: "read", scope: "own" },
				{ resource: "mail", action: "update", scope: "own" },
				{ resource: "company", action: "read", scope: "own" },
				{ resource: "contact", action: "read", scope: "own" },
			],
		},
	});
	await db.accessMember.create({
		data: { userId: "actor", roleIds: ["reader"] },
	});
	const now = new Date("2026-10-10T00:00:00Z");
	for (const [id, from, direction, recipients] of [
		["buyer", "BUYER@buyer.test", "INBOUND", []],
		["staff", "coworker-alias@staff.test", "INBOUND", []],
		["book", "BOOK@book.test", "INBOUND", []],
		["hidden", "hidden@secret.test", "INBOUND", []],
		["disabled-mail", "disabled@staff.test", "INBOUND", []],
		[
			"multi",
			"alias@staff.test",
			"OUTBOUND",
			[
				{ kind: "to", email: "coworker-alias@staff.test" },
				{ kind: "cc", email: "buyer@buyer.test" },
			],
		],
	] as const) {
		await db.emailThread.create({
			data: {
				id: `${id}-thread`,
				rootMessageId: `${id}@fixture.test`,
				firstMessageAt: now,
				lastMessageAt: now,
				messageCount: 1,
			},
		});
		await db.emailMessage.create({
			data: {
				id,
				threadId: `${id}-thread`,
				rfcMessageId: `${id}@fixture.test`,
				syncedByUserId: "actor",
				fromEmail: from,
				direction,
				recipients: [...recipients],
				subject: id,
				sentAt: now,
			},
		});
		await db.emailMessageSync.create({
			data: {
				messageId: id,
				userId: "actor",
				mailboxAccountId: "actor-box",
				source: "IMAP",
				direction,
				providerSent: direction === "OUTBOUND",
			},
		});
	}
	const identities = await correspondenceMessageIds(db, "actor");
	expect(identities.get("buyer")).toBe("CUSTOMER");
	expect(identities.get("staff")).toBe("COLLEAGUE");
	expect(identities.get("book")).toBe("ADDRESS_BOOK");
	expect(identities.get("hidden")).toBe("OTHER");
	expect(identities.get("disabled-mail")).toBe("OTHER");
	expect(identities.get("multi")).toBe("CUSTOMER");
	const pageIdentities = await correspondenceMessageIds(db, "actor", [
		"buyer",
		"staff",
		"book",
		"hidden",
		"multi",
	]);
	expect([...pageIdentities].sort()).toEqual(
		[...identities].filter(([id]) => id !== "disabled-mail").sort(),
	);
	expect((await correspondenceMessageIds(db, "actor", [])).size).toBe(0);
	const largeInbox = [
		"multi",
		...Array.from({ length: 33000 }, (_, i) => `missing-${i}`),
	];
	expect([
		...(await correspondenceMessageIds(db, "actor", largeInbox)),
	]).toEqual([["multi", "CUSTOMER"]]);
	const customerList = await listMailThreads(
		db,
		{ folder: "all", correspondence: "CUSTOMER" },
		"actor",
	);
	expect(customerList.threads.map((row) => row.id).sort()).toEqual([
		"buyer-thread",
		"multi-thread",
	]);
	expect(
		customerList.threads.every((row) => row.correspondence === "CUSTOMER"),
	).toBe(true);
	await db.emailDraft.create({
		data: { id: "bulk-draft", userId: "actor", to: [], cc: [], bcc: [] },
	});
	await db.emailSendAttempt.create({
		data: {
			id: "bulk-attempt",
			userId: "actor",
			draftId: "bulk-draft",
			messageId: "multi@fixture.test",
			outcome: "ACCEPTED",
			snapshot: {},
		},
	});
	await db.mailBulkJob.create({
		data: {
			id: "bulk-job",
			userId: "actor",
			sourceDraftId: "bulk-draft",
			subject: "bulk",
		},
	});
	await db.mailSendJob.create({
		data: {
			id: "bulk-item",
			userId: "actor",
			draftId: "bulk-draft",
			bulkId: "bulk-job",
			attemptId: "bulk-attempt",
			scheduledAt: now,
			contentVersion: "test",
			attachmentIds: [],
			expectedSender: "alias@staff.test",
			permissions: {},
		},
	});
	expect(
		(
			await listMailThreads(db, { folder: "all", bulkOnly: true }, "actor")
		).threads.map((row) => row.id),
	).toEqual(["multi-thread"]);
	expect(
		(
			await listMailThreads(db, { folder: "all", excludeBulk: true }, "actor")
		).threads.some((row) => row.id === "multi-thread"),
	).toBe(false);
	const counts = await countMailFolders(db, "actor", mailListScope("actor"));
	expect(
		counts.find((row) => row.kind === "IDENTITY" && row.path === "CUSTOMER")
			?.total,
	).toBe(1);
	expect(
		counts.find((row) => row.kind === "IDENTITY" && row.path === "CUSTOMER")
			?.unread,
	).toBe(1);
	await db.emailMessage.update({
		where: { id: "buyer" },
		data: { isRead: true },
	});
	expect(
		(await countMailFolders(db, "actor", mailListScope("actor"))).find(
			(row) => row.path === "CUSTOMER",
		)?.unread,
	).toBe(0);
	const collision = await mailCollisions(db, "actor", {
		emails: ["BUYER@buyer.test", "hidden@secret.test"],
	});
	expect(collision.matches).toEqual([
		{
			companyId: "customer",
			companyName: "Visible customer",
			followers: [{ id: "colleague", name: "colleague" }],
		},
	]);
	const policy = defaultCustomerDuplicatePolicy("CUSTOMER");
	await db.customerDuplicateSettings.create({
		data: {
			scenario: "CUSTOMER",
			rules: policy.rules,
			emailMode: "SUFFIX",
			version: 1,
			updatedById: "actor",
		},
	});
	expect(
		(await mailCollisions(db, "actor", { emails: ["another@buyer.test"] }))
			.matches,
	).toHaveLength(1);
	await db.customerDuplicateSettings.update({
		where: { scenario: "CUSTOMER" },
		data: { rules: { ...policy.rules, email: "IGNORE" } },
	});
	expect(
		(await mailCollisions(db, "actor", { emails: ["buyer@buyer.test"] }))
			.matches,
	).toHaveLength(0);
	await db.customerDuplicateSettings.update({
		where: { scenario: "CUSTOMER" },
		data: { rules: policy.rules },
	});
	await db.customerPoolGroup.create({
		data: { id: "group", name: "Group", createdById: "actor" },
	});
	await db.customerPoolGroupMember.create({
		data: { groupId: "group", userId: "actor", addedById: "actor" },
	});
	await db.customerPoolOrganizationSettings.create({
		data: {
			id: WORKSPACE_ID,
			enabled: true,
			defaultGroupId: "group",
			activeDuplicateScope: "POOL_GROUP",
			updatedById: "actor",
		},
	});
	expect(
		(await mailCollisions(db, "actor", { emails: ["buyer@buyer.test"] }))
			.matches,
	).toHaveLength(0);
	await db.company.update({
		where: { id: "customer" },
		data: { poolGroupId: "group" },
	});
	expect(
		(await mailCollisions(db, "actor", { emails: ["buyer@buyer.test"] }))
			.matches,
	).toHaveLength(1);
	const settings = new MailSettingsService(db, new MailLibraryService(db));
	const before = await settings.preferences({}, "actor");
	expect(before.effective.attachmentReminder).toBe(true);
	await settings.savePreferences(
		{
			expectedVersion: before.version,
			settings: {
				attachmentReminder: false,
				spellCheck: false,
				composeInNewWindow: true,
				showAiEntry: false,
				bulkView: "messages",
				bulkMailPlacement: "separate",
			},
		},
		"actor",
	);
	const saved = await settings.preferences({}, "actor");
	expect(saved.effective).toMatchObject({
		attachmentReminder: false,
		spellCheck: false,
		composeInNewWindow: true,
		showAiEntry: false,
		bulkView: "messages",
		bulkMailPlacement: "separate",
	});
	await settings.savePreferences(
		{
			expectedVersion: saved.version,
			mailboxAccountId: "actor-box",
			settings: { attachmentReminder: true },
		},
		"actor",
	);
	expect(
		(await settings.preferences({ mailboxAccountId: "actor-box" }, "actor"))
			.effective.attachmentReminder,
	).toBe(true);
	expect(
		(await settings.preferences({}, "actor")).effective.attachmentReminder,
	).toBe(false);
	const accountVersion = (await settings.preferences({}, "actor")).version;
	await settings.savePreferences(
		{
			expectedVersion: accountVersion,
			mailboxAccountId: "actor-box",
			settings: {},
			inherit: ["attachmentReminder"],
		},
		"actor",
	);
	expect(
		(await settings.preferences({ mailboxAccountId: "actor-box" }, "actor"))
			.effective.attachmentReminder,
	).toBe(false);
	await expect(
		settings.preferences({ mailboxAccountId: "colleague-box" }, "actor"),
	).rejects.toThrow();
	await db.accessRole.update({
		where: { id: "reader" },
		data: { grants: [{ resource: "mail", action: "read", scope: "own" }] },
	});
	expect(
		(await mailCollisions(db, "actor", { emails: ["buyer@buyer.test"] }))
			.matches,
	).toHaveLength(0);
	expect((await correspondenceMessageIds(db, "actor")).get("buyer")).toBe(
		"OTHER",
	);
});

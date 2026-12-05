import { expect, test } from "bun:test";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { EmailDraftService } from "../src/google/email-draft.service";
import { MailComposeService } from "../src/google/mail-compose.service";
import { MailLibraryService } from "../src/mail-library/mail-library.service";
import { MailSettingsService } from "../src/mail-settings/mail-settings.service";

const address = new URL(process.env.DATABASE_URL ?? "");
if (
	address.hostname !== "127.0.0.1" ||
	address.port !== "55441" ||
	!/^\/crm_main_products_test_[a-f0-9]{32}$/.test(address.pathname)
)
	throw Error("Owned temporary database required");
if (
	process.env.MAIL_SENDING_ENABLED !== "false" ||
	process.env.MAIL_AUTO_SYNC_ENABLED !== "false" ||
	process.env.AGENT_BACKGROUND_TASKS_ENABLED !== "false"
)
	throw Error("Mail and Agent background work must be disabled.");

const guarded = accessDatabase(db);
const access = new AccessService(guarded);
const library = new MailLibraryService(guarded);
const settings = new MailSettingsService(guarded, library);
const composer = new MailComposeService(
	guarded,
	new EmailDraftService(guarded, {} as never, {} as never),
	library,
	settings,
);

async function as<T>(userId: string, name: string, run: () => Promise<T>) {
	const context = await access.requestContext(userId, name, true);
	return context ? withAccess(context, run) : run();
}

const emails = (value: unknown) =>
	(value as { email: string }[]).map((entry) => entry.email).sort();

test("replies and new mail reminders follow the reader's mailbox copy direction", async () => {
	await db.organization.create({
		data: {
			id: WORKSPACE_ID,
			name: "Owned copy perspective",
			slug: "owned-copy-perspective",
			createdAt: new Date(),
		},
	});
	await db.accessPolicy.create({ data: { id: WORKSPACE_ID, enabled: true } });
	await db.accessRole.create({
		data: {
			id: "perspective-role",
			name: "Mail perspective",
			grants: ["create", "read", "update", "send", "download"].map(
				(action) => ({ resource: "mail", action, scope: "own" }),
			),
		},
	});
	for (const id of ["alice", "bob"]) {
		await db.user.create({
			data: { id, name: id, email: `${id}-login@example.test` },
		});
		await db.member.create({
			data: {
				id: `member-${id}`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "member",
				createdAt: new Date(),
			},
		});
		await db.accessMember.create({
			data: { userId: id, roleIds: ["perspective-role"] },
		});
	}
	const account = (userId: string) =>
		db.mailboxAccount.create({
			data: {
				userId,
				email: `${userId}@example.test`,
				provider: "IMAP",
				smtpHost: "smtp.example.test",
				encryptedPassword: "owned-placeholder",
			},
		});
	const alice = await account("alice");
	const bob = await account("bob");
	const sentAt = new Date(Date.now() - 10_000);
	const thread = (id: string) =>
		db.emailThread.create({
			data: {
				rootMessageId: id,
				subject: id,
				firstMessageAt: sentAt,
				lastMessageAt: sentAt,
				messageCount: 1,
			},
		});
	const internal = await db.emailMessage.create({
		data: {
			threadId: (await thread("owned-internal")).id,
			rfcMessageId: "owned-internal@example.test",
			syncedByUserId: "alice",
			direction: "OUTBOUND",
			fromEmail: alice.email,
			recipients: [
				{ kind: "to", email: bob.email },
				{ kind: "cc", email: "buyer@customer.test" },
			],
			subject: "Internal handover",
			body: "Owned internal fixture",
			sentAt,
			syncs: {
				create: [
					{
						userId: "alice",
						mailboxAccountId: alice.id,
						source: `zoho:${alice.id}`,
						direction: "OUTBOUND",
						mailboxAddress: alice.email,
					},
					{
						userId: "bob",
						mailboxAccountId: bob.id,
						source: `zoho:${bob.id}`,
						direction: "INBOUND",
						inbox: true,
						mailboxAddress: bob.email,
					},
				],
			},
		},
	});
	const legacyInbound = await db.emailMessage.create({
		data: {
			threadId: (await thread("owned-legacy-inbound")).id,
			rfcMessageId: "owned-legacy-inbound@example.test",
			syncedByUserId: "bob",
			direction: "INBOUND",
			fromEmail: "buyer@customer.test",
			recipients: [{ kind: "to", email: bob.email }],
			subject: "Legacy inbound",
			body: "Owned legacy fixture",
			sentAt,
			syncs: {
				create: {
					userId: "bob",
					mailboxAccountId: bob.id,
					source: `zoho:${bob.id}`,
					inbox: true,
					mailboxAddress: bob.email,
				},
			},
		},
	});
	const legacyOutbound = await db.emailMessage.create({
		data: {
			threadId: (await thread("owned-legacy-outbound")).id,
			rfcMessageId: "owned-legacy-outbound@example.test",
			syncedByUserId: "bob",
			direction: "OUTBOUND",
			fromEmail: bob.email,
			recipients: [{ kind: "to", email: "buyer@customer.test" }],
			subject: "Legacy outbound",
			body: "Owned legacy fixture",
			sentAt,
			syncs: {
				create: {
					userId: "bob",
					mailboxAccountId: bob.id,
					source: `zoho:${bob.id}`,
					inbox: true,
					mailboxAddress: bob.email,
				},
			},
		},
	});

	const start = (
		userId: string,
		mode: "REPLY" | "REPLY_ALL",
		messageId: string,
		mailboxAccountId: string,
	) =>
		as(userId, "google.startCompose", () =>
			composer.start(
				{ mode, messageId, mailboxAccountId, omitAttachmentIds: [] },
				userId,
			),
		);

	const bobReply = await start("bob", "REPLY", internal.id, bob.id);
	expect(emails(bobReply.draft.to)).toEqual([alice.email]);
	expect(emails(bobReply.draft.cc)).toEqual([]);

	const bobReplyAll = await start("bob", "REPLY_ALL", internal.id, bob.id);
	expect(emails(bobReplyAll.draft.to)).toEqual([alice.email]);
	expect(emails(bobReplyAll.draft.cc)).toEqual(["buyer@customer.test"]);

	const aliceReply = await start("alice", "REPLY", internal.id, alice.id);
	expect(emails(aliceReply.draft.to)).toEqual([bob.email]);

	const aliceReplyAll = await start(
		"alice",
		"REPLY_ALL",
		internal.id,
		alice.id,
	);
	expect(emails(aliceReplyAll.draft.to)).toEqual([bob.email]);
	expect(emails(aliceReplyAll.draft.cc)).toEqual(["buyer@customer.test"]);

	const legacyReply = await start("bob", "REPLY", legacyInbound.id, bob.id);
	expect(emails(legacyReply.draft.to)).toEqual(["buyer@customer.test"]);

	const legacySentReply = await start(
		"bob",
		"REPLY",
		legacyOutbound.id,
		bob.id,
	);
	expect(emails(legacySentReply.draft.to)).toEqual(["buyer@customer.test"]);

	const window = new Date(Date.now() - 60_000).toISOString();
	const notified = (userId: string) =>
		as(userId, "mailSettings.notifications", () =>
			settings.notifications({ startedAt: window, after: window }, userId),
		);
	const bobItems = (await notified("bob")).items.map((item) => item.id).sort();
	expect(bobItems).toEqual([internal.id, legacyInbound.id].sort());
	expect(bobItems).not.toContain(legacyOutbound.id);
	expect((await notified("alice")).items).toEqual([]);

	await db.emailMessageSync.updateMany({
		where: { messageId: internal.id, userId: "bob" },
		data: { direction: null },
	});
	expect((await notified("bob")).items.map((item) => item.id)).not.toContain(
		internal.id,
	);
	const fallbackReply = await start("bob", "REPLY", internal.id, bob.id);
	expect(emails(fallbackReply.draft.to)).toEqual([]);
});

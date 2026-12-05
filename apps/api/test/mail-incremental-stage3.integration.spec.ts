import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { scopedDatabase } from "@crm/db/access-database";
import { readableMailMessages } from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { currentAccess } from "../src/access/access-context";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { MailAutoDistributionService } from "../src/mail/mail-auto-distribution.service";
import { MailIngestionService } from "../src/mail/mail-ingestion.service";
import { MailSharingService } from "../src/mail/mail-sharing.service";
import { ZohoMailService } from "../src/zoho/zoho-mail.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
for (const key of [
	"MAIL_SENDING_ENABLED",
	"MAIL_SEND_QUEUE_ENABLED",
	"MAIL_AUTO_SYNC_ENABLED",
	"AGENT_BACKGROUND_TASKS_ENABLED",
])
	if (process.env[key] !== "false") throw new Error("Unsafe flag");

test("initial IMAP snapshot skips history and a later message distributes exactly once", async () => {
	const suffix = randomUUID();
	const actor = `owner-${suffix}`;
	const recipient = `recipient-${suffix}`;
	for (const id of [actor, recipient]) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await ensureWorkspaceMembership(id);
	}
	await db.member.update({
		where: {
			organizationId_userId: { organizationId: WORKSPACE_ID, userId: actor },
		},
		data: { role: "owner" },
	});
	const account = await db.mailboxAccount.create({
		data: {
			userId: actor,
			provider: "IMAP",
			email: `${actor}@example.test`,
			enabled: true,
		},
	});
	const folder = await db.mailboxAccountFolder.create({
		data: { mailboxAccountId: account.id, kind: "INBOX", path: "INBOX" },
	});
	const company = await db.company.create({
		data: {
			name: `Synthetic ${suffix}`,
			ownerId: recipient,
			poolState: "PRIVATE",
		},
	});
	const rootId = `root-${suffix}@example.test`;
	const thread = await db.emailThread.create({
		data: {
			rootMessageId: rootId,
			companyId: company.id,
			firstMessageAt: new Date(),
			lastMessageAt: new Date(),
		},
	});
	await db.emailMessage.create({
		data: {
			threadId: thread.id,
			rfcMessageId: rootId,
			syncedByUserId: actor,
			direction: "INBOUND",
			fromEmail: "buyer@example.test",
			recipients: [],
			sentAt: new Date(),
			syncs: {
				create: {
					userId: actor,
					source: "import",
					mailboxAccountId: account.id,
				},
			},
		},
	});
	await db.mailAutoDistributionConfig.create({
		data: {
			id: WORKSPACE_ID,
			enabled: true,
			actorId: actor,
			sourceAccountId: account.id,
			generation: 1,
			activatedAt: new Date(),
		},
	});
	const ingestion = new MailIngestionService(db, new ActivityStampService(db), {
		mailReceived: async () => {},
		inquiryChanged: async () => {},
	} as never);
	const session = await ingestion.forMailbox({
		source: "zoho",
		userId: actor,
		mailboxAddress: account.email,
		mailboxAccountId: account.id,
		autoCreate: false,
	});
	const zoho = new ZohoMailService(db, {} as never, ingestion);
	const row = { userId: actor, email: account.email };
	const syncFolder = Reflect.get(zoho, "syncFolder").bind(zoho);
	let next = 101;
	const requested: string[] = [];
	const source = Buffer.from(
		[
			"From: Buyer <buyer@example.test>",
			`To: ${account.email}`,
			`Message-ID: <new-${suffix}@example.test>`,
			`References: <${rootId}>`,
			`In-Reply-To: <${rootId}>`,
			"Date: Tue, 27 Oct 2026 12:00:00 +0000",
			"Subject: Synthetic test",
			"MIME-Version: 1.0",
			"Content-Type: text/plain; charset=utf-8",
			"",
			"Synthetic message",
		].join("\r\n"),
	);
	const client = {
		mailboxOpen: async () => ({ uidValidity: 123n, uidNext: next }),
		search: async (query: { uid?: string }) => {
			requested.push(query.uid ?? "header");
			return query.uid === "101:*" ? [101] : query.uid === "1:101" ? [101] : [];
		},
		fetch: async function* (ids: number[]) {
			for (const uid of ids)
				if (uid === 101)
					yield {
						uid,
						flags: new Set<string>(),
						size: source.length,
						source,
						internalDate: new Date(),
					};
		},
	};
	const readFolder = () =>
		db.mailboxAccountFolder.findUniqueOrThrow({ where: { id: folder.id } });
	try {
		expect(
			await syncFolder(client, row, await readFolder(), session, account.id),
		).toBe(0);
		expect((await readFolder()).lastUid).toBe(100);
		expect(requested).toEqual([]);
		expect(await db.mailAutoDistributionEvent.count()).toBe(0);
		next = 102;
		expect(
			await syncFolder(client, row, await readFolder(), session, account.id),
		).toBe(1);
		expect((await readFolder()).lastUid).toBe(101);
		const event = await db.mailAutoDistributionEvent.findFirstOrThrow({
			where: { threadId: thread.id },
		});
		expect([event.status, event.companyId, event.recipientId]).toEqual([
			"PENDING",
			company.id,
			recipient,
		]);
		const scoped = scopedDatabase(db, currentAccess);
		const worker = new MailAutoDistributionService(
			scoped,
			new MailSharingService(scoped),
		);
		expect(await worker.processOne(event.id)).toBe("done");
		expect(
			await db.mailDistribution.count({
				where: { messageId: event.messageId, recipientId: recipient },
			}),
		).toBe(1);
		expect(
			await db.emailMessage.count({
				where: {
					AND: [{ id: event.messageId }, readableMailMessages(recipient)],
				},
			}),
		).toBe(1);
		expect(
			(
				await db.mailPersonalState.findUniqueOrThrow({
					where: {
						userId_messageId: { userId: recipient, messageId: event.messageId },
					},
				})
			).isRead,
		).toBe(false);
		expect(
			await syncFolder(client, row, await readFolder(), session, account.id),
		).toBe(0);
		expect(await db.mailAutoDistributionEvent.count()).toBe(1);
		expect(await db.mailDistribution.count()).toBe(1);
	} finally {
		await db.$disconnect();
	}
}, 60000);

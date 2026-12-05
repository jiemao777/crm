import { afterAll, beforeAll, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { scopedDatabase } from "@crm/db/access-database";
import {
	downloadableMailMessages,
	readableMailMessages,
} from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { currentAccess, withAccess } from "../src/access/access-context";
import { MailSharingService } from "../src/mail/mail-sharing.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
for (const key of [
	"MAIL_SENDING_ENABLED",
	"MAIL_SEND_QUEUE_ENABLED",
	"MAIL_AUTO_SYNC_ENABLED",
	"AGENT_BACKGROUND_TASKS_ENABLED",
])
	if (process.env[key] !== "false") throw Error("Unsafe flag");
const prefix = `auto-prototype-${randomUUID()}`;
const actor = `${prefix}-actor`;
const recipient = `${prefix}-recipient`;
const other = `${prefix}-other`;
const scoped = scopedDatabase(db, currentAccess);
const sharing = new MailSharingService(scoped);
let accountId = "";
const companies: string[] = [];
const threads: string[] = [];

async function fixture(poolState: "PRIVATE" | "PUBLIC", ambiguous = false) {
	const company = await db.company.create({
		data: {
			name: `${prefix}-company-${companies.length}`,
			ownerId: poolState === "PRIVATE" ? recipient : null,
			poolEnteredAt: poolState === "PUBLIC" ? new Date() : null,
			poolState,
		},
	});
	companies.push(company.id);
	const thread = await db.emailThread.create({
		data: {
			rootMessageId: `${prefix}-${threads.length}`,
			companyId: company.id,
			firstMessageAt: new Date(),
			lastMessageAt: new Date(),
		},
	});
	threads.push(thread.id);
	if (ambiguous) {
		const rival = await db.company.create({
			data: { name: `${prefix}-rival`, ownerId: other, poolState: "PRIVATE" },
		});
		companies.push(rival.id);
		await db.activity.create({
			data: {
				type: "EMAIL",
				subject: "conflict",
				occurredAt: new Date(),
				companyId: rival.id,
				createdById: actor,
				emailThreadId: thread.id,
			},
		});
	}
	const message = await db.emailMessage.create({
		data: {
			threadId: thread.id,
			rfcMessageId: `${prefix}-${threads.length}-message`,
			syncedByUserId: actor,
			direction: "INBOUND",
			fromEmail: "sender@example.test",
			recipients: [],
			sentAt: new Date(),
			syncs: {
				create: {
					userId: actor,
					source: "import",
					mailboxAccountId: accountId,
				},
			},
		},
	});
	return { companyId: company.id, threadId: thread.id, messageId: message.id };
}

async function prototype(item: {
	companyId: string;
	threadId: string;
	messageId: string;
}) {
	const context = await new AccessService(db).requestContext(
		actor,
		"mailSharing.grantMessage",
		true,
	);
	if (!context) throw Error("Missing access context");
	return withAccess(context, () =>
		sharing.grantMessage(
			actor,
			item.messageId,
			[{ userId: recipient, mailboxId: null }],
			false,
			{
				before: async (tx) => {
					await tx.$queryRaw`SELECT id FROM company WHERE id=${item.companyId} FOR UPDATE`;
					await tx.$queryRaw`SELECT id FROM "emailThread" WHERE id=${item.threadId} FOR UPDATE`;
					const [row] = await tx.$queryRaw<
						Array<{ ok: boolean }>
					>`SELECT EXISTS(SELECT 1 FROM company c JOIN "emailThread" t ON t."companyId"=c.id JOIN "emailMessage" m ON m."threadId"=t.id JOIN "emailMessageSync" s ON s."messageId"=m.id WHERE c.id=${item.companyId} AND c."poolState"='PRIVATE' AND c."ownerId"=${recipient} AND t.id=${item.threadId} AND m.id=${item.messageId} AND m."deletedAt" IS NULL AND s."userId"=${actor} AND s."mailboxAccountId"=${accountId} AND s."providerDeletedAt" IS NULL AND NOT EXISTS(SELECT 1 FROM "customerRecycleEntry" r WHERE r."companyId"=c.id) AND NOT EXISTS(SELECT 1 FROM activity a WHERE a."emailThreadId"=t.id AND a."companyId" IS NOT NULL AND a."companyId"<>c.id)) AS ok`;
					if (!row?.ok) throw Error("Ineligible");
				},
				after: async () => {},
			},
		),
	);
}

beforeAll(async () => {
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true },
		update: { enabled: true },
	});
	for (const id of [actor, recipient, other]) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test`, emailVerified: true },
		});
		await ensureWorkspaceMembership(id);
	}
	await db.member.update({
		where: {
			organizationId_userId: { organizationId: WORKSPACE_ID, userId: actor },
		},
		data: { role: "owner" },
	});
	accountId = (
		await db.mailboxAccount.create({
			data: { userId: actor, provider: "IMAP", email: `${actor}@example.test` },
		})
	).id;
});
afterAll(async () => {
	await db.emailThread.deleteMany({ where: { id: { in: threads } } });
	await db.company.deleteMany({ where: { id: { in: companies } } });
	await db.accessAudit.deleteMany({ where: { actorId: actor } });
	await db.user.deleteMany({
		where: { id: { in: [actor, recipient, other] } },
	});
	await db.$disconnect();
});

test("prototype: private linked mail is unread, visible only to its owner, and idempotent", async () => {
	const item = await fixture("PRIVATE");
	expect(await prototype(item)).toEqual({ delivered: 1, alreadyDelivered: 0 });
	expect(await prototype(item)).toEqual({ delivered: 0, alreadyDelivered: 1 });
	expect(
		(
			await db.mailPersonalState.findUniqueOrThrow({
				where: {
					userId_messageId: { userId: recipient, messageId: item.messageId },
				},
			})
		).isRead,
	).toBe(false);
	expect(
		await db.emailMessage.count({
			where: { AND: [{ id: item.messageId }, readableMailMessages(recipient)] },
		}),
	).toBe(1);
	expect(
		await db.emailMessage.count({
			where: {
				AND: [{ id: item.messageId }, downloadableMailMessages(recipient, [])],
			},
		}),
	).toBe(1);
	expect(
		await db.emailMessage.count({
			where: { AND: [{ id: item.messageId }, readableMailMessages(other)] },
		}),
	).toBe(0);
	expect(
		await db.mailDistribution.count({ where: { messageId: item.messageId } }),
	).toBe(1);
});

test("prototype: public and conflicting customer associations are skipped", async () => {
	for (const item of [
		await fixture("PUBLIC"),
		await fixture("PRIVATE", true),
	]) {
		await expect(prototype(item)).rejects.toThrow("Ineligible");
		expect(
			await db.mailDistribution.count({ where: { messageId: item.messageId } }),
		).toBe(0);
	}
});

test("prototype: association after import and later arrival on linked thread", async () => {
	const first = await fixture("PRIVATE");
	await db.emailThread.update({
		where: { id: first.threadId },
		data: { companyId: null },
	});
	await expect(prototype(first)).rejects.toThrow("Ineligible");
	await db.emailThread.update({
		where: { id: first.threadId },
		data: { companyId: first.companyId },
	});
	expect((await prototype(first)).delivered).toBe(1);
	const next = await db.emailMessage.create({
		data: {
			threadId: first.threadId,
			rfcMessageId: `${prefix}-later`,
			syncedByUserId: actor,
			direction: "INBOUND",
			fromEmail: "sender@example.test",
			recipients: [],
			sentAt: new Date(),
			syncs: {
				create: {
					userId: actor,
					source: "import",
					mailboxAccountId: accountId,
				},
			},
		},
	});
	expect((await prototype({ ...first, messageId: next.id })).delivered).toBe(1);
	expect(
		await db.mailPersonalState.count({
			where: {
				userId: recipient,
				messageId: { in: [first.messageId, next.id] },
				isRead: false,
			},
		}),
	).toBe(2);
});

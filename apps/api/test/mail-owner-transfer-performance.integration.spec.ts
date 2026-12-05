import { afterAll, beforeAll, expect, test } from "bun:test";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtempSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureWorkspaceMembership } from "@crm/auth";
import { db } from "@crm/db";
import { scopedDatabase } from "@crm/db/access-database";
import { readableMailMessages } from "@crm/db/mail-access";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { AccessService } from "../src/access/access.service";
import { currentAccess, withAccess } from "../src/access/access-context";
import { CustomerOwnerTransferService } from "../src/companies/customer-owner-transfer.service";
import { linkCreatedMailCustomer } from "../src/companies/mail-customer-create";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { ConversationService } from "../src/google/conversation.service";
import { MailAutoDistributionService } from "../src/mail/mail-auto-distribution.service";
import { rollbackAutomaticDistribution } from "../src/mail/mail-auto-distribution-rollback";
import { MailIngestionService } from "../src/mail/mail-ingestion.service";
import {
	MailOwnerTransferService,
	recordOwnerMailGrant,
} from "../src/mail/mail-owner-transfer.service";
import { MailSharingService } from "../src/mail/mail-sharing.service";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
for (const k of [
	"MAIL_SENDING_ENABLED",
	"MAIL_SEND_QUEUE_ENABLED",
	"MAIL_AUTO_SYNC_ENABLED",
	"AGENT_BACKGROUND_TASKS_ENABLED",
])
	if (process.env[k] !== "false") throw Error("Unsafe flag");
const prefix = `automatic-${randomUUID()}`;
const actor = `${prefix}-actor`,
	recipient = `${prefix}-recipient`,
	other = `${prefix}-other`;
const scoped = scopedDatabase(db, currentAccess);
const service = new MailAutoDistributionService(
	scoped,
	new MailSharingService(scoped),
);
let account = "";
const companyIds: string[] = [],
	threadIds: string[] = [];
async function company(state: "PRIVATE" | "PUBLIC" = "PRIVATE") {
	const row = await db.company.create({
		data: {
			name: `${prefix}-${companyIds.length}`,
			ownerId: state === "PRIVATE" ? recipient : null,
			poolState: state,
			poolEnteredAt: state === "PUBLIC" ? new Date() : null,
		},
	});
	companyIds.push(row.id);
	return row.id;
}
async function thread(companyId: string | null) {
	const row = await db.emailThread.create({
		data: {
			rootMessageId: `${prefix}-thread-${threadIds.length}`,
			companyId,
			firstMessageAt: new Date(),
			lastMessageAt: new Date(),
		},
	});
	threadIds.push(row.id);
	return row.id;
}
async function message(threadId: string) {
	return db.emailMessage.create({
		data: {
			threadId,
			rfcMessageId: `${prefix}-${randomUUID()}`,
			syncedByUserId: actor,
			direction: "INBOUND",
			fromEmail: "customer@example.test",
			recipients: [],
			sentAt: new Date(),
			syncs: {
				create: { userId: actor, source: "import", mailboxAccountId: account },
			},
		},
		include: { syncs: true },
	});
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
	await db.accessRole.create({
		data: {
			id: prefix,
			name: prefix,
			grants: [
				{ resource: "mail", action: "read", scope: "own" },
				{ resource: "mail", action: "download", scope: "own" },
			],
		},
	});
	await db.accessMember.create({
		data: { userId: recipient, roleIds: [prefix] },
	});
	account = (
		await db.mailboxAccount.create({
			data: { userId: actor, provider: "IMAP", email: `${actor}@example.test` },
		})
	).id;
	await db.mailAutoDistributionConfig.create({
		data: {
			id: "workspace",
			enabled: false,
			actorId: actor,
			sourceAccountId: account,
			generation: 1,
			activatedAt: new Date(),
		},
	});
});

afterAll(async () => {
	await db.$disconnect();
});
const transfer = new MailOwnerTransferService(scoped);

for (const count of [957, 2000, 5522, 1000, 1000, 1000, 1000, 1000, 522])
	test(`atomic transfer performance ${count}`, async () => {
		await db.$executeRaw`UPDATE "mailOwnerTransferConfig" SET enabled=true WHERE id='workspace'`;
		const cid = await company();
		const tid = await thread(cid);
		const p = `perf-${count}-${randomUUID()}`;
		const mids = Array.from({ length: count }, (_, i) => `${p}-m${i}`);
		await db.emailMessage.createMany({
			data: mids.map((id) => ({
				id,
				threadId: tid,
				rfcMessageId: id,
				syncedByUserId: actor,
				direction: "INBOUND" as const,
				fromEmail: "synthetic@example.test",
				recipients: [],
				sentAt: new Date(),
			})),
		});
		await db.emailMessageSync.createMany({
			data: mids.flatMap((id) => [
				{
					id: `${id}-source`,
					messageId: id,
					userId: actor,
					source: "import",
					mailboxAccountId: account,
				},
				{
					id: `${id}-old`,
					messageId: id,
					userId: recipient,
					source: "crm-distribution",
					mailboxAccountId: null,
				},
			]),
		});
		await db.mailDistribution.createMany({
			data: mids.map((id) => ({
				id: `${id}-receipt`,
				messageId: id,
				actorId: actor,
				recipientId: recipient,
			})),
		});
		await db.mailPersonalState.createMany({
			data: mids.map((id) => ({
				messageId: id,
				userId: recipient,
				isRead: true,
				starred: false,
			})),
		});
		await db.$executeRaw`INSERT INTO "mailOwnerTransferGrant" ("copyId","receiptId","companyId","messageId","recipientId","sourceCopyId",origin) SELECT id||'-old',id||'-receipt',${cid},id,${recipient},id||'-source','isolated-scale-fixture' FROM "emailMessage" WHERE "threadId"=${tid}`;
		const companies = await new CustomerOwnerTransferService(scoped).prepare(
			actor,
			{ companyIds: [cid], mode: "TRANSFER" },
		);
		const input = {
			requestId: randomUUID(),
			mode: "TRANSFER" as const,
			targetUserId: other,
			companies,
			sharing: { mail: false, orders: false, calendar: false },
		};
		const started = performance.now();
		let error: string | null = null;
		try {
			await transfer.submit(actor, input);
		} catch (e) {
			error = e instanceof Error ? e.message : String(e);
		}
		const ms = Math.round(performance.now() - started);
		const [job] = await db.$queryRaw<
			{ status: string }[]
		>`SELECT status FROM "mailOwnerTransferJob" WHERE "requestId"=${input.requestId}::uuid`;
		const oldCount = await db.emailMessageSync.count({
				where: { message: { threadId: tid }, userId: recipient },
			}),
			newCount = await db.emailMessageSync.count({
				where: { message: { threadId: tid }, userId: other },
			});
		expect(job).toBeDefined();
		if (job?.status === "DONE") {
			expect(oldCount).toBe(0);
			expect(newCount).toBe(count);
		} else {
			expect(oldCount).toBe(count);
			expect(newCount).toBe(0);
		}
		let rollbackMs: number | null = null;
		if (job?.status === "DONE") {
			const start = performance.now();
			await transfer.rollback(actor, `${actor}:${input.requestId}`);
			rollbackMs = Math.round(performance.now() - start);
			expect(
				await db.emailMessageSync.count({
					where: { message: { threadId: tid }, userId: recipient },
				}),
			).toBe(count);
		}
		if (count > 1000) expect(job?.status).toBe("CONFLICT");
		else expect(job?.status).toBe("DONE");
		console.info("Mail owner transfer performance", {
			count,
			ms,
			status: job?.status,
			error,
			oldCount,
			newCount,
			rollbackMs,
		});
	}, 180000);

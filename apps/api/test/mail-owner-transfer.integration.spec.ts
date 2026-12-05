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
async function fixtureTransfer() {
	const cid = await company();
	const tid = await thread(cid);
	const m = await message(tid);
	await new MailSharingService(db).grantMessage(
		actor,
		m.id,
		[{ userId: recipient, mailboxId: null }],
		true,
		{
			before: async () => {},
			after: async (tx, created) =>
				recordOwnerMailGrant(tx, {
					...created,
					companyId: cid,
					sourceCopyId: m.syncs[0]!.id,
					origin: "isolated-approved-fixture",
				}),
		},
	);
	const snapshot = await new CustomerOwnerTransferService(scoped).prepare(
		actor,
		{ companyIds: [cid], mode: "TRANSFER" },
	);
	return {
		cid,
		tid,
		m,
		input: {
			requestId: randomUUID(),
			mode: "TRANSFER" as const,
			targetUserId: other,
			companies: snapshot,
			sharing: { mail: false, orders: false, calendar: false },
		},
	};
}
test("formal transfer persists job, moves ownership and mail together", async () => {
	await db.$executeRaw`UPDATE "mailOwnerTransferConfig" SET enabled=true WHERE id='workspace'`;
	const f = await fixtureTransfer();
	const result = await transfer.submit(actor, f.input);
	expect(result.updated).toBe(1);
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: f.cid } })).ownerId,
	).toBe(other);
	expect(
		await db.emailMessageSync.count({
			where: { messageId: f.m.id, userId: recipient },
		}),
	).toBe(0);
	expect(
		await db.emailMessageSync.count({
			where: { messageId: f.m.id, userId: other },
		}),
	).toBe(1);
	expect(
		await db.customerFollower.count({
			where: { companyId: f.cid, userId: other },
		}),
	).toBe(1);
	expect(
		(
			await db.$queryRaw<
				{ status: string }[]
			>`SELECT status FROM "mailOwnerTransferJob" WHERE "requestId"=${f.input.requestId}::uuid`
		)[0]?.status,
	).toBe("DONE");
	expect((await transfer.submit(actor, f.input)).updated).toBe(1);
});
test("unproven distribution blocks whole formal transfer", async () => {
	const f = await fixtureTransfer();
	await db.$executeRaw`DELETE FROM "mailOwnerTransferGrant" WHERE "messageId"=${f.m.id}`;
	await expect(transfer.submit(actor, f.input)).rejects.toThrow(
		"旧分发缺少可信来源台账",
	);
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: f.cid } })).ownerId,
	).toBe(recipient);
	expect(
		await db.emailMessageSync.count({
			where: { messageId: f.m.id, userId: other },
		}),
	).toBe(0);
});
test("formal rollback restores ownership, followers and only its own copies", async () => {
	const f = await fixtureTransfer();
	const before = await db.company.findUniqueOrThrow({ where: { id: f.cid } });
	const oldCopies = await db.emailMessageSync.findMany({
		where: { messageId: f.m.id },
		orderBy: { id: "asc" },
	});
	await transfer.submit(actor, f.input);
	expect(
		(await transfer.rollback(actor, `${actor}:${f.input.requestId}`)).status,
	).toBe("reverted");
	expect(await db.company.findUniqueOrThrow({ where: { id: f.cid } })).toEqual(
		before,
	);
	expect(
		await db.emailMessageSync.findMany({
			where: { messageId: f.m.id },
			orderBy: { id: "asc" },
		}),
	).toEqual(oldCopies);
	expect(
		(await transfer.rollback(actor, `${actor}:${f.input.requestId}`)).status,
	).toBe("already-reverted");
	await expect(transfer.submit(actor, f.input)).rejects.toThrow();
});
test("explicit retention keeps old CRM access and records policy", async () => {
	const f = await fixtureTransfer();
	await transfer.submit(actor, { ...f.input, retainPreviousOwnerMail: true });
	expect(
		await db.emailMessageSync.count({
			where: { messageId: f.m.id, userId: recipient },
		}),
	).toBe(1);
	expect(
		await db.emailMessageSync.count({
			where: { messageId: f.m.id, userId: other },
		}),
	).toBe(1);
});
test("new personal changes prevent rollback", async () => {
	const f = await fixtureTransfer();
	await transfer.submit(actor, f.input);
	await db.mailPersonalState.update({
		where: { userId_messageId: { userId: other, messageId: f.m.id } },
		data: { isRead: false },
	});
	await expect(
		transfer.rollback(actor, `${actor}:${f.input.requestId}`),
	).rejects.toThrow("交接后数据已变化");
});
test("concurrent formal requests cannot both move the same snapshot", async () => {
	const f = await fixtureTransfer();
	const results = await Promise.allSettled([
		transfer.submit(actor, f.input),
		transfer.submit(actor, {
			...f.input,
			requestId: randomUUID(),
			targetUserId: actor,
		}),
	]);
	expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
	expect(
		await db.customerOwnerTransferReceipt.count({
			where: { requestId: { in: [f.input.requestId] } },
		}),
	).toBeLessThanOrEqual(1);
});
test("pending new-mail event follows the new owner instead of being lost", async () => {
	const f = await fixtureTransfer();
	await db.mailAutoDistributionConfig.update({
		where: { id: "workspace" },
		data: { enabled: true },
	});
	const next = await message(f.tid);
	const event = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: next.id },
	});
	expect(event.recipientId).toBe(recipient);
	await transfer.submit(actor, f.input);
	expect(
		(
			await db.mailAutoDistributionEvent.findUniqueOrThrow({
				where: { id: event.id },
			})
		).recipientId,
	).toBe(other);
	await service.processOne(event.id);
	expect(
		await db.emailMessageSync.count({
			where: { messageId: next.id, userId: other },
		}),
	).toBe(1);
	expect(
		await db.emailMessageSync.count({
			where: { messageId: next.id, userId: recipient },
		}),
	).toBe(0);
	await db.mailAutoDistributionConfig.update({
		where: { id: "workspace" },
		data: { enabled: false },
	});
});
test("worker process interruption leaves a durable pending job and resumes", async () => {
	class QueueOnly extends MailOwnerTransferService {
		override async processOne() {
			return "PENDING";
		}
	}
	const f = await fixtureTransfer();
	await expect(new QueueOnly(scoped).submit(actor, f.input)).rejects.toThrow(
		"交接请求已保存",
	);
	let release!: () => void, acquired!: () => void;
	const ready = new Promise<void>((resolve) => {
		acquired = resolve;
	});
	const hold = new Promise<void>((resolve) => {
		release = resolve;
	});
	const blocker = db.$transaction(
		async (tx) => {
			await tx.$queryRaw`SELECT id FROM "user" WHERE id=${other} FOR UPDATE`;
			acquired();
			await hold;
		},
		{ timeout: 20000 },
	);
	await ready;
	const child = spawn(
		process.execPath,
		["run", "scripts/mail-auto-distribution-worker.ts", "--once"],
		{
			cwd: process.cwd(),
			env: process.env,
			windowsHide: true,
			stdio: ["ignore", "pipe", "pipe"],
		},
	);
	let childLog = "";
	child.stdout?.on("data", (chunk) => (childLog += chunk));
	child.stderr?.on("data", (chunk) => (childLog += chunk));
	const exited = new Promise<void>((resolve) =>
		child.once("exit", () => resolve()),
	);
	try {
		const end = Date.now() + 12000;
		let blocked = false;
		while (Date.now() < end && child.exitCode === null) {
			const [row] = await db.$queryRaw<
				{ n: bigint }[]
			>`SELECT count(*) AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' `;
			if (Number(row?.n) > 0) {
				blocked = true;
				break;
			}
			await Bun.sleep(40);
		}
		if (!blocked) console.error(childLog);
		expect(blocked).toBe(true);
		child.kill("SIGKILL");
		await exited;
	} finally {
		if (child.exitCode === null) {
			child.kill("SIGKILL");
			await exited;
		}
		release();
		await blocker;
	}
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: f.cid } })).ownerId,
	).toBe(recipient);
	expect(
		await db.emailMessageSync.count({
			where: { messageId: f.m.id, userId: recipient },
		}),
	).toBe(1);
	const resumed = spawn(
		process.execPath,
		["run", "scripts/mail-auto-distribution-worker.ts", "--once"],
		{
			cwd: process.cwd(),
			env: process.env,
			windowsHide: true,
			stdio: "ignore",
		},
	);
	const code = await new Promise<number | null>((resolve) =>
		resumed.once("exit", resolve),
	);
	expect(code).toBe(0);
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: f.cid } })).ownerId,
	).toBe(other);
	expect(
		(
			await db.$queryRaw<
				{ status: string }[]
			>`SELECT status FROM "mailOwnerTransferJob" WHERE "requestId"=${f.input.requestId}::uuid`
		)[0]?.status,
	).toBe("DONE");
}, 30000);
test("new mail ingestion and distributor racing transfer converge on the current owner", async () => {
	await db.mailAutoDistributionConfig.update({
		where: { id: "workspace" },
		data: { enabled: true },
	});
	try {
		for (let i = 0; i < 5; i++) {
			const f = await fixtureTransfer();
			const newMail = message(f.tid).then(async (m) => {
				const e = await db.mailAutoDistributionEvent.findFirstOrThrow({
					where: { messageId: m.id },
				});
				await service.processOne(e.id);
				return m;
			});
			const results = await Promise.allSettled([
				transfer.submit(actor, f.input),
				newMail,
			]);
			const mailResult = results[1];
			if (mailResult?.status !== "fulfilled")
				throw Error("mail insertion failed");
			for (let n = 0; n < 4; n++) {
				await transfer.processOne(`${actor}:${f.input.requestId}`);
				const events = await db.mailAutoDistributionEvent.findMany({
					where: { threadId: f.tid, status: "PENDING" },
				});
				for (const e of events) await service.processOne(e.id);
			}
			expect(
				(await db.company.findUniqueOrThrow({ where: { id: f.cid } })).ownerId,
			).toBe(other);
			for (const mid of [f.m.id, mailResult.value.id]) {
				expect(
					await db.emailMessageSync.count({
						where: { messageId: mid, userId: recipient },
					}),
				).toBe(0);
				expect(
					await db.emailMessageSync.count({
						where: { messageId: mid, userId: other },
					}),
				).toBe(1);
			}
		}
	} finally {
		await db.mailAutoDistributionConfig.update({
			where: { id: "workspace" },
			data: { enabled: false },
		});
	}
}, 30000);

test("ordinary member cannot request retention", async () => {
	const f = await fixtureTransfer();
	await expect(
		transfer.submit(recipient, { ...f.input, retainPreviousOwnerMail: true }),
	).rejects.toThrow("只有管理员");
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: f.cid } })).ownerId,
	).toBe(recipient);
});

test("other ownership paths cannot bypass enabled email handover", async () => {
	const f = await fixtureTransfer();
	await expect(
		Promise.resolve(
			db.company.update({ where: { id: f.cid }, data: { ownerId: other } }),
		),
	).rejects.toThrow();
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: f.cid } })).ownerId,
	).toBe(recipient);
});

test("production supervisor restarts worker and consumes persisted transfer request", async () => {
	class QueueOnly extends MailOwnerTransferService {
		override async processOne() {
			return "PENDING";
		}
	}
	const f = await fixtureTransfer();
	await expect(new QueueOnly(scoped).submit(actor, f.input)).rejects.toThrow(
		"交接请求已保存",
	);
	const directory = mkdtempSync(join(tmpdir(), "owner-transfer-supervisor-"));
	const starts: number[] = [];
	const supervisorModule =
		"../../../tools/local-runtime/local-service-supervisor.mjs";
	const { superviseService } = await import(supervisorModule);
	const supervisor = superviseService({
		name: "owner-transfer-worker",
		executable: process.execPath,
		args: ["scripts/mail-auto-distribution-worker.ts", "--run"],
		cwd: process.cwd(),
		env: process.env,
		logPath: join(directory, "worker.log"),
		retryBaseMs: 100,
		onState: (state: { event: string; pid?: number }) => {
			if (state.event === "started" && state.pid) starts.push(state.pid);
		},
	});
	try {
		const wait = async (check: () => boolean | Promise<boolean>) => {
			for (let i = 0; i < 160; i++) {
				if (await check()) return;
				await Bun.sleep(75);
			}
			throw Error("supervisor timeout");
		};
		await wait(() => starts.length > 0);
		process.kill(starts[0]!);
		await wait(() => starts.length >= 2);
		await wait(
			async () =>
				(
					await db.$queryRaw<
						{ status: string }[]
					>`SELECT status FROM "mailOwnerTransferJob" WHERE id=${`${actor}:${f.input.requestId}`}`
				)[0]?.status === "DONE",
		);
		expect(starts[0]).not.toBe(starts[1]);
		expect(
			(await db.company.findUniqueOrThrow({ where: { id: f.cid } })).ownerId,
		).toBe(other);
	} finally {
		await supervisor.stop();
		unlinkSync(join(directory, "worker.log"));
		rmdirSync(directory);
	}
}, 30000);

test("rollback command requires separate confirmation and targets one job", async () => {
	const f = await fixtureTransfer();
	await transfer.submit(actor, f.input);
	const id = `${actor}:${f.input.requestId}`;
	const run = async (action: string, confirm?: string) => {
		const child = spawn(
			process.execPath,
			[
				"run",
				"scripts/mail-owner-transfer-rollback.ts",
				action,
				actor,
				id,
				...(confirm ? [confirm] : []),
			],
			{
				cwd: process.cwd(),
				env: process.env,
				windowsHide: true,
				stdio: "ignore",
			},
		);
		return await new Promise<number | null>((resolve) =>
			child.once("exit", resolve),
		);
	};
	expect(await run("preview")).toBe(0);
	expect(await run("apply")).not.toBe(0);
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: f.cid } })).ownerId,
	).toBe(other);
	expect(await run("apply", id)).toBe(0);
	expect(
		(await db.company.findUniqueOrThrow({ where: { id: f.cid } })).ownerId,
	).toBe(recipient);
}, 15000);

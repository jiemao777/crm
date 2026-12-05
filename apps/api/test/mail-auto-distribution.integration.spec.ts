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
import { linkCreatedMailCustomer } from "../src/companies/mail-customer-create";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import { ConversationService } from "../src/google/conversation.service";
import { MailAutoDistributionService } from "../src/mail/mail-auto-distribution.service";
import { rollbackAutomaticDistribution } from "../src/mail/mail-auto-distribution-rollback";
import { MailIngestionService } from "../src/mail/mail-ingestion.service";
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
	await db.mailAutoDistributionEvent.deleteMany();
	await db.mailAutoDistributionConfig.deleteMany();
	await db.emailThread.deleteMany({ where: { id: { in: threadIds } } });
	await db.company.deleteMany({ where: { id: { in: companyIds } } });
	await db.accessAudit.deleteMany({ where: { actorId: actor } });
	await db.accessMember.deleteMany({ where: { userId: recipient } });
	await db.accessRole.deleteMany({ where: { id: prefix } });
	await db.user.deleteMany({
		where: { id: { in: [actor, recipient, other] } },
	});
	await db.$disconnect();
});

test("disabled is inert and activation does not backfill historical mail", async () => {
	const c = await company(),
		t = await thread(c),
		old = await message(t);
	expect(await db.mailAutoDistributionEvent.count()).toBe(0);
	expect(await service.processBatch()).toEqual([]);
	await db.mailAutoDistributionConfig.update({
		where: { id: "workspace" },
		data: { enabled: true, activatedAt: new Date() },
	});
	expect(await service.processBatch()).toEqual([]);
	expect(
		await db.mailDistribution.count({ where: { messageId: old.id } }),
	).toBe(0);
});

test("new import on linked private customer delivers unread once", async () => {
	const c = await company(),
		t = await thread(c),
		m = await message(t);
	const e = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: m.id },
	});
	expect([e.status, e.companyId, e.recipientId]).toEqual([
		"PENDING",
		c,
		recipient,
	]);
	const res = await Promise.all([
		service.processOne(e.id),
		service.processOne(e.id),
	]);
	expect(res.sort()).toEqual(["done", "finished"]);
	expect(
		await db.mailDistribution.count({
			where: { messageId: m.id, recipientId: recipient },
		}),
	).toBe(1);
	expect(
		(
			await db.mailPersonalState.findUniqueOrThrow({
				where: { userId_messageId: { userId: recipient, messageId: m.id } },
			})
		).isRead,
	).toBe(false);
	expect(
		await db.emailMessage.count({
			where: { AND: [{ id: m.id }, readableMailMessages(other)] },
		}),
	).toBe(0);
});

test("unlinked import waits for association; public and changed owners never receive mail", async () => {
	const c = await company(),
		t = await thread(null),
		m = await message(t);
	let e = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: m.id },
	});
	expect(e.status).toBe("WAITING");
	expect(await service.processBatch()).toEqual([]);
	await db.emailThread.update({ where: { id: t }, data: { companyId: c } });
	e = await db.mailAutoDistributionEvent.findUniqueOrThrow({
		where: { id: e.id },
	});
	expect(e.status).toBe("PENDING");
	await db.company.update({ where: { id: c }, data: { ownerId: other } });
	expect(await service.processOne(e.id)).toBe("skipped");
	expect(await db.mailDistribution.count({ where: { messageId: m.id } })).toBe(
		0,
	);
	const pc = await company("PUBLIC"),
		pt = await thread(pc),
		pm = await message(pt);
	const pe = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: pm.id },
	});
	expect(await service.processOne(pe.id)).toBe("skipped");
	expect(await db.mailDistribution.count({ where: { messageId: pm.id } })).toBe(
		0,
	);
});

test("retry after failure and stopping while disabled", async () => {
	const c = await company(),
		t = await thread(c),
		m = await message(t);
	const e = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: m.id },
	});
	const fail = new MailAutoDistributionService(db, {
		grantMessage: async () => {
			throw Error("injected failure");
		},
	} as unknown as MailSharingService);
	expect(await fail.processOne(e.id)).toBe("deferred");
	expect(
		(
			await db.mailAutoDistributionEvent.findUniqueOrThrow({
				where: { id: e.id },
			})
		).status,
	).toBe("PENDING");
	await db.mailAutoDistributionConfig.update({
		where: { id: "workspace" },
		data: { enabled: false },
	});
	expect(await service.processBatch()).toEqual([]);
	expect(await db.mailDistribution.count({ where: { messageId: m.id } })).toBe(
		0,
	);
	await db.mailAutoDistributionConfig.update({
		where: { id: "workspace" },
		data: { enabled: true },
	});
	expect(await service.processBatch()).toEqual([]);
	await db.mailAutoDistributionEvent.update({
		where: { id: e.id },
		data: { nextAttemptAt: new Date(0) },
	});
	expect(
		(await service.processBatch()).find((x) => x.id === e.id)?.status,
	).toBe("done");
});

test("conflicting activity, preexisting personal state, missing source and disabled member are not redistributed", async () => {
	const c = await company(),
		rival = await company(),
		t = await thread(c),
		m = await message(t);
	await db.activity.create({
		data: {
			type: "EMAIL",
			subject: "conflict",
			occurredAt: new Date(),
			companyId: rival,
			createdById: actor,
			emailThreadId: t,
		},
	});
	let event = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: m.id },
	});
	expect(await service.processOne(event.id)).toBe("skipped");
	const t2 = await thread(c),
		m2 = await message(t2);
	await db.mailPersonalState.create({
		data: { userId: recipient, messageId: m2.id, isRead: true, starred: false },
	});
	event = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: m2.id },
	});
	expect(await service.processOne(event.id)).toBe("skipped");
	expect(
		(
			await db.mailPersonalState.findUniqueOrThrow({
				where: { userId_messageId: { userId: recipient, messageId: m2.id } },
			})
		).isRead,
	).toBe(true);
	const t3 = await thread(c),
		m3 = await message(t3);
	event = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: m3.id },
	});
	const sourceCopy = m3.syncs[0];
	if (!sourceCopy) throw Error("Missing source copy");
	await db.emailMessageSync.update({
		where: { id: sourceCopy.id },
		data: { providerDeletedAt: new Date() },
	});
	expect(await service.processOne(event.id)).toBe("skipped");
	const t4 = await thread(c),
		m4 = await message(t4);
	event = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: m4.id },
	});
	await db.user.update({
		where: { id: recipient },
		data: { disabledAt: new Date() },
	});
	expect(await service.processOne(event.id)).toBe("deferred");
	expect(
		await db.mailDistribution.count({
			where: { messageId: { in: [m.id, m2.id, m3.id, m4.id] } },
		}),
	).toBe(0);
	await db.user.update({
		where: { id: recipient },
		data: { disabledAt: null },
	});
	expect(await service.processOne(event.id)).toBe("done");
});

test("real import service creates a durable event and processing supplies a readable mail with attachment", async () => {
	const c = await company(),
		t = await thread(c);
	const root = (await db.emailThread.findUniqueOrThrow({ where: { id: t } }))
		.rootMessageId;
	const ingestion = new MailIngestionService(db, new ActivityStampService(db), {
		mailReceived: async () => {},
		inquiryChanged: async () => {},
	} as never);
	const session = await ingestion.forMailbox({
		source: "import",
		userId: actor,
		mailboxAddress: `${actor}@example.test`,
		mailboxAccountId: account,
		autoCreate: false,
	});
	const result = await session.ingest({
		rfcMessageId: `${prefix}-ingest-${randomUUID()}`,
		rootMessageId: root,
		subject: "fixture",
		from: { email: "buyer@example.test", name: null },
		recipients: [],
		body: "fixture",
		bodyHtml: null,
		sentAt: new Date(),
		direction: "INBOUND",
		providerMessageId: null,
		folderId: null,
		isRead: false,
		starred: false,
		attachments: [
			{
				filename: "fixture.txt",
				mimeType: "text/plain",
				size: 7,
				content: Buffer.from("fixture"),
				contentId: null,
			},
		],
	});
	const event = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: result.messageId },
	});
	expect(event.status).toBe("PENDING");
	expect(await service.processOne(event.id)).toBe("done");
	expect(
		await db.emailMessage.count({
			where: {
				AND: [{ id: result.messageId }, readableMailMessages(recipient)],
			},
		}),
	).toBe(1);
	expect(
		await db.emailAttachment.count({ where: { messageId: result.messageId } }),
	).toBe(1);
	const context = await new AccessService(db).requestContext(
		recipient,
		"google.thread",
		false,
	);
	if (!context) throw Error("missing recipient context");
	const conversation = new ConversationService(
		scoped,
		undefined as never,
		undefined as never,
	);
	const loaded = await withAccess(context, () =>
		conversation.thread(t, recipient),
	);
	expect(loaded.messageCount).toBe(1);
	const attachment = await db.emailAttachment.findFirstOrThrow({
		where: { messageId: result.messageId },
	});
	const attContext = await new AccessService(db).requestContext(
		recipient,
		"google.attachment",
		false,
	);
	if (!attContext) throw Error("missing attachment context");
	const file = await withAccess(attContext, () =>
		conversation.attachmentContent(attachment.id, recipient),
	);
	expect(file.content).not.toBeNull();
	if (!file.content) throw Error("Missing attachment content");
	expect(Buffer.from(file.content).toString()).toBe("fixture");
	expect(
		await db.emailMessageSync.count({
			where: { messageId: result.messageId, userId: actor },
		}),
	).toBe(1);
});

test("manual customer filing updates waiting event in the same transaction", async () => {
	const c = await company(),
		t = await thread(null),
		m = await message(t);
	const contact = await db.contact.create({
		data: {
			firstName: "Fixture",
			email: "customer@example.test",
			companyId: c,
			ownerId: recipient,
		},
	});
	await db.$transaction((tx) =>
		linkCreatedMailCustomer(tx, {
			threadId: t,
			userId: actor,
			companyId: c,
			contactId: contact.id,
			email: "customer@example.test",
			rebuildHistory: false,
		}),
	);
	const event = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: m.id },
	});
	expect([event.status, event.companyId, event.recipientId]).toEqual([
		"PENDING",
		c,
		recipient,
	]);
	expect(await service.processOne(event.id)).toBe("done");
});

test("concurrent source arrival and association do not lose events", async () => {
	for (let i = 0; i < 5; i++) {
		const c = await company(),
			t = await thread(null);
		const [m] = await Promise.all([
			message(t),
			db.emailThread.update({ where: { id: t }, data: { companyId: c } }),
		]);
		const event = await db.mailAutoDistributionEvent.findFirstOrThrow({
			where: { messageId: m.id },
		});
		expect([event.status, event.companyId, event.recipientId]).toEqual([
			"PENDING",
			c,
			recipient,
		]);
		expect(await service.processOne(event.id)).toBe("done");
	}
});

test("independent worker processes a durable event after restart", async () => {
	const c = await company(),
		t = await thread(c),
		m = await message(t);
	const child = spawn(
		process.execPath,
		["scripts/mail-auto-distribution-worker.ts", "--once"],
		{
			cwd: process.cwd(),
			env: process.env,
			stdio: ["ignore", "pipe", "pipe"],
			windowsHide: true,
		},
	);
	let stderr = "";
	child.stderr.on("data", (x) => (stderr += x));
	const status = await new Promise<number | null>((resolve, reject) => {
		child.on("error", reject);
		child.on("close", resolve);
	});
	expect({ status, stderr: stderr.slice(-200) }).toEqual({
		status: 0,
		stderr: "",
	});
	const event = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: m.id },
	});
	expect(event.status).toBe("DONE");
	expect(event.receiptId).toBeTruthy();
	expect(event.copyId).toBeTruthy();
	expect(event.auditId).toBeTruthy();
});

test("recycled customer and unrelated source account are excluded", async () => {
	const c = await company(),
		t = await thread(c);
	await db.customerRecycleEntry.create({
		data: { companyId: c, deletedById: actor },
	});
	const m = await message(t),
		e = await db.mailAutoDistributionEvent.findFirstOrThrow({
			where: { messageId: m.id },
		});
	expect(await service.processOne(e.id)).toBe("skipped");
	expect(await db.mailDistribution.count({ where: { messageId: m.id } })).toBe(
		0,
	);
	const otherAccount = await db.mailboxAccount.create({
		data: {
			userId: actor,
			provider: "IMAP",
			email: `different-${prefix}@example.test`,
		},
	});
	const unrelated = await db.emailMessage.create({
		data: {
			threadId: t,
			rfcMessageId: `${prefix}-unrelated`,
			syncedByUserId: actor,
			direction: "INBOUND",
			fromEmail: "customer@example.test",
			recipients: [],
			sentAt: new Date(),
			syncs: {
				create: {
					userId: actor,
					source: "import",
					mailboxAccountId: otherAccount.id,
				},
			},
		},
	});
	expect(
		await db.mailAutoDistributionEvent.count({
			where: { messageId: unrelated.id },
		}),
	).toBe(0);
});

test("concurrent ownership transfer cannot deliver to stale or new owner", async () => {
	const c = await company(),
		t = await thread(c),
		m = await message(t);
	const event = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: m.id },
	});
	let signal!: () => void;
	const locked = new Promise<void>((r) => {
		signal = r;
	});
	let release!: () => void;
	const proceed = new Promise<void>((r) => {
		release = r;
	});
	const transfer = db.$transaction(async (tx) => {
		await tx.$queryRaw`SELECT id FROM company WHERE id=${c} FOR UPDATE`;
		signal();
		await proceed;
		await tx.company.update({ where: { id: c }, data: { ownerId: other } });
	});
	await locked;
	const pending = service.processOne(event.id);
	await new Promise((r) => setTimeout(r, 75));
	release();
	await transfer;
	const status = await pending;
	expect(["skipped", "deferred"]).toContain(status);
	expect(await db.mailDistribution.count({ where: { messageId: m.id } })).toBe(
		0,
	);
	if (status === "deferred")
		expect(await service.processOne(event.id)).toBe("skipped");
	expect(await db.mailDistribution.count({ where: { messageId: m.id } })).toBe(
		0,
	);
});

test("transaction failure after writing the copy leaves no partial distribution and can recover", async () => {
	const c = await company(),
		t = await thread(c),
		m = await message(t);
	const event = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: m.id },
	});
	const actual = new MailSharingService(scoped);
	const failing = {
		grantMessage: async (
			...args: Parameters<MailSharingService["grantMessage"]>
		) => {
			const hooks = args[4];
			if (!hooks) throw Error("missing hooks");
			return actual.grantMessage(args[0], args[1], args[2], args[3], {
				before: hooks.before,
				after: async (tx, created) => {
					await hooks.after(tx, created);
					throw Error("injected crash");
				},
			});
		},
	} as unknown as MailSharingService;
	expect(
		await new MailAutoDistributionService(scoped, failing).processOne(event.id),
	).toBe("deferred");
	expect(await db.mailDistribution.count({ where: { messageId: m.id } })).toBe(
		0,
	);
	expect(
		await db.emailMessageSync.count({
			where: { messageId: m.id, userId: recipient },
		}),
	).toBe(0);
	expect(
		(
			await db.mailAutoDistributionEvent.findUniqueOrThrow({
				where: { id: event.id },
			})
		).status,
	).toBe("PENDING");
	expect(await service.processOne(event.id)).toBe("done");
	expect(await db.mailDistribution.count({ where: { messageId: m.id } })).toBe(
		1,
	);
});

test("precise rollback requires disable, checks changes, preserves source and is idempotent", async () => {
	const c = await company(),
		t = await thread(c),
		m = await message(t);
	const event = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: m.id },
	});
	expect(await service.processOne(event.id)).toBe("done");
	expect(
		(await rollbackAutomaticDistribution(db, actor, event.id)).status,
	).toBe("disable_first");
	await db.mailAutoDistributionConfig.update({
		where: { id: "workspace" },
		data: { enabled: false },
	});
	expect(
		(await rollbackAutomaticDistribution(db, actor, event.id)).status,
	).toBe("eligible");
	expect(await db.mailDistribution.count({ where: { messageId: m.id } })).toBe(
		1,
	);
	await db.mailPersonalState.update({
		where: { userId_messageId: { userId: recipient, messageId: m.id } },
		data: { isRead: true },
	});
	expect(
		(await rollbackAutomaticDistribution(db, actor, event.id, true)).status,
	).toBe("conflict");
	expect(await db.mailDistribution.count({ where: { messageId: m.id } })).toBe(
		1,
	);
	await db.mailAutoDistributionConfig.update({
		where: { id: "workspace" },
		data: { enabled: true },
	});
	const m2 = await message(t),
		event2 = await db.mailAutoDistributionEvent.findFirstOrThrow({
			where: { messageId: m2.id },
		});
	expect(await service.processOne(event2.id)).toBe("done");
	await db.mailAutoDistributionConfig.update({
		where: { id: "workspace" },
		data: { enabled: false },
	});
	expect(
		(await rollbackAutomaticDistribution(db, actor, event2.id, true)).status,
	).toBe("reverted");
	expect(
		(await rollbackAutomaticDistribution(db, actor, event2.id, true)).status,
	).toBe("already_reverted");
	expect(await db.mailDistribution.count({ where: { messageId: m2.id } })).toBe(
		0,
	);
	expect(
		await db.emailMessageSync.count({
			where: { messageId: m2.id, userId: actor },
		}),
	).toBe(1);
	expect(await db.emailMessage.count({ where: { id: m2.id } })).toBe(1);
	expect(
		await db.accessAudit.count({
			where: { action: "mail.distribute.automatic.rollback", actorId: actor },
		}),
	).toBe(1);
});

test("Agent filing creates the pending event and delivers the associated mail", async () => {
	await db.mailAutoDistributionConfig.update({
		where: { id: "workspace" },
		data: { enabled: true },
	});
	const { fileMailThread } = await import("../../agent/agent/lib/mail-intake");
	const c = await company(),
		t = await thread(null),
		m = await message(t);
	let called = false;
	const result = await fileMailThread(
		{
			threadId: t,
			category: "INQUIRY",
			evidence: "synthetic isolated test",
			companyId: c,
		},
		actor,
		false,
		db,
		false,
		async (_tx, target) => {
			expect(target.companyId).toBe(c);
			called = true;
		},
	);
	expect(result.filed).toBe(true);
	expect(called).toBe(true);
	const event = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: m.id },
	});
	expect([event.status, event.companyId, event.recipientId]).toEqual([
		"PENDING",
		c,
		recipient,
	]);
	expect(await service.processOne(event.id)).toBe("done");
});

test("supervisor restarts a killed real worker and it processes later events", async () => {
	await db.mailAutoDistributionConfig.update({
		where: { id: "workspace" },
		data: { enabled: true },
	});
	const directory = mkdtempSync(join(tmpdir(), "stage3-supervisor-"));
	const starts: number[] = [];
	const supervisorModule =
		"../../../tools/local-runtime/local-service-supervisor.mjs";
	const { superviseService } = await import(supervisorModule);
	const supervised = superviseService({
		name: "stage3-worker",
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
	const wait = async (check: () => boolean | Promise<boolean>) => {
		for (let i = 0; i < 120; i++) {
			if (await check()) return;
			await new Promise((r) => setTimeout(r, 100));
		}
		throw Error("supervisor timed out");
	};
	try {
		await wait(() => starts.length === 1);
		const c = await company(),
			t = await thread(c),
			m = await message(t);
		await wait(
			async () =>
				(
					await db.mailAutoDistributionEvent.findFirst({
						where: { messageId: m.id },
					})
				)?.status === "DONE",
		);
		const firstPid = starts[0];
		if (!firstPid) throw Error("Missing worker PID");
		process.kill(firstPid);
		await wait(() => starts.length >= 2);
		expect(starts[1]).not.toBe(starts[0]);
		const later = await message(t);
		await wait(
			async () =>
				(
					await db.mailAutoDistributionEvent.findFirst({
						where: { messageId: later.id },
					})
				)?.status === "DONE",
		);
		expect(
			await db.mailDistribution.count({
				where: { messageId: later.id, recipientId: recipient },
			}),
		).toBe(1);
	} finally {
		await supervised.stop();
		unlinkSync(join(directory, "worker.log"));
		rmdirSync(directory);
	}
}, 30000);

test("rollback entry checks separate authorization and operates only on selected event", async () => {
	await db.mailAutoDistributionConfig.update({
		where: { id: "workspace" },
		data: { enabled: true },
	});
	const c = await company(),
		t = await thread(c),
		m = await message(t),
		untouched = await message(t);
	const event = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: m.id },
	});
	const otherEvent = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: untouched.id },
	});
	expect(await service.processOne(event.id)).toBe("done");
	expect(await service.processOne(otherEvent.id)).toBe("done");
	await db.mailAutoDistributionConfig.update({
		where: { id: "workspace" },
		data: { enabled: false },
	});
	const run = async (action: string, confirm?: string) => {
		const env = { ...process.env };
		delete env.AUTO_DISTRIBUTION_ROLLBACK_CONFIRM;
		if (confirm) env.AUTO_DISTRIBUTION_ROLLBACK_CONFIRM = confirm;
		const child = spawn(
			process.execPath,
			["scripts/mail-auto-distribution-rollback.ts", action, event.id],
			{
				cwd: process.cwd(),
				env,
				stdio: ["ignore", "pipe", "pipe"],
				windowsHide: true,
			},
		);
		let out = "";
		child.stdout.on("data", (x) => (out += x));
		const status = await new Promise<number | null>((resolve, reject) => {
			child.on("error", reject);
			child.on("close", resolve);
		});
		return { status, out };
	};
	const preview = await run("preview");
	expect(preview.status).toBe(0);
	expect(JSON.parse(preview.out).status).toBe("eligible");
	expect((await run("apply")).status).not.toBe(0);
	expect(await db.mailDistribution.count({ where: { messageId: m.id } })).toBe(
		1,
	);
	const applied = await run("apply", event.id);
	expect(applied.status).toBe(0);
	expect(JSON.parse(applied.out).status).toBe("reverted");
	expect(
		await db.mailDistribution.count({ where: { messageId: untouched.id } }),
	).toBe(1);
}, 30_000);

test("production Agent tool handler files mail and produces a distribution event", async () => {
	await db.mailAutoDistributionConfig.update({
		where: { id: "workspace" },
		data: { enabled: true },
	});
	const tool = (await import("../../agent/agent/tools/file_mail_thread"))
		.default;
	const c = await company(),
		t = await thread(null),
		m = await message(t);
	if (!tool.execute) throw Error("Agent tool handler missing");
	const session = {
		auth: {
			current: { principalType: "user", principalId: actor, attributes: {} },
		},
	};
	const result = await tool.execute(
		{
			threadId: t,
			category: "INQUIRY",
			evidence: "isolated fixture",
			companyId: c,
		},
		{ session } as never,
	);
	expect(result).toMatchObject({ filed: true, companyId: c });
	const event = await db.mailAutoDistributionEvent.findFirstOrThrow({
		where: { messageId: m.id },
	});
	expect(event.status).toBe("PENDING");
	expect(await service.processOne(event.id)).toBe("done");
});

test("disabled fine-grained policy still permits owner distribution and rollback preview", async () => {
	await db.accessPolicy.update({
		where: { id: WORKSPACE_ID },
		data: { enabled: false },
	});
	await db.mailAutoDistributionConfig.update({
		where: { id: "workspace" },
		data: { enabled: true },
	});
	try {
		const c = await company(),
			t = await thread(c),
			m = await message(t);
		const event = await db.mailAutoDistributionEvent.findFirstOrThrow({
			where: { messageId: m.id },
		});
		expect(await service.processOne(event.id)).toBe("done");
		await db.mailAutoDistributionConfig.update({
			where: { id: "workspace" },
			data: { enabled: false },
		});
		const child = spawn(
			process.execPath,
			["scripts/mail-auto-distribution-rollback.ts", "preview", event.id],
			{
				cwd: process.cwd(),
				env: process.env,
				stdio: ["ignore", "pipe", "pipe"],
				windowsHide: true,
			},
		);
		let out = "";
		child.stdout.on("data", (x) => (out += x));
		const status = await new Promise<number | null>((resolve, reject) => {
			child.on("error", reject);
			child.on("close", resolve);
		});
		expect(status).toBe(0);
		expect(JSON.parse(out).status).toBe("eligible");
	} finally {
		await db.accessPolicy.update({
			where: { id: WORKSPACE_ID },
			data: { enabled: true },
		});
	}
});

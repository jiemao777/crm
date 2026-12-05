import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
} from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { db } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import { ActivityStampService } from "../src/crm/activity-stamp.service";
import {
	type MailIngestionResult,
	MailIngestionService,
} from "../src/mail/mail-ingestion.service";
import { mailImportOptions } from "../src/mail-import/mail-import.contracts";
import { MailImportService } from "../src/mail-import/mail-import.service";
import {
	namespaceImportId,
	parseImportEml,
} from "../src/mail-import/mail-import-parser";
import { MailOrganizationService } from "../src/mail-organization/mail-organization.service";
import {
	syntheticEml,
	syntheticMultipart,
	syntheticZip,
} from "./mail-import-fixtures";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
const dedicated = true;
const run = `mail-import-${randomUUID()}`;
const actor = `${run}-owner`;
const other = `${run}-other`;
const users = [actor, other];
const database = accessDatabase(db);
const access = new AccessService(database);
let agentCalls = 0;
const agent = {
	mailReceived: async () => {
		agentCalls++;
	},
	inquiryChanged: async () => {
		agentCalls++;
	},
} as never;
class HookIngestion extends MailIngestionService {
	afterIngest?: (result: MailIngestionResult) => Promise<void>;
	override async forMailbox(
		config: Parameters<MailIngestionService["forMailbox"]>[0],
	) {
		const session = await super.forMailbox(config);
		return {
			ingest: async (message: Parameters<typeof session.ingest>[0]) => {
				const result = await session.ingest(message);
				await this.afterIngest?.(result);
				return result;
			},
		};
	}
}
const ingestion = new HookIngestion(
	database,
	new ActivityStampService(database),
	agent,
	new MailOrganizationService(database, access),
);
const service = new MailImportService(database, access, ingestion);
let accountId = "";
let otherAccount = "";
let storage = "";
let createdWorkspace = false;
const priorStorage = process.env.MAIL_IMPORT_STORAGE_DIR;
async function acting<T>(userId: string, operation: () => Promise<T>) {
	const context = await access.requestContext(
		userId,
		"mailImport.upload",
		true,
	);
	return context ? withAccess(context, operation) : operation();
}
async function upload(
	data: Buffer,
	filename = "fixture.eml",
	options: Record<string, unknown> = {},
) {
	const multipart = syntheticMultipart(data, filename);
	return acting(actor, () =>
		service.upload(
			actor,
			Readable.from([multipart.buffer]),
			multipart.headers,
			mailImportOptions.parse({ mailboxAccountId: accountId, ...options }),
		),
	);
}
async function cleanup() {
	await db.mailImportJob.deleteMany({ where: { userId: { in: users } } });
	await db.activity.deleteMany({ where: { createdById: { in: users } } });
	await db.emailThread.deleteMany({
		where: { messages: { some: { syncedByUserId: { in: users } } } },
	});
	await db.mailRule.deleteMany({ where: { userId: { in: users } } });
	await db.mailBlacklist.deleteMany({ where: { userId: { in: users } } });
	await db.mailFolder.deleteMany({ where: { userId: { in: users } } });
	if (storage)
		for (const file of await readdir(storage))
			await unlink(join(storage, file));
}
beforeAll(async () => {
	if (!dedicated) return;
	storage = await mkdtemp(join(tmpdir(), "crm-mail-import-integration-"));
	process.env.MAIL_IMPORT_STORAGE_DIR = storage;
	createdWorkspace = !(await db.organization.findUnique({
		where: { id: WORKSPACE_ID },
	}));
	await db.organization.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, name: run, slug: run, createdAt: new Date() },
		update: {},
	});
	for (const id of users) {
		await db.user.create({
			data: { id, name: id, email: `${id}@example.test` },
		});
		await db.member.create({
			data: {
				id: `${id}-member`,
				userId: id,
				organizationId: WORKSPACE_ID,
				role: "owner",
				createdAt: new Date(),
			},
		});
	}
	accountId = (
		await db.mailboxAccount.create({
			data: { userId: actor, provider: "zoho", email: "sales@example.test" },
		})
	).id;
	otherAccount = (
		await db.mailboxAccount.create({
			data: { userId: other, provider: "zoho", email: `${run}@example.test` },
		})
	).id;
}, 30000);
beforeEach(async () => {
	if (!dedicated) return;
	ingestion.afterIngest = undefined;
	agentCalls = 0;
	await db.user.updateMany({
		where: { id: { in: users } },
		data: { disabledAt: null },
	});
	await db.mailboxAccount.updateMany({
		where: { userId: { in: users } },
		data: { enabled: true },
	});
	await cleanup();
});
afterAll(async () => {
	if (!dedicated) return;
	service.onModuleDestroy();
	await cleanup();
	await db.accessMailboxGrant.deleteMany({
		where: { OR: [{ ownerId: { in: users } }, { recipientId: { in: users } }] },
	});
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	if (
		createdWorkspace &&
		!(await db.member.count({ where: { organizationId: WORKSPACE_ID } }))
	)
		await db.organization.delete({ where: { id: WORKSPACE_ID } });
	await rmdir(storage);
	if (priorStorage === undefined) delete process.env.MAIL_IMPORT_STORAGE_DIR;
	else process.env.MAIL_IMPORT_STORAGE_DIR = priorStorage;
	await db.$disconnect();
}, 30000);

describe.skipIf(!dedicated)("owned historical mail import execution", () => {
	it("rejects foreign or disabled accounts and foreign folders before creating storage", async () => {
		await expect(
			upload(syntheticEml(`${run}-foreign@example.test`), "fixture.eml", {
				mailboxAccountId: otherAccount,
			}),
		).rejects.toBeInstanceOf(ForbiddenException);
		await db.mailboxAccount.update({
			where: { id: accountId },
			data: { enabled: false },
		});
		await expect(
			upload(syntheticEml(`${run}-disabled@example.test`)),
		).rejects.toBeInstanceOf(ForbiddenException);
		await db.mailboxAccount.update({
			where: { id: accountId },
			data: { enabled: true },
		});
		const folder = await db.mailFolder.create({
			data: { userId: other, name: "Private" },
		});
		await expect(
			upload(syntheticEml(`${run}-folder@example.test`), "fixture.eml", {
				folderId: folder.id,
			}),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(await readdir(storage)).toEqual([]);
		expect(await db.mailImportJob.count({ where: { userId: actor } })).toBe(0);
	});
	it("imports under guarded actor scope without claiming a hidden global RFC or its thread", async () => {
		const id = `${run}-hidden@example.test`;
		const hidden = await db.emailThread.create({
			data: {
				rootMessageId: `<${run}-root@example.test>`,
				firstMessageAt: new Date(0),
				lastMessageAt: new Date(0),
				messages: {
					create: {
						rfcMessageId: `<${id}>`,
						syncedByUserId: other,
						fromEmail: "buyer@example.test",
						recipients: [],
						subject: "Hidden original",
						body: "Hidden body",
						direction: "INBOUND",
						sentAt: new Date(0),
						syncs: {
							create: {
								userId: other,
								source: "fixture",
								mailboxAccountId: otherAccount,
							},
						},
					},
				},
			},
			include: { messages: true },
		});
		const job = await upload(
			syntheticEml(
				id,
				"Imported copy",
				"buyer@example.test",
				`${run}-root@example.test`,
			),
		);
		expect(await service.runNext(job.id)).toBe(true);
		const finished = await acting(actor, () => service.get(actor, job.id));
		expect(finished.status).toBe("COMPLETED");
		expect(finished.imported).toBe(1);
		const message = await db.emailMessage.findUniqueOrThrow({
			where: { rfcMessageId: namespaceImportId(actor, id) },
			include: { syncs: true },
		});
		expect(message.originalRfcMessageId).toBe(`<${id}>`);
		expect(message.threadId).not.toBe(hidden.id);
		expect(message.syncs[0]?.userId).toBe(actor);
		expect(message.syncs[0]?.source).toBe(`import:${accountId}`);
		expect(
			await db.emailMessageSync.count({
				where: { messageId: hidden.messages[0]?.id, userId: actor },
			}),
		).toBe(0);
		expect(
			(
				await db.emailMessage.findUniqueOrThrow({
					where: { id: hidden.messages[0]?.id },
				})
			).body,
		).toBe("Hidden body");
		expect(agentCalls).toBe(0);
		await expect(
			acting(other, () => service.get(other, job.id)),
		).rejects.toBeInstanceOf(NotFoundException);
		await expect(
			acting(other, () => service.entries(other, { id: job.id, limit: 50 })),
		).rejects.toBeInstanceOf(NotFoundException);
		await expect(
			acting(other, () => service.cancel(other, job.id, finished.version)),
		).rejects.toBeInstanceOf(ConflictException);
	});
	it("counts duplicates from the ledger and preserves the first imported body and provider ID", async () => {
		const id = `${run}-same@example.test`;
		const first = await upload(syntheticEml(id, "First body"));
		await service.runNext(first.id);
		const original = await db.emailMessage.findUniqueOrThrow({
			where: { rfcMessageId: namespaceImportId(actor, id) },
			include: { syncs: true },
		});
		const duplicate = await upload(syntheticEml(id, "Replacement body"));
		await service.runNext(duplicate.id);
		const result = await service.get(actor, duplicate.id);
		expect(result).toMatchObject({
			total: 1,
			imported: 0,
			duplicates: 1,
			failed: 0,
		});
		const unchanged = await db.emailMessage.findUniqueOrThrow({
			where: { id: original.id },
			include: { syncs: true },
		});
		expect(unchanged.subject).toBe("First body");
		expect(unchanged.syncs[0]?.providerMessageId).toBe(
			original.syncs[0]?.providerMessageId,
		);
	});
	it("recovers a message written before the ledger completion as IMPORTED, including its folder", async () => {
		const id = `${run}-restart@example.test`;
		const raw = syntheticEml(id);
		const folder = await db.mailFolder.create({
			data: { userId: actor, mailboxAccountId: accountId, name: "Archive" },
		});
		const job = await upload(raw, "fixture.eml", { folderId: folder.id });
		const entry = await db.mailImportEntry.create({
			data: { jobId: job.id, entryKey: "eml:0", ordinal: 0 },
		});
		const parsed = await parseImportEml(raw, actor, "sales@example.test");
		parsed.message.providerMessageId = entry.id;
		parsed.message.originalRfcMessageId = parsed.originalRfcMessageId;
		await acting(actor, async () => {
			const session = await ingestion.forMailbox({
				userId: actor,
				source: "import",
				mailboxAccountId: accountId,
				mailboxAddress: "sales@example.test",
				autoCreate: false,
			});
			await session.ingest(parsed.message);
		});
		await db.mailImportJob.update({
			where: { id: job.id },
			data: {
				status: "RUNNING",
				leaseId: "old-worker",
				leaseUntil: new Date(0),
			},
		});
		const restarted = new MailImportService(database, access, ingestion);
		await restarted.runNext(job.id);
		const result = await service.get(actor, job.id);
		expect(result).toMatchObject({
			status: "COMPLETED",
			total: 1,
			imported: 1,
			duplicates: 0,
		});
		const completed = await db.mailImportEntry.findUniqueOrThrow({
			where: { id: entry.id },
		});
		expect(completed.status).toBe("IMPORTED");
		expect(
			await db.emailMessage.count({
				where: { rfcMessageId: parsed.message.rfcMessageId },
			}),
		).toBe(1);
		expect(
			await db.mailPersonalState.findFirst({
				where: { userId: actor, messageId: completed.messageId ?? "" },
				select: { folderId: true },
			}),
		).toEqual({ folderId: folder.id });
	});
	it("retains mail with an unknown sender, rejects non-EML ZIP entries and maintains stable pagination", async () => {
		const zip = syntheticZip([
			{ path: "first.eml", data: syntheticEml(`${run}-zip1@example.test`) },
			{ path: "bad.eml", data: Buffer.from("From: No email\r\n\r\nBad") },
			{ path: "attachment.csv", data: Buffer.from("CSV is not mail") },
			{ path: "last.eml", data: syntheticEml(`${run}-zip2@example.test`) },
		]);
		const job = await upload(zip, "fixture.zip");
		await service.runNext(job.id);
		expect(await service.get(actor, job.id)).toMatchObject({
			status: "COMPLETED",
			total: 4,
			imported: 3,
			failed: 1,
		});
		const first = await service.entries(actor, { id: job.id, limit: 2 });
		expect(first.items.map((entry) => entry.ordinal)).toEqual([0, 1]);
		expect(first.items[1]).toMatchObject({ status: "IMPORTED", error: null });
		const recovered = await db.emailMessage.findUniqueOrThrow({
			where: { id: first.items[1]?.messageId ?? "" },
		});
		expect(recovered.fromEmail).toBe("unknown@import.invalid");
		expect(recovered.body).toContain("Bad");
		const second = await service.entries(actor, {
			id: job.id,
			limit: 2,
			cursor: first.nextCursor,
		});
		expect(second.items.map((entry) => entry.ordinal)).toEqual([2, 3]);
		expect(second.items[0]?.error).toContain("EML");
		expect(second.nextCursor).toBeUndefined();
	});
	it("cooperatively cancels between entries, deletes owned storage and records cleanup", async () => {
		const job = await upload(
			syntheticZip([
				{
					path: "first.eml",
					data: syntheticEml(`${run}-cancel1@example.test`),
				},
				{
					path: "second.eml",
					data: syntheticEml(`${run}-cancel2@example.test`),
				},
			]),
			"fixture.zip",
		);
		ingestion.afterIngest = async () => {
			await db.mailImportJob.update({
				where: { id: job.id },
				data: { cancelRequested: true },
			});
		};
		await service.runNext(job.id);
		const result = await service.get(actor, job.id);
		expect(result.status).toBe("CANCELLED");
		expect(result.imported).toBe(1);
		expect(result.storageDeletedAt).not.toBeNull();
		expect(await readdir(storage)).toEqual([]);
		expect(
			await db.emailMessage.count({ where: { syncedByUserId: actor } }),
		).toBe(1);
	});
	it("blocks further entries when the target account is disabled mid-import", async () => {
		const job = await upload(
			syntheticZip([
				{
					path: "first.eml",
					data: syntheticEml(`${run}-disable1@example.test`),
				},
				{
					path: "second.eml",
					data: syntheticEml(`${run}-disable2@example.test`),
				},
			]),
			"fixture.zip",
		);
		ingestion.afterIngest = async () => {
			await db.mailboxAccount.update({
				where: { id: accountId },
				data: { enabled: false },
			});
		};
		await service.runNext(job.id);
		expect(await service.get(actor, job.id)).toMatchObject({
			status: "BLOCKED",
			imported: 1,
			failed: 1,
		});
		expect(
			await db.emailMessage.count({ where: { syncedByUserId: actor } }),
		).toBe(1);
	});
	it("rechecks disabled user status before ingesting the next entry", async () => {
		const job = await upload(
			syntheticZip([
				{ path: "first.eml", data: syntheticEml(`${run}-user1@example.test`) },
				{ path: "second.eml", data: syntheticEml(`${run}-user2@example.test`) },
			]),
			"fixture.zip",
		);
		ingestion.afterIngest = async () => {
			await db.user.update({
				where: { id: actor },
				data: { disabledAt: new Date() },
			});
		};
		await service.runNext(job.id);
		expect(
			await db.mailImportJob.findUniqueOrThrow({
				where: { id: job.id },
				select: { status: true, imported: true, failed: true },
			}),
		).toEqual({ status: "BLOCKED", imported: 1, failed: 1 });
		expect(
			await db.emailMessage.count({ where: { syncedByUserId: actor } }),
		).toBe(1);
	});
	it("keeps active leases exclusive and permits retry without duplicating an accepted write", async () => {
		const job = await upload(syntheticEml(`${run}-retry@example.test`));
		await db.mailImportJob.update({
			where: { id: job.id },
			data: {
				status: "RUNNING",
				leaseId: "active-worker",
				leaseUntil: new Date(Date.now() + 60_000),
			},
		});
		expect(await service.runNext(job.id)).toBe(false);
		await db.mailImportJob.update({
			where: { id: job.id },
			data: { status: "PENDING", leaseId: null, leaseUntil: null },
		});
		ingestion.afterIngest = async () => {
			throw new Error("Synthetic crash after the message write.");
		};
		await service.runNext(job.id);
		const failed = await service.get(actor, job.id);
		expect(failed.failed).toBe(1);
		ingestion.afterIngest = undefined;
		await acting(actor, () => service.retry(actor, job.id, failed.version));
		await service.runNext(job.id);
		expect(await service.get(actor, job.id)).toMatchObject({
			imported: 1,
			duplicates: 0,
			failed: 0,
		});
		expect(
			await db.emailMessage.count({ where: { syncedByUserId: actor } }),
		).toBe(1);
	});
	it("enforces the stored-file quota and cancels pending work before any message writes", async () => {
		const job = await upload(syntheticEml(`${run}-pending@example.test`));
		const cancelled = await acting(actor, () =>
			service.cancel(actor, job.id, job.version),
		);
		expect(cancelled.status).toBe("CANCELLED");
		expect(cancelled.storageDeletedAt).not.toBeNull();
		expect(await service.runNext(job.id)).toBe(false);
		const key = randomUUID();
		await db.mailImportJob.create({
			data: {
				userId: actor,
				mailboxAccountId: accountId,
				filename: "quota.pst",
				storageKey: key,
				size: BigInt(4 * 1024 ** 3),
				format: "PST",
				options: mailImportOptions.parse({ mailboxAccountId: accountId }),
				failures: [],
				status: "COMPLETED",
			},
		});
		await expect(
			upload(syntheticEml(`${run}-quota@example.test`)),
		).rejects.toThrow("quota");
		expect(await readdir(storage)).toEqual([]);
	});
	it("keeps personal rules disabled for historical mail unless explicitly requested", async () => {
		await db.mailBlacklist.create({
			data: { userId: actor, kind: "ADDRESS", value: "buyer@example.test" },
		});
		const normal = await upload(syntheticEml(`${run}-historic@example.test`));
		await service.runNext(normal.id);
		const normalEntry = await db.mailImportEntry.findFirstOrThrow({
			where: { jobId: normal.id },
		});
		expect(
			await db.mailPersonalState.findFirst({
				where: { userId: actor, messageId: normalEntry.messageId ?? "" },
			}),
		).toBeNull();
		const apply = await upload(
			syntheticEml(`${run}-rules@example.test`),
			"fixture.eml",
			{ skipRules: false },
		);
		await service.runNext(apply.id);
		const applyEntry = await db.mailImportEntry.findFirstOrThrow({
			where: { jobId: apply.id },
		});
		expect(
			await db.mailPersonalState.findFirst({
				where: { userId: actor, messageId: applyEntry.messageId ?? "" },
				select: { deletedAt: true, notificationsMuted: true },
			}),
		).toMatchObject({ notificationsMuted: true, deletedAt: expect.any(Date) });
		expect(agentCalls).toBe(0);
	});
});

import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
} from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db, type Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
} from "@nestjs/common";
import { AccessService } from "../src/access/access.service";
import { withAccess } from "../src/access/access-context";
import { accessDatabase } from "../src/access/access-database";
import {
	mailImportListPageInput,
	mailImportOptions,
} from "../src/mail-import/mail-import.contracts";
import { MailImportService } from "../src/mail-import/mail-import.service";
import { importHistoryCursor } from "../src/mail-import/mail-import-history";
import { requireOwnedMailDatabase } from "./support/owned-mail-database";

requireOwnedMailDatabase();
if (
	process.env.MAIL_SENDING_ENABLED !== "false" ||
	process.env.MAIL_AUTO_SYNC_ENABLED !== "false" ||
	process.env.AGENT_BACKGROUND_TASKS_ENABLED !== "false"
)
	throw new Error("Mail and Agent background work must be disabled.");

const run = `import-history-${randomUUID()}`;
const actor = `${run}-actor`;
const foreign = `${run}-foreign`;
const users = [actor, foreign];
const roleId = `${run}-role`;
const oldestId = `${run}-job-105`;
const foreignId = `${run}-foreign-job`;
const retainedKey = randomUUID();
const otherRetainedKey = randomUUID();
const stamp = new Date("2026-10-08T04:00:00.000Z");
const guarded = accessDatabase(db);
const access = new AccessService(guarded);
const service = new MailImportService(guarded, access, {} as never);
let storage = "";
let beforePolicy: Prisma.AccessPolicyGetPayload<object> | null = null;
let capturedPolicy = false;
let createdWorkspace = false;
const priorStorage = process.env.MAIL_IMPORT_STORAGE_DIR;

function jobData(index: number): Prisma.MailImportJobCreateManyInput {
	const at = new Date(stamp.getTime() - Math.floor(index / 2) * 1000);
	return {
		id: `${run}-job-${String(index).padStart(3, "0")}`,
		userId: actor,
		filename:
			index === 105
				? "retained-source-older-than-100.eml"
				: `history-${index}.eml`,
		storageKey:
			index === 105
				? retainedKey
				: index === 104
					? otherRetainedKey
					: randomUUID(),
		size: BigInt(index >= 104 ? 2 * 1024 ** 3 : 100),
		format: "EML",
		options: mailImportOptions.parse({}),
		status: "COMPLETED",
		failures: [],
		storageDeletedAt: index >= 104 ? null : at,
		version: 1,
		createdAt: at,
		updatedAt: at,
	};
}
async function grants(actions: ("read" | "update")[]) {
	await db.accessRole.update({
		where: { id: roleId },
		data: {
			grants: actions.map((action) => ({
				resource: "mail",
				action,
				scope: "own",
			})),
			version: { increment: 1 },
		},
	});
}
async function scoped<T>(
	path: string,
	mutation: boolean,
	operation: () => Promise<T>,
) {
	const context = await access.requestContext(actor, path, mutation);
	return context ? withAccess(context, operation) : operation();
}
async function page(cursor?: string, limit = 20) {
	return scoped("mailImport.listPage", false, () =>
		service.listPage(actor, { cursor, limit }),
	);
}
async function fullHistory() {
	const rows: Awaited<ReturnType<typeof service.listPage>>["items"] = [];
	let cursor: string | undefined;
	for (let index = 0; index < 20; index++) {
		const result = await page(cursor, 17);
		rows.push(...result.items);
		if (!result.nextCursor) return rows;
		cursor = result.nextCursor;
	}
	throw new Error("Import history cursor did not terminate.");
}

beforeAll(async () => {
	beforePolicy = await db.accessPolicy.findUnique({
		where: { id: WORKSPACE_ID },
	});
	capturedPolicy = true;
	if (!(await db.organization.findUnique({ where: { id: WORKSPACE_ID } }))) {
		createdWorkspace = true;
		await db.organization.create({
			data: { id: WORKSPACE_ID, name: run, slug: run, createdAt: new Date() },
		});
	}
	await db.accessPolicy.upsert({
		where: { id: WORKSPACE_ID },
		create: { id: WORKSPACE_ID, enabled: true, version: 1 },
		update: { enabled: true },
	});
	await db.accessRole.create({
		data: {
			id: roleId,
			name: roleId,
			grants: [
				{ resource: "mail", action: "read", scope: "own" },
				{ resource: "mail", action: "update", scope: "own" },
			],
		},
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
	storage = await mkdtemp(join(tmpdir(), "crm-import-history-integration-"));
	process.env.MAIL_IMPORT_STORAGE_DIR = storage;
}, 30000);

beforeEach(async () => {
	await grants(["read", "update"]);
	await db.mailImportJob.deleteMany({ where: { userId: { in: users } } });
	for (const file of await readdir(storage)) await unlink(join(storage, file));
	await db.mailImportJob.createMany({
		data: Array.from({ length: 106 }, (_, index) => jobData(index)),
	});
	await db.mailImportJob.create({
		data: {
			...jobData(0),
			id: foreignId,
			userId: foreign,
			filename: "foreign-private-source.eml",
			storageKey: randomUUID(),
			storageDeletedAt: null,
		},
	});
	await db.mailImportEntry.createMany({
		data: [
			{
				jobId: oldestId,
				entryKey: "kept-imported.eml",
				status: "IMPORTED",
				ordinal: 0,
			},
			{
				jobId: oldestId,
				entryKey: "kept-duplicate.eml",
				status: "DUPLICATE",
				ordinal: 1,
			},
		],
	});
	await writeFile(join(storage, retainedKey), "synthetic retained source");
	await writeFile(
		join(storage, otherRetainedKey),
		"other synthetic retained source",
	);
}, 30000);

afterAll(async () => {
	service.onModuleDestroy();
	await db.mailImportJob.deleteMany({ where: { userId: { in: users } } });
	await db.accessAudit.deleteMany({ where: { actorId: { in: users } } });
	await db.accessMember.deleteMany({ where: { userId: { in: users } } });
	await db.member.deleteMany({ where: { userId: { in: users } } });
	await db.user.deleteMany({ where: { id: { in: users } } });
	await db.accessRole.deleteMany({ where: { id: roleId } });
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
	if (storage) {
		for (const file of await readdir(storage))
			await unlink(join(storage, file));
		await rmdir(storage);
	}
	if (priorStorage === undefined) delete process.env.MAIL_IMPORT_STORAGE_DIR;
	else process.env.MAIL_IMPORT_STORAGE_DIR = priorStorage;
	expect(
		await db.mailImportJob.count({ where: { userId: { in: users } } }),
	).toBe(0);
	expect(await db.mailImportEntry.count({ where: { jobId: oldestId } })).toBe(
		0,
	);
	expect(
		await db.accessAudit.count({ where: { actorId: { in: users } } }),
	).toBe(0);
	expect(await db.user.count({ where: { id: { in: users } } })).toBe(0);
	expect(await db.accessRole.count({ where: { id: roleId } })).toBe(0);
	if (capturedPolicy)
		expect(
			await db.accessPolicy.findUnique({ where: { id: WORKSPACE_ID } }),
		).toEqual(beforePolicy);
	await db.$disconnect();
}, 30000);

describe("owned import history pagination", () => {
	it("preserves the old hundred-item array and exposes twenty-job pages", async () => {
		const legacy = await service.list(actor);
		expect(Array.isArray(legacy)).toBe(true);
		expect(legacy).toHaveLength(100);
		expect(legacy.some((job) => job.id === oldestId)).toBe(false);
		const first = await service.listPage(
			actor,
			mailImportListPageInput.parse({}),
		);
		expect(first.items).toHaveLength(20);
		expect(first.nextCursor).toBeString();
		expect(first.items.every((job) => job.userId === actor)).toBe(true);
	});
	it("walks beyond one hundred jobs with stable date and ID ordering and owned ledger counts", async () => {
		const rows = await fullHistory();
		const expected = await db.mailImportJob.findMany({
			where: { userId: actor },
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
			select: { id: true },
		});
		expect(rows.map((job) => job.id)).toEqual(expected.map((job) => job.id));
		expect(rows).toHaveLength(106);
		expect(new Set(rows.map((job) => job.id)).size).toBe(106);
		expect(rows.find((job) => job.id === oldestId)).toMatchObject({
			filename: "retained-source-older-than-100.eml",
			storageDeletedAt: null,
			total: 2,
			imported: 1,
			duplicates: 1,
		});
		expect(rows.some((job) => job.id === foreignId)).toBe(false);
	});
	it("keeps a current walk stable when a newer task is added between pages", async () => {
		const first = await page(undefined, 20);
		const addedId = `${run}-newer`;
		await db.mailImportJob.create({
			data: {
				...jobData(0),
				id: addedId,
				createdAt: new Date(stamp.getTime() + 1000),
				storageKey: randomUUID(),
			},
		});
		const ids = first.items.map((job) => job.id);
		let cursor = first.nextCursor;
		while (cursor) {
			const result = await page(cursor);
			ids.push(...result.items.map((job) => job.id));
			cursor = result.nextCursor;
		}
		expect(ids).toHaveLength(106);
		expect(new Set(ids).size).toBe(106);
		expect(ids.includes(addedId)).toBe(false);
		expect((await page()).items[0]?.id).toBe(addedId);
	});
	it("rejects foreign, unknown, tampered and deleted cursors without falling back to another history", async () => {
		const owned = await db.mailImportJob.findUniqueOrThrow({
			where: { id: oldestId },
		});
		const stranger = await db.mailImportJob.findUniqueOrThrow({
			where: { id: foreignId },
		});
		const staleId = `${run}-stale`;
		const stale = await db.mailImportJob.create({
			data: { ...jobData(0), id: staleId, storageKey: randomUUID() },
		});
		await db.mailImportJob.delete({ where: { id: stale.id } });
		for (const cursor of [
			"not-a-cursor",
			`${stamp.toISOString()}|unknown`,
			importHistoryCursor(stranger),
			importHistoryCursor({
				...owned,
				createdAt: new Date(owned.createdAt.getTime() + 1),
			}),
			importHistoryCursor(stale),
		]) {
			await expect(page(cursor)).rejects.toBeInstanceOf(BadRequestException);
			await expect(page(cursor)).rejects.toThrow(
				"Import history cursor is unavailable. Refresh history.",
			);
		}
	});
	it("rechecks read eligibility under an old allowed context before listing or cleaning a source", async () => {
		const context = await access.requestContext(
			actor,
			"mailImport.cancel",
			true,
		);
		if (!context) throw new Error("Expected guarded import context.");
		await grants(["update"]);
		await expect(
			withAccess(context, () => service.listPage(actor, { limit: 20 })),
		).rejects.toBeInstanceOf(ForbiddenException);
		await expect(
			withAccess(context, () => service.cancel(actor, oldestId, 1)),
		).rejects.toBeInstanceOf(ForbiddenException);
		expect(
			(await db.mailImportJob.findUniqueOrThrow({ where: { id: oldestId } }))
				.version,
		).toBe(1);
		expect((await readdir(storage)).sort()).toEqual(
			[retainedKey, otherRetainedKey].sort(),
		);
		await grants(["read", "update"]);
		expect(
			(await withAccess(context, () => service.listPage(actor, { limit: 20 })))
				.items,
		).toHaveLength(20);
	});
	it("rejects revoked write eligibility and changed or foreign confirmations before cleanup", async () => {
		const context = await access.requestContext(
			actor,
			"mailImport.cancel",
			true,
		);
		if (!context) throw new Error("Expected guarded import context.");
		await grants(["read"]);
		await expect(
			withAccess(context, () => service.cancel(actor, oldestId, 1)),
		).rejects.toBeInstanceOf(ForbiddenException);
		await grants(["read", "update"]);
		await expect(
			withAccess(context, () => service.cancel(actor, oldestId, 2)),
		).rejects.toBeInstanceOf(ConflictException);
		await expect(
			withAccess(context, () => service.cancel(actor, foreignId, 1)),
		).rejects.toBeInstanceOf(ConflictException);
		expect((await readdir(storage)).sort()).toEqual(
			[retainedKey, otherRetainedKey].sort(),
		);
		expect(
			(await db.mailImportJob.findUniqueOrThrow({ where: { id: oldestId } }))
				.cancelRequested,
		).toBe(false);
		expect(
			(await db.mailImportJob.findUniqueOrThrow({ where: { id: foreignId } }))
				.cancelRequested,
		).toBe(false);
	});
	it("finds and cleans a retained source older than the old limit without removing imported entries", async () => {
		const old = (await fullHistory()).find((job) => job.id === oldestId);
		if (!old) throw new Error("Old retained source was unreachable.");
		const usageBefore = await db.mailImportJob.aggregate({
			where: { userId: actor, storageDeletedAt: null },
			_sum: { size: true },
		});
		expect(usageBefore._sum.size).toBe(BigInt(4 * 1024 ** 3));
		const cleaned = await scoped("mailImport.cancel", true, () =>
			service.cancel(actor, old.id, old.version),
		);
		expect(cleaned.storageDeletedAt).not.toBeNull();
		expect(cleaned).toMatchObject({ total: 2, imported: 1, duplicates: 1 });
		expect(await readdir(storage)).toEqual([otherRetainedKey]);
		const usageAfter = await db.mailImportJob.aggregate({
			where: { userId: actor, storageDeletedAt: null },
			_sum: { size: true },
		});
		expect(usageAfter._sum.size).toBe(BigInt(2 * 1024 ** 3));
		expect(await db.mailImportEntry.count({ where: { jobId: oldestId } })).toBe(
			2,
		);
	});
});

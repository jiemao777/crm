import { expect, test } from "bun:test";
import { mkdtemp, readdir, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Db } from "@crm/db";
import { writeCustomerDocument } from "../src/companies/customer-document-storage";
import { CustomerDocumentsService } from "../src/companies/customer-documents.service";

test("reserved file deletion retries finalization after a database failure", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-delete-retry-"));
	const previous = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
	process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
	const stored = await writeCustomerDocument(root, new Uint8Array([1, 2]), 10);
	let fail = true;
	const writes: unknown[] = [];
	const db = {
		customerDocument: {
			findFirst: async () => ({ id: "document" }),
			updateMany: async (input: unknown) => {
				writes.push(input);
				if (fail) throw new Error("Database disconnected");
				return { count: 1 };
			},
		},
	} as unknown as Db;
	const target = { id: "document", storageKey: stored.storageKey, version: 4 };
	try {
		const service = new CustomerDocumentsService(db);
		await expect(service.finishReservedDeletion(target)).rejects.toThrow(
			"Database disconnected",
		);
		expect(await readdir(root)).toEqual([]);
		fail = false;
		expect(await service.finishReservedDeletion(target)).toEqual({
			id: "document",
			deleted: true,
		});
		expect(writes[1]).toHaveProperty("where", {
			...target,
			status: "DELETING",
		});
		expect(writes[1]).toHaveProperty("data.status", "DELETED");
		expect(writes[1]).toHaveProperty("data.deletedAt");
	} finally {
		if (previous === undefined)
			delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previous;
		await rmdir(root);
	}
});
test("unreserved document deletion never reaches filesystem cleanup or database update", async () => {
	let writes = 0;
	const db = {
		customerDocument: {
			findFirst: async () => null,
			updateMany: async () => {
				writes++;
				return { count: 1 };
			},
		},
	} as unknown as Db;
	await expect(
		new CustomerDocumentsService(db).finishReservedDeletion({
			id: "document",
			storageKey: "invalid",
			version: 4,
		}),
	).rejects.toThrow("文档删除状态已变更");
	expect(writes).toBe(0);
});

test("deletion recovery is unavailable without storage configuration and performs no database scan", async () => {
	const previous = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
	delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
	let reads = 0;
	const db = {
		customerDocument: {
			findMany: async () => {
				reads++;
				return [];
			},
		},
	} as unknown as Db;
	try {
		expect(
			await new CustomerDocumentsService(db).recoverPendingDeletions(),
		).toEqual({ available: false, deleted: [], failed: [], nextCursor: null });
		expect(reads).toBe(0);
	} finally {
		if (previous !== undefined)
			process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previous;
	}
});

test("pending deletion recovery continues after individual failures and paginates all reserved records", async () => {
	const previous = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
	process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = tmpdir();
	const scans: unknown[] = [];
	const rows = Array.from({ length: 100 }, (_, index) => ({
		id: `record-${String(index).padStart(3, "0")}`,
		storageKey: `key-${index}`,
		version: 4,
	}));
	const db = {
		customerDocument: {
			findMany: async (query: unknown) => {
				scans.push(query);
				return scans.length === 1 ? rows : [];
			},
		},
	} as unknown as Db;
	const attempts: string[] = [];
	class RecoveryFixture extends CustomerDocumentsService {
		override async finishReservedDeletion(target: {
			id: string;
			storageKey: string;
			version: number;
		}) {
			attempts.push(target.id);
			if (target.id === "record-050") throw new Error("Temporary failure");
			return { id: target.id, deleted: true as const };
		}
	}
	try {
		const service = new RecoveryFixture(db);
		const first = await service.recoverPendingDeletions();
		expect(first.deleted).toHaveLength(99);
		expect(first.failed).toEqual(["record-050"]);
		expect(attempts).toHaveLength(100);
		expect(first.nextCursor).toBe("record-099");
		expect(scans[0]).toHaveProperty("where.status", "DELETING");
		expect(scans[0]).toHaveProperty("take", 100);
		expect(scans[0]).toHaveProperty("orderBy", { id: "asc" });
		const next = await service.recoverPendingDeletions(first.nextCursor!);
		expect(scans[1]).toHaveProperty("where.id.gt", "record-099");
		expect(next.nextCursor).toBeNull();
	} finally {
		if (previous === undefined)
			delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previous;
	}
});

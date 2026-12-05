import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, readdir, rmdir } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { db, type Prisma, PrismaClient } from "@crm/db";
import {
	deleteCustomerDocumentStorage,
	writeCustomerDocument,
} from "../src/companies/customer-document-storage";
import { CustomerDocumentsService } from "../src/companies/customer-documents.service";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./support/owned-mail-database";

const database = new URL(process.env.DATABASE_URL ?? "");
const require = createRequire(
	new URL("../../../packages/db/package.json", import.meta.url),
);
const { PrismaPg } = require("@prisma/adapter-pg");
requireOwnedCustomerDatabase();

test("two service instances finalize the same reserved SQL deletion without changing unrelated ready files", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-delete-concurrent-"));
	const previous = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
	const actor = `delete-concurrent-${randomUUID()}`;
	const log: Prisma.LogDefinition[] = [];
	const firstClient = new PrismaClient({
		log,
		adapter: new PrismaPg({ connectionString: database.toString() }),
	});
	const secondClient = new PrismaClient({
		log,
		adapter: new PrismaPg({ connectionString: database.toString() }),
	});
	const secondService = new CustomerDocumentsService(secondClient);
	const services = [new CustomerDocumentsService(firstClient), secondService];
	process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
	try {
		const reserved = await writeCustomerDocument(
			root,
			new Uint8Array([1, 2, 3]),
			100,
		);
		const preserved = await writeCustomerDocument(
			root,
			new Uint8Array([4, 5, 6]),
			100,
		);
		const data = {
			name: "proof.bin",
			contentType: "application/octet-stream",
			byteSize: 3n,
			uploadedById: actor,
		};
		const target = await db.customerDocument.create({
			data: { ...data, ...reserved, status: "DELETING", version: 2 },
		});
		const ready = await db.customerDocument.create({
			data: { ...data, ...preserved, status: "READY" },
		});
		const results = await Promise.allSettled(
			services.map((service) => service.finishReservedDeletion(target)),
		);
		expect(
			results.filter((result) => result.status === "fulfilled").length,
		).toBeGreaterThanOrEqual(1);
		const deleted = await db.customerDocument.findUniqueOrThrow({
			where: { id: target.id },
		});
		expect(deleted.status).toBe("DELETED");
		expect(deleted.version).toBe(2);
		expect(deleted.deletedAt).not.toBeNull();
		expect(await readdir(root)).toEqual([preserved.storageKey]);
		expect(
			(await db.customerDocument.findUniqueOrThrow({ where: { id: ready.id } }))
				.status,
		).toBe("READY");
		const interrupted = await db.customerDocument.create({
			data: {
				...data,
				storageKey: randomUUID(),
				sha256: reserved.sha256,
				status: "DELETING",
				version: 3,
			},
		});
		expect(await secondService.finishReservedDeletion(interrupted)).toEqual({
			id: interrupted.id,
			deleted: true,
		});
		expect(
			(
				await db.customerDocument.findUniqueOrThrow({
					where: { id: interrupted.id },
				})
			).status,
		).toBe("DELETED");
		expect(await readdir(root)).toEqual([preserved.storageKey]);
	} finally {
		await Promise.all([firstClient.$disconnect(), secondClient.$disconnect()]);
		await db.customerDocument.deleteMany({ where: { uploadedById: actor } });
		expect(
			await db.customerDocument.count({ where: { uploadedById: actor } }),
		).toBe(0);
		for (const key of await readdir(root))
			await deleteCustomerDocumentStorage(root, key);
		await rmdir(root);
		if (previous === undefined)
			delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previous;
	}
});

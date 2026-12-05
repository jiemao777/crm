import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
	mkdtemp,
	readdir,
	readFile,
	rmdir,
	unlink,
	utimes,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Db, db } from "@crm/db";
import { findCommittedCustomerDocumentUpload } from "../src/companies/customer-document-persistence";
import { inspectCustomerDocumentStagingPages } from "../src/companies/customer-document-staging-inspection";
import { CustomerDocumentsService } from "../src/companies/customer-documents.service";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./support/owned-mail-database";

const database = new URL(process.env.DATABASE_URL ?? "");
requireOwnedCustomerDatabase();

for (const committed of [false, true]) {
	test(`a terminated uploader preserves its ${committed ? "committed" : "uncommitted"} file for storage reconciliation`, async () => {
		const root = await mkdtemp(join(tmpdir(), "crm-document-published-crash-"));
		const moduleUrl = new URL(
			"../src/companies/customer-document-storage.ts",
			import.meta.url,
		).href;
		const persistenceUrl = new URL(
			"../src/companies/customer-document-persistence.ts",
			import.meta.url,
		).href;
		const databaseUrl = new URL(
			"../../../packages/db/src/index.ts",
			import.meta.url,
		).href;
		const company = await db.company.create({
			data: { name: `Published crash ${randomUUID()}` },
		});
		const code = `
		import { Readable } from "node:stream";
		const { writeCustomerDocumentStream } = await import(${JSON.stringify(moduleUrl)});
		const { persistUploadedCustomerDocument } = await import(${JSON.stringify(persistenceUrl)});
		const { db } = await import(${JSON.stringify(databaseUrl)});
		const result = await writeCustomerDocumentStream(${JSON.stringify(root)}, Readable.from([Buffer.from("published fixture")]), 64);
		await db.$transaction(async tx => {
			await persistUploadedCustomerDocument(tx, { ...result, companyId: ${JSON.stringify(company.id)}, folderId: null, uploadedById: "isolated-crash-fixture", name: "fixture.txt", contentType: "text/plain" });
			if (!${JSON.stringify(committed)}) {
				process.stdout.write(JSON.stringify(result) + "\\n");
				setInterval(() => {}, 1000);
				await new Promise(() => {});
			}
		}, { timeout: 10000 });
		process.stdout.write(JSON.stringify(result) + "\\n");
		setInterval(() => {}, 1000);
	`;
		const child = Bun.spawn([process.execPath, "-e", code], {
			stdout: "pipe",
			stderr: "pipe",
		});
		try {
			const reader = child.stdout.getReader();
			const ready = await Promise.race([
				reader.read(),
				Bun.sleep(3000).then(() => {
					throw new Error("Published fixture not ready");
				}),
			]);
			reader.releaseLock();
			const stored = JSON.parse(new TextDecoder().decode(ready.value));
			expect(stored.storageKey).toMatch(/^[0-9a-f-]{36}$/);
			child.kill("SIGKILL");
			expect(await child.exited).not.toBe(0);
			expect(
				await db.customerDocument.count({
					where: { storageKey: stored.storageKey },
				}),
			).toBe(committed ? 1 : 0);
			const receiptInput = {
				...stored,
				companyId: company.id,
				folderId: null,
				uploadedById: "isolated-crash-fixture",
				name: "fixture.txt",
				contentType: "text/plain",
			};
			const receipt = await findCommittedCustomerDocumentUpload(
				db,
				receiptInput,
			);
			if (committed) {
				expect(receipt).toMatchObject({ name: "fixture.txt", version: 1 });
				expect(
					await findCommittedCustomerDocumentUpload(db, receiptInput),
				).toEqual(receipt);
			} else expect(receipt).toBeNull();
			const now = Date.now();
			await utimes(
				join(root, stored.storageKey),
				new Date(now - 10000),
				new Date(now - 10000),
			);
			const service = new CustomerDocumentsService(db);
			const pages = [];
			for await (const page of inspectCustomerDocumentStagingPages(
				root,
				now,
				100,
				5000,
				(keys) => service.countUnreferencedStorage(keys),
			))
				pages.push(page);
			expect(pages.at(-1)).toEqual({
				scanned: 1,
				staleCount: 0,
				unreferencedCount: committed ? 0 : 1,
				truncated: false,
			});
			expect(await readdir(root)).toEqual([stored.storageKey]);
			expect(await readFile(join(root, stored.storageKey), "utf8")).toBe(
				"published fixture",
			);
		} finally {
			if (child.exitCode === null) child.kill("SIGKILL");
			await child.exited;
			for (const key of await readdir(root)) await unlink(join(root, key));
			await rmdir(root);
			await db.customerDocument.deleteMany({
				where: { companyId: company.id },
			});
			await db.company.delete({ where: { id: company.id } });
		}
	}, 10000);
}

test("storage reconciliation preserves every referenced status and detects only old unreferenced files", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-document-reconciliation-"));
	const actor = `zzzz-reconciliation-${randomUUID()}`;
	const now = Date.now();
	const rollback = new Error("rollback document reconciliation fixture");
	try {
		try {
			await db.$transaction(
				async (tx) => {
					for (const status of [
						"PENDING",
						"READY",
						"DELETING",
						"DELETED",
					] as const) {
						const key = randomUUID();
						await writeFile(join(root, key), "preserved");
						await tx.customerDocument.create({
							data: {
								name: status,
								id: `${actor}-${status}`,
								contentType: "text/plain",
								byteSize: 9n,
								sha256: "a".repeat(64),
								storageKey: key,
								uploadedById: actor,
								status,
								deletedAt: status === "DELETED" ? new Date(now) : null,
							},
						});
					}
					await writeFile(join(root, randomUUID()), "preserved");
					await writeFile(join(root, `${randomUUID()}.partial`), "preserved");
					for (const key of await readdir(root))
						await utimes(
							join(root, key),
							new Date(now - 10000),
							new Date(now - 10000),
						);
					await writeFile(join(root, randomUUID()), "preserved");
					const service = new CustomerDocumentsService(tx as unknown as Db);
					const pages = [];
					for await (const page of inspectCustomerDocumentStagingPages(
						root,
						now,
						2,
						5000,
						(keys) => service.countUnreferencedStorage(keys),
					))
						pages.push(page);
					expect(pages.at(-1)).toEqual({
						scanned: 7,
						staleCount: 1,
						unreferencedCount: 1,
						truncated: false,
					});
					expect(await readdir(root)).toHaveLength(7);
					for (const key of await readdir(root))
						expect(await readFile(join(root, key), "utf8")).toBe("preserved");
					const failed = inspectCustomerDocumentStagingPages(
						root,
						now,
						100,
						5000,
						async () => {
							throw new Error("database unavailable");
						},
					);
					await expect(failed.next()).rejects.toThrow("database unavailable");
					expect(await readdir(root)).toHaveLength(7);
					const invalidKey = randomUUID();
					await writeFile(join(root, invalidKey), "wrong size");
					await tx.customerDocument.createMany({
						data: [
							{
								id: `${actor}-missing`,
								name: "missing",
								contentType: "text/plain",
								byteSize: 9n,
								sha256: "a".repeat(64),
								storageKey: randomUUID(),
								uploadedById: actor,
								status: "READY",
							},
							{
								id: `${actor}-invalid`,
								name: "invalid",
								contentType: "text/plain",
								byteSize: 9n,
								sha256: "a".repeat(64),
								storageKey: invalidKey,
								uploadedById: actor,
								status: "READY",
							},
						],
					});
					const metadata = await service.inspectReadyStorage(root, actor);
					expect(metadata).toEqual({
						scanned: 3,
						missingCount: 1,
						invalidCount: 1,
						detachedCount: 3,
						nextCursor: null,
					});
					expect(
						await tx.customerDocument.count({
							where: { uploadedById: actor, status: "READY" },
						}),
					).toBe(3);
					throw rollback;
				},
				{ timeout: 20000 },
			);
		} catch (error) {
			if (error !== rollback) throw error;
		}
		expect(
			await db.customerDocument.count({ where: { uploadedById: actor } }),
		).toBe(0);
	} finally {
		for (const key of await readdir(root)) await unlink(join(root, key));
		await rmdir(root);
	}
});

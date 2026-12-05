import { describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db, Prisma } from "@crm/db";
import { persistUploadedCustomerDocumentFolder } from "../src/companies/customer-document-persistence";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./support/owned-mail-database";

requireOwnedCustomerDatabase();

describe("customer document folder SQL invariants", () => {
	test("folder uploads persist nested directories and bind ready documents to the same customer", async () => {
		const rollback = new Error("rollback isolated folder upload");
		try {
			await db.$transaction(
				async (tx) => {
					const company = await tx.company.create({
						data: { name: `document-sql-${randomUUID()}` },
					});
					const files = ["资料/报价/报价.pdf", "资料/规格.txt"].map(
						(relativePath) => ({
							relativePath,
							contentType: "application/octet-stream",
							byteSize: 4,
							sha256: "0".repeat(64),
							storageKey: randomUUID(),
						}),
					);
					const results = await persistUploadedCustomerDocumentFolder(
						tx,
						company.id,
						"isolated-fixture",
						files,
					);
					expect(results.map((row) => row.relativePath)).toEqual(
						files.map((row) => row.relativePath),
					);
					const rows = await tx.customerDocument.findMany({
						where: { companyId: company.id },
						include: { folder: true },
					});
					expect(rows).toHaveLength(2);
					for (const row of rows) {
						expect(row.status).toBe("READY");
						expect(row.folder?.companyId).toBe(company.id);
						expect(row.byteSize).toBe(BigInt(4));
					}
					const nested = rows.find((row) => row.name === "报价.pdf")!.folder!;
					expect(nested.name).toBe("报价");
					const parent = await tx.customerDocumentFolder.findUniqueOrThrow({
						where: { id: nested.parentId! },
					});
					expect(parent.name).toBe("资料");
					expect(parent.companyId).toBe(company.id);
					throw rollback;
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (error !== rollback) throw error;
		}
	});
	test("root directory names are unique within a customer", async () => {
		await expect(
			db.$transaction(async (tx) => {
				const company = await tx.company.create({
					data: { name: `document-sql-${randomUUID()}` },
				});
				await tx.customerDocumentFolder.create({
					data: { companyId: company.id, name: "资料" },
				});
				await tx.customerDocumentFolder.create({
					data: { companyId: company.id, name: "资料" },
				});
			}),
		).rejects.toHaveProperty("code", "P2002");
	});
	test("a parent directory cannot belong to another customer", async () => {
		await expect(
			db.$transaction(async (tx) => {
				const first = await tx.company.create({
					data: { name: `document-sql-${randomUUID()}` },
				});
				const second = await tx.company.create({
					data: { name: `document-sql-${randomUUID()}` },
				});
				const parent = await tx.customerDocumentFolder.create({
					data: { companyId: first.id, name: "资料" },
				});
				await tx.customerDocumentFolder.create({
					data: { companyId: second.id, parentId: parent.id, name: "子目录" },
				});
			}),
		).rejects.toHaveProperty("code", "P2003");
	});
	test("a document cannot reference a directory belonging to another customer", async () => {
		await expect(
			db.$transaction(async (tx) => {
				const first = await tx.company.create({
					data: { name: `document-sql-${randomUUID()}` },
				});
				const second = await tx.company.create({
					data: { name: `document-sql-${randomUUID()}` },
				});
				const folder = await tx.customerDocumentFolder.create({
					data: { companyId: first.id, name: "资料" },
				});
				await tx.customerDocument.create({
					data: {
						companyId: second.id,
						folderId: folder.id,
						name: "测试.txt",
						contentType: "text/plain",
						byteSize: BigInt(2),
						sha256: "0".repeat(64),
						storageKey: randomUUID(),
						uploadedById: "isolated-fixture",
					},
				});
			}),
		).rejects.toHaveProperty("code", "P2003");
	});
	test("deleting a customer removes its folders and retains document cleanup metadata", async () => {
		const rollback = new Error("rollback isolated document fixture");
		try {
			await db.$transaction(async (tx: Prisma.TransactionClient) => {
				const company = await tx.company.create({
					data: { name: `document-sql-${randomUUID()}` },
				});
				const folder = await tx.customerDocumentFolder.create({
					data: { companyId: company.id, name: "资料" },
				});
				const document = await tx.customerDocument.create({
					data: {
						companyId: company.id,
						folderId: folder.id,
						name: "测试.txt",
						contentType: "text/plain",
						byteSize: BigInt(2),
						sha256: "0".repeat(64),
						storageKey: randomUUID(),
						uploadedById: "isolated-fixture",
					},
				});
				await tx.company.delete({ where: { id: company.id } });
				expect(
					await tx.customerDocumentFolder.count({
						where: { companyId: company.id },
					}),
				).toBe(0);
				const retained = await tx.customerDocument.findUniqueOrThrow({
					where: { id: document.id },
				});
				expect(retained.companyId).toBeNull();
				expect(retained.storageKey).toBe(document.storageKey);
				throw rollback;
			});
		} catch (error) {
			if (error !== rollback) throw error;
		}
	});
});

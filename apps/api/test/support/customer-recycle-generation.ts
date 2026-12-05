import { expect } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, readdir, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Db, PrismaClient } from "@crm/db";
import ExcelJS from "exceljs";
import {
	deleteCustomerDocumentStorage,
	readVerifiedCustomerDocument,
} from "../../src/companies/customer-document-storage";
import { CustomerRecycleService } from "../../src/companies/customer-recycle.service";
import { SalesOrderDocumentGenerationService } from "../../src/deals/sales-order-document-generation.service";

export async function verifyRecycledOrderGeneration(
	database: Db,
	client: PrismaClient,
	recycle: CustomerRecycleService,
	actorId: string,
) {
	const companyId = "fixture-generation-race";
	const orderId = "fixture-generation-order";
	const templateId = "fixture-generation-template";
	const root = await mkdtemp(join(tmpdir(), "crm-generation-race-"));
	const previousStorage = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
	const book = new ExcelJS.Workbook();
	book.addWorksheet("PI").getCell("A1").value = "Original";
	const bytes = Buffer.from(await book.xlsx.writeBuffer());
	const input = {
		companyId,
		orderId,
		templateId,
		templateVersion: 1,
		format: "XLSX",
		requestId: randomUUID(),
	};
	try {
		process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
		await client.company.create({
			data: { id: companyId, name: "Generation race" },
		});
		await client.deal.create({
			data: {
				id: companyId,
				name: "Generation race",
				companyId,
				ownerId: actorId,
			},
		});
		await client.salesOrder.create({
			data: {
				companyId,
				id: orderId,
				orderNumber: orderId,
				status: "CONFIRMED",
				approvalState: "APPROVED",
				dealId: companyId,
				totalAmount: 1,
			},
		});
		await client.salesOrderDocumentTemplate.create({
			data: { id: templateId, name: "Fixture", ownerId: actorId },
		});
		await client.salesOrderDocumentTemplateVersion.create({
			data: {
				id: templateId,
				templateId,
				version: 1,
				filename: "fixture.xlsx",
				content: bytes,
				sha256: createHash("sha256").update(bytes).digest("hex"),
				byteSize: bytes.length,
				bindings: {
					sheet: "PI",
					cells: { A1: "order.number" },
					items: { startRow: 3, capacity: 1, columns: { A: "description" } },
				},
				createdById: actorId,
			},
		});
		let transactions = 0;
		const racingDatabase = {
			...database,
			$transaction: async (...args: Parameters<Db["$transaction"]>) => {
				transactions += 1;
				if (transactions === 2) expect(await readdir(root)).toHaveLength(1);
				const result = await Reflect.apply(
					database.$transaction,
					database,
					args,
				);
				if (transactions === 1)
					await recycle.transition(actorId, "RECYCLE", {
						companyId,
						expectedVersion: 1,
						requestId: randomUUID(),
					});
				return result;
			},
		} as Db;
		await expect(
			new SalesOrderDocumentGenerationService(racingDatabase).generate(
				actorId,
				input,
			),
		).rejects.toMatchObject({
			status: 404,
			message: "客户不存在或已进入回收箱",
		});
		expect(transactions).toBe(3);
		expect(await readdir(root)).toEqual([]);
		expect(await client.customerDocument.count({ where: { companyId } })).toBe(
			0,
		);
		expect(
			await client.salesOrderDocumentGeneration.count({ where: { companyId } }),
		).toBe(0);
		await recycle.transition(actorId, "RESTORE", {
			companyId,
			expectedVersion: 2,
			requestId: randomUUID(),
		});
		const generation = new SalesOrderDocumentGenerationService(database);
		const structuredInput = {
			...input,
			exportSteps: [
				{
					kind: "CELLS",
					edits: [{ sheet: "PI", address: "A1", value: "Export label" }],
				},
				{
					kind: "STRUCTURE",
					operations: [
						{
							sheet: "PI",
							axis: "ROW",
							action: "INSERT",
							position: 1,
							count: 2,
						},
					],
				},
			],
		};
		const saved = await generation.generate(actorId, structuredInput);
		const generatedDocument = await client.customerDocument.findUniqueOrThrow({
			where: { id: saved.id },
		});
		const generatedBytes = await readVerifiedCustomerDocument(
			root,
			generatedDocument.storageKey,
			generatedDocument,
			64 * 1024 * 1024,
		);
		const generatedBook = new ExcelJS.Workbook();
		await generatedBook.xlsx.load(generatedBytes as never);
		expect(generatedBook.getWorksheet("PI")!.getCell("A1").value).toBeNull();
		expect(generatedBook.getWorksheet("PI")!.getCell("A3").value).toBe(
			"Export label",
		);
		expect(await generation.generate(actorId, structuredInput)).toEqual(saved);
		await expect(
			generation.generate(actorId, {
				...structuredInput,
				exportSteps: [
					{
						kind: "STRUCTURE",
						operations: [
							{
								sheet: "PI",
								axis: "ROW",
								action: "INSERT",
								position: 1,
								count: 3,
							},
						],
					},
				],
			}),
		).rejects.toMatchObject({ status: 409 });
		expect(await client.customerDocument.count({ where: { companyId } })).toBe(
			1,
		);
		expect(
			await client.salesOrderDocumentGeneration.count({ where: { companyId } }),
		).toBe(1);
		expect(await readdir(root)).toHaveLength(1);
	} finally {
		if (previousStorage === undefined)
			delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previousStorage;
		const documentIds = (
			await client.customerDocument.findMany({
				where: { companyId },
				select: { id: true },
			})
		).map((row) => row.id);
		await client.accessAudit.deleteMany({
			where: {
				actorId,
				OR: [{ targetId: companyId }, { targetId: { in: documentIds } }],
			},
		});
		await client.salesOrderDocumentGeneration.deleteMany({
			where: { companyId },
		});
		await client.customerDocument.deleteMany({ where: { companyId } });
		await client.salesOrderDocumentTemplateVersion.deleteMany({
			where: { templateId },
		});
		await client.salesOrderDocumentTemplate.deleteMany({
			where: { id: templateId },
		});
		await client.salesOrder.deleteMany({ where: { id: orderId } });
		await client.deal.deleteMany({ where: { id: companyId } });
		await client.customerRecycleReceipt.deleteMany({ where: { companyId } });
		await client.company.deleteMany({ where: { id: companyId } });
		for (const key of await readdir(root))
			await deleteCustomerDocumentStorage(root, key);
		await rmdir(root);
	}
}

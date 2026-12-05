import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { db } from "@crm/db";
import {
	findCommittedCustomerDocumentUpload,
	persistUploadedCustomerDocument,
} from "../src/companies/customer-document-persistence";
import { requireOwnedMailDatabase as requireOwnedCustomerDatabase } from "./support/owned-mail-database";

test("archived document receipts verify actual source snapshots without changing manual uploads", async () => {
	const address = new URL(process.env.DATABASE_URL ?? "");
	requireOwnedCustomerDatabase();
	const companyId = `source-check-${randomUUID()}`;
	const rollback = new Error("Source persistence verification rollback");
	try {
		await db.$transaction(async (tx) => {
			await tx.company.create({
				data: { id: companyId, name: "Isolated source persistence" },
			});
			const input = {
				companyId,
				folderId: null,
				uploadedById: "isolated-source-actor",
				name: "archived.txt",
				contentType: "text/plain",
				byteSize: 7,
				sha256: "0".repeat(64),
				storageKey: randomUUID(),
			};
			const provenance = {
				source: "MAIL",
				sourceAttachmentId: "original",
			} as const;
			const mail = await persistUploadedCustomerDocument(tx, input, provenance);
			expect(
				await findCommittedCustomerDocumentUpload(tx, input, provenance),
			).toEqual(mail);
			expect(
				await findCommittedCustomerDocumentUpload(tx, input, provenance),
			).toEqual(mail);
			await expect(
				findCommittedCustomerDocumentUpload(tx, input),
			).rejects.toThrow("does not match");
			await expect(
				findCommittedCustomerDocumentUpload(tx, input, {
					source: "MAIL",
					sourceAttachmentId: "other",
				}),
			).rejects.toThrow("does not match");
			await expect(
				findCommittedCustomerDocumentUpload(tx, input, {
					source: "SALES_ORDER",
					sourceOrderId: "original",
				}),
			).rejects.toThrow("does not match");
			const orderInput = { ...input, storageKey: randomUUID() };
			const orderProvenance = {
				source: "SALES_ORDER",
				sourceOrderId: "order",
			} as const;
			const order = await persistUploadedCustomerDocument(
				tx,
				orderInput,
				orderProvenance,
			);
			expect(
				await findCommittedCustomerDocumentUpload(
					tx,
					orderInput,
					orderProvenance,
				),
			).toEqual(order);
			const manualInput = { ...input, storageKey: randomUUID() };
			const manual = await persistUploadedCustomerDocument(tx, manualInput);
			expect(
				await findCommittedCustomerDocumentUpload(tx, manualInput),
			).toEqual(manual);
			const rows = await tx.customerDocument.findMany({
				where: { companyId },
				select: { source: true, sourceAttachmentId: true, sourceOrderId: true },
				orderBy: { source: "asc" },
			});
			expect(rows).toEqual([
				{ source: "MANUAL", sourceAttachmentId: null, sourceOrderId: null },
				{ source: "MAIL", sourceAttachmentId: "original", sourceOrderId: null },
				{
					source: "SALES_ORDER",
					sourceAttachmentId: null,
					sourceOrderId: "order",
				},
			]);
			expect(await tx.customerDocument.count({ where: { companyId } })).toBe(3);
			throw rollback;
		});
	} catch (error) {
		if (error !== rollback) throw error;
	}
	expect(await db.company.findUnique({ where: { id: companyId } })).toBeNull();
	expect(await db.customerDocument.count({ where: { companyId } })).toBe(0);
}, 15000);

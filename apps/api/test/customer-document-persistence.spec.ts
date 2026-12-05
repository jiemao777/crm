import { expect, test } from "bun:test";
import type { Prisma } from "@crm/db";
import {
	findCommittedCustomerDocumentUpload,
	persistUploadedCustomerDocument,
	persistUploadedCustomerDocumentFolder,
} from "../src/companies/customer-document-persistence";

test("folder uploads validate every file before creating any directory or document", async () => {
	let calls = 0;
	const unexpected = async () => {
		calls++;
		throw new Error("Unexpected database access");
	};
	const tx = {
		customerDocumentFolder: { findFirst: unexpected, create: unexpected },
		customerDocument: { create: unexpected },
	} as unknown as Prisma.TransactionClient;
	const file = {
		relativePath: "资料/报价.pdf",
		contentType: "application/pdf",
		byteSize: 4,
		sha256: "0".repeat(64),
		storageKey: "bdc1bb4a-097e-4a60-8f04-a5c6f3263862",
	};
	await expect(
		persistUploadedCustomerDocumentFolder(tx, "customer", "actor", [
			file,
			{ ...file, relativePath: "资料/另一个.pdf", sha256: "invalid" },
		]),
	).rejects.toThrow();
	await expect(
		persistUploadedCustomerDocumentFolder(tx, "customer", "actor", [
			file,
			{ ...file, relativePath: "资料/另一个.pdf" },
		]),
	).rejects.toThrow("Duplicate document storage keys");
	expect(calls).toBe(0);
});

test("upload receipts distinguish a committed response loss from absent, conflicting and unavailable results", async () => {
	const input = {
		companyId: "customer",
		folderId: null,
		uploadedById: "actor",
		name: "报价.pdf",
		contentType: "application/pdf",
		byteSize: 4,
		sha256: "0".repeat(64),
		storageKey: "bdc1bb4a-097e-4a60-8f04-a5c6f3263862",
	};
	const committed = {
		...input,
		byteSize: BigInt(4),
		id: "document",
		version: 1,
		status: "READY",
		source: "MANUAL",
		sourceAttachmentId: null,
		sourceOrderId: null,
		archiveRequestId: null,
	};
	let row:
		| (Omit<typeof committed, "sourceAttachmentId" | "sourceOrderId"> & {
				sourceAttachmentId: string | null;
				sourceOrderId: string | null;
		  })
		| null = null;
	let unavailable = false;
	const db = {
		customerDocument: {
			create: async () => {
				row = committed;
				throw new Error("Commit response lost");
			},
			findUnique: async ({ where }: { where: unknown }) => {
				expect(where).toEqual({ storageKey: input.storageKey });
				if (unavailable) throw new Error("Database unavailable");
				return row;
			},
		},
	} as unknown as Prisma.TransactionClient;
	await expect(
		findCommittedCustomerDocumentUpload(db, input),
	).resolves.toBeNull();
	await expect(persistUploadedCustomerDocument(db, input)).rejects.toThrow(
		"response lost",
	);
	expect(await findCommittedCustomerDocumentUpload(db, input)).toEqual({
		id: "document",
		name: "报价.pdf",
		version: 1,
	});
	for (const patch of [
		{ companyId: "other" },
		{ uploadedById: "other" },
		{ sha256: "1".repeat(64) },
		{ byteSize: BigInt(5) },
		{ status: "DELETING" },
		{ source: "MAIL", sourceAttachmentId: "attachment" },
		{ source: "SALES_ORDER", sourceOrderId: "order" },
	]) {
		row = { ...committed, ...patch };
		await expect(
			findCommittedCustomerDocumentUpload(db, input),
		).rejects.toThrow("does not match");
	}
	row = committed;
	unavailable = true;
	await expect(findCommittedCustomerDocumentUpload(db, input)).rejects.toThrow(
		"unavailable",
	);
});

test("uploaded document persistence rejects foreign folders and invalid storage metadata before writes", async () => {
	let reads = 0;
	let writes = 0;
	const tx = {
		customerDocumentFolder: {
			findFirst: async ({ where }: { where: unknown }) => {
				reads++;
				expect(where).toEqual({ id: "foreign", companyId: "customer" });
				return null;
			},
		},
		customerDocument: {
			create: async () => {
				writes++;
				throw new Error("Unexpected write");
			},
		},
	} as unknown as Prisma.TransactionClient;
	const input = {
		companyId: "customer",
		folderId: "foreign",
		uploadedById: "actor",
		name: "报价.pdf",
		contentType: "application/pdf",
		byteSize: 4,
		sha256: "0".repeat(64),
		storageKey: "bdc1bb4a-097e-4a60-8f04-a5c6f3263862",
	};
	await expect(persistUploadedCustomerDocument(tx, input)).rejects.toThrow(
		"does not belong",
	);
	expect(reads).toBe(1);
	for (const patch of [
		{ storageKey: "../other" },
		{ sha256: "invalid" },
		{ byteSize: -1 },
		{ name: "../other.pdf" },
		{ contentType: "application/pdf\r\nHeader: bad" },
		{ source: "MAIL", sourceAttachmentId: "forged" },
	])
		await expect(
			persistUploadedCustomerDocument(tx, { ...input, ...patch }),
		).rejects.toThrow();
	expect(reads).toBe(1);
	expect(writes).toBe(0);
});

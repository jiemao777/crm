import { expect, test } from "bun:test";
import { mkdtemp, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Writable } from "node:stream";
import type { auth } from "@crm/auth";
import type { UserSession } from "@thallesp/nestjs-better-auth";
import type { Response } from "express";
import { CustomerDocumentController } from "../src/companies/customer-document.controller";
import {
	deleteCustomerDocumentStorage,
	writeCustomerDocument,
} from "../src/companies/customer-document-storage";
import type { CustomerDocumentsService } from "../src/companies/customer-documents.service";

const session = { user: { id: "actor" } } as unknown as UserSession<
	typeof auth
>;

test("invalid customer document paths return bad requests before metadata or storage work", async () => {
	let calls = 0;
	const unexpected = async () => {
		calls++;
		throw new Error("Unexpected metadata access");
	};
	const controller = new CustomerDocumentController({
		documentForOperation: unexpected,
		beginDeletion: unexpected,
	} as unknown as CustomerDocumentsService);
	for (const [companyId, documentId] of [
		[" ", "document"],
		["customer", " "],
		["x".repeat(101), "document"],
		["customer", "x".repeat(101)],
	]) {
		for (const publicPool of [false, true]) {
			const download = publicPool
				? controller.publicDownload.bind(controller)
				: controller.privateDownload.bind(controller);
			const deletion = publicPool
				? controller.publicDelete.bind(controller)
				: controller.privateDelete.bind(controller);
			for (const request of [
				() => download(companyId!, documentId!, session, {} as Response),
				() => deletion(companyId!, documentId!, { version: 1 }, session),
			]) {
				await expect(request()).rejects.toMatchObject({ status: 400 });
			}
		}
	}
	expect(calls).toBe(0);
});

test("customer document downloads verify bytes and reauthorize before sending", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-document-controller-"));
	const previous = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
	process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
	const stored = await writeCustomerDocument(
		root,
		new Uint8Array([1, 2, 3, 4]),
		10,
	);
	try {
		for (const failure of [
			"none",
			"public",
			"revoked",
			"changed",
			"corrupt",
		] as const) {
			let calls = 0;
			const row = {
				...stored,
				sha256: failure === "corrupt" ? "0".repeat(64) : stored.sha256,
				byteSize: BigInt(stored.byteSize),
				id: "document",
				companyId: "customer",
				name: "报价.pdf",
				contentType: "application/pdf",
				version: 1,
			};
			const documents = {
				documentForOperation: async (...args: unknown[]) => {
					expect(args).toEqual([
						"actor",
						{ companyId: "customer", documentId: "document" },
						"download",
						failure === "public",
					]);
					calls++;
					if (calls === 2 && failure === "revoked")
						throw new Error("Permission revoked");
					return calls === 2 && failure === "changed"
						? { ...row, version: 2 }
						: row;
				},
			} as unknown as CustomerDocumentsService;
			const headers = new Map<string, string>();
			const contents: Buffer[] = [];
			const response = Object.assign(
				new Writable({
					write: (bytes: Buffer, _encoding, done) => {
						contents.push(Buffer.from(bytes));
						done();
					},
				}),
				{
					setHeader: (key: string, value: string) => headers.set(key, value),
				},
			) as unknown as Response;
			const controller = new CustomerDocumentController(documents);
			const request = (
				failure === "public"
					? controller.publicDownload.bind(controller)
					: controller.privateDownload.bind(controller)
			)("customer", "document", session, response);
			if (failure === "none" || failure === "public") {
				await request;
				expect(contents[0]).toEqual(Buffer.from([1, 2, 3, 4]));
				expect(headers.get("Cache-Control")).toBe("private, no-store");
				expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
				expect(headers.get("Content-Disposition")).toContain("attachment;");
			} else {
				await expect(request).rejects.toThrow();
				expect(contents).toHaveLength(0);
			}
			expect(calls).toBe(failure === "corrupt" ? 1 : 2);
		}
	} finally {
		if (previous === undefined)
			delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previous;
		await deleteCustomerDocumentStorage(root, stored.storageKey);
		await rmdir(root);
	}
});

test("unauthenticated document requests do not query metadata", async () => {
	let calls = 0;
	const documents = {
		documentForOperation: async () => {
			calls++;
			throw new Error("Unexpected read");
		},
	} as unknown as CustomerDocumentsService;
	await expect(
		new CustomerDocumentController(documents).publicDownload(
			"customer",
			"document",
			null,
			{} as Response,
		),
	).rejects.toThrow();
	expect(calls).toBe(0);
});

test("document deletion rejects malformed body and unauthenticated requests before reservation", async () => {
	let calls = 0;
	const documents = {
		beginDeletion: async () => {
			calls++;
			throw new Error("Unexpected reservation");
		},
	} as unknown as CustomerDocumentsService;
	const controller = new CustomerDocumentController(documents);
	for (const body of [
		{ version: 0 },
		{ version: "1" },
		{ version: 1, storageKey: "other" },
	])
		await expect(
			controller.privateDelete("customer", "document", body, session),
		).rejects.toThrow("需要有效的文件版本");
	await expect(
		controller.publicDelete("customer", "document", { version: 1 }, null),
	).rejects.toThrow();
	expect(calls).toBe(0);
});

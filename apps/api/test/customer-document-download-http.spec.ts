import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { access, mkdtemp, readdir, rmdir } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import type { auth } from "@crm/auth";
import { ExpressAdapter } from "@nestjs/platform-express";
import type { UserSession } from "@thallesp/nestjs-better-auth";
import type { Request, Response } from "express";
import { CustomerDocumentController } from "../src/companies/customer-document.controller";
import {
	deleteCustomerDocumentStorage,
	writeCustomerDocumentStream,
} from "../src/companies/customer-document-storage";
import type { CustomerDocumentsService } from "../src/companies/customer-documents.service";
import { disconnectDuringDownload } from "./support/disconnect-during-download";

test("HTTP customer document downloads deliver 65MiB and release snapshots after client cancellation", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-document-http-test-"));
	const previous = process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
	process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = root;
	const size = 65 * 1024 * 1024;
	const chunk = Buffer.alloc(64 * 1024, 42);
	async function* source() {
		for (let offset = 0; offset < size; offset += chunk.length) yield chunk;
	}
	const stored = await writeCustomerDocumentStream(
		root,
		Readable.from(source()),
		size,
	);
	const before = new Set(await readdir(tmpdir()));
	const snapshots = new Set<string>();
	let calls = 0;
	const documents = {
		documentForOperation: async () => {
			calls++;
			for (const name of await readdir(tmpdir()))
				if (name.startsWith("crm-document-download-") && !before.has(name))
					snapshots.add(name);
			return {
				...stored,
				id: "document",
				companyId: "customer",
				name: "报价.bin",
				contentType: "application/octet-stream",
				byteSize: BigInt(size),
				version: 1,
			};
		},
	} as unknown as CustomerDocumentsService;
	const controller = new CustomerDocumentController(documents);
	const session = {
		user: { id: "isolated-fixture" },
	} as unknown as UserSession<typeof auth>;
	const outcomes: string[] = [];
	let complete = () => {};
	let completion = new Promise<void>((resolve) => {
		complete = resolve;
	});
	const app = new ExpressAdapter().getInstance();
	app.get("/download", async (_request: Request, response: Response) => {
		try {
			await controller.publicDownload(
				"customer",
				"document",
				session,
				response,
			);
			outcomes.push("complete");
		} catch {
			outcomes.push("interrupted");
			if (!response.headersSent && !response.destroyed)
				response.status(500).end();
		} finally {
			complete();
		}
	});
	const server = createServer(app);
	try {
		await new Promise<void>((resolve, reject) => {
			server.once("error", reject);
			server.listen(0, "127.0.0.1", resolve);
		});
		const address = server.address();
		if (!address || typeof address === "string")
			throw new Error("Missing fixture listener");
		const url = `http://127.0.0.1:${address.port}/download`;
		const response = await fetch(url);
		expect(response.status).toBe(200);
		expect(response.headers.get("content-length")).toBe(String(size));
		expect(response.headers.get("content-disposition")).toContain(
			"attachment;",
		);
		expect(response.headers.get("cache-control")).toBe("private, no-store");
		expect(response.headers.get("x-content-type-options")).toBe("nosniff");
		const digest = createHash("sha256");
		let received = 0;
		const reader = response.body!.getReader();
		while (true) {
			const result = await reader.read();
			if (result.done) break;
			digest.update(result.value);
			received += result.value.length;
		}
		await completion;
		expect(received).toBe(size);
		expect(digest.digest("hex")).toBe(stored.sha256);
		completion = new Promise<void>((resolve) => {
			complete = resolve;
		});
		await disconnectDuringDownload(address.port, "/download");
		await completion;
		expect(outcomes).toEqual(["complete", "interrupted"]);
		expect(calls).toBe(4);
		expect(snapshots.size).toBe(2);
		for (const name of snapshots)
			await expect(access(join(tmpdir(), name))).rejects.toThrow();
	} finally {
		server.closeAllConnections();
		await new Promise<void>((resolve) => server.close(() => resolve()));
		if (previous === undefined)
			delete process.env.CUSTOMER_DOCUMENT_STORAGE_DIR;
		else process.env.CUSTOMER_DOCUMENT_STORAGE_DIR = previous;
		await deleteCustomerDocumentStorage(root, stored.storageKey);
		await rmdir(root);
	}
}, 20000);

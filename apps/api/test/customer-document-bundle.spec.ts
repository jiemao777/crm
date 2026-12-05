import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { mkdtemp, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { Open, Parse } from "unzipper";
import { withVerifiedCustomerDocumentBundle } from "../src/companies/customer-document-bundle";
import {
	deleteCustomerDocumentStorage,
	writeCustomerDocument,
	writeCustomerDocumentStream,
} from "../src/companies/customer-document-storage";

test("document bundle preserves verified bytes and disambiguates unsafe duplicate names", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-bundle-test-"));
	const first = await writeCustomerDocument(root, Buffer.from("first"), 100);
	const second = await writeCustomerDocument(root, Buffer.from("second"), 100);
	let authorized = false;
	try {
		const documents = [first, second].map((document) => ({
			...document,
			byteSize: BigInt(document.byteSize),
			name: "../same.txt",
		}));
		const firstDocument = documents[0];
		if (!firstDocument) throw new Error("Bundle fixture document missing");
		const output = await withVerifiedCustomerDocumentBundle(
			root,
			documents,
			async () => {
				authorized = true;
			},
			async (stream, size) => {
				expect(authorized).toBe(true);
				const chunks: Buffer[] = [];
				for await (const chunk of stream) chunks.push(Buffer.from(chunk));
				const bytes = Buffer.concat(chunks);
				expect(bytes.length).toBe(size);
				return bytes;
			},
		);
		const archive = await Open.buffer(output);
		expect(archive.files.map((file) => file.path)).toEqual([
			"001-.._same.txt",
			"002-.._same.txt",
		]);
		expect(await archive.files[0]?.buffer()).toEqual(Buffer.from("first"));
		expect(await archive.files[1]?.buffer()).toEqual(Buffer.from("second"));
		let consumed = false;
		await expect(
			withVerifiedCustomerDocumentBundle(
				root,
				documents,
				async () => {
					throw new Error("Authorization withdrawn");
				},
				async () => {
					consumed = true;
				},
			),
		).rejects.toThrow("withdrawn");
		expect(consumed).toBe(false);
		await expect(
			withVerifiedCustomerDocumentBundle(
				root,
				[{ ...firstDocument, sha256: "0".repeat(64) }],
				async () => {},
				async () => {
					consumed = true;
				},
			),
		).rejects.toThrow();
		expect(consumed).toBe(false);
	} finally {
		await deleteCustomerDocumentStorage(root, first.storageKey);
		await deleteCustomerDocumentStorage(root, second.storageKey);
		await rmdir(root);
	}
}, 30000);

test("document bundle streams a verified file larger than 64MiB into a readable ZIP", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-large-bundle-test-"));
	const size = 65 * 1024 * 1024;
	const chunk = Buffer.alloc(64 * 1024, 71);
	async function* source() {
		for (let written = 0; written < size; written += chunk.length) yield chunk;
	}
	const stored = await writeCustomerDocumentStream(
		root,
		Readable.from(source()),
		size,
	);
	try {
		await withVerifiedCustomerDocumentBundle(
			root,
			[{ ...stored, name: "large.bin", byteSize: BigInt(size) }],
			async () => {},
			async (stream, length) => {
				expect(length).toBeGreaterThan(size);
				const parser = stream.pipe(Parse({ forceStream: true }));
				let files = 0;
				for await (const entry of parser) {
					files++;
					expect(entry.path).toBe("001-large.bin");
					const hash = createHash("sha256");
					let received = 0;
					let maximumChunk = 0;
					for await (const bytes of entry) {
						received += bytes.length;
						maximumChunk = Math.max(maximumChunk, bytes.length);
						hash.update(bytes);
					}
					expect(received).toBe(size);
					expect(maximumChunk).toBeLessThanOrEqual(64 * 1024);
					expect(hash.digest("hex")).toBe(stored.sha256);
				}
				expect(files).toBe(1);
			},
		);
	} finally {
		await deleteCustomerDocumentStorage(root, stored.storageKey);
		await rmdir(root);
	}
}, 30000);

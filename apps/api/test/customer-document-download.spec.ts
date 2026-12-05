import { expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { access, mkdtemp, readdir, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { withVerifiedCustomerDocumentDownload } from "../src/companies/customer-document-download";
import {
	customerDocumentStoragePath,
	deleteCustomerDocumentStorage,
	writeCustomerDocument,
	writeCustomerDocumentStream,
} from "../src/companies/customer-document-storage";

test("documents larger than 64MiB download in bounded chunks and canceled requests never consume", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-large-download-test-"));
	const size = 65 * 1024 * 1024;
	const chunk = Buffer.alloc(64 * 1024, 93);
	async function* source() {
		for (let written = 0; written < size; written += chunk.length) yield chunk;
	}
	const stored = await writeCustomerDocumentStream(
		root,
		Readable.from(source()),
		size,
	);
	const expected = { byteSize: BigInt(size), sha256: stored.sha256 };
	try {
		await withVerifiedCustomerDocumentDownload(
			root,
			stored.storageKey,
			expected,
			async (stream, length) => {
				const digest = createHash("sha256");
				let received = 0;
				for await (const bytes of stream) {
					expect(bytes.length).toBeLessThanOrEqual(64 * 1024);
					received += bytes.length;
					digest.update(bytes);
				}
				expect(length).toBe(size);
				expect(received).toBe(size);
				expect(digest.digest("hex")).toBe(stored.sha256);
			},
		);
		const cancellation = new AbortController();
		cancellation.abort(new Error("Download canceled"));
		let consumed = false;
		await expect(
			withVerifiedCustomerDocumentDownload(
				root,
				stored.storageKey,
				expected,
				async () => {
					consumed = true;
				},
				cancellation.signal,
			),
		).rejects.toThrow("canceled");
		expect(consumed).toBe(false);
	} finally {
		await deleteCustomerDocumentStorage(root, stored.storageKey);
		await rmdir(root);
	}
});

test("verified downloads stream an immutable snapshot and clean it after consumer failure", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-download-test-"));
	const bytes = Buffer.alloc(200000, 37);
	const stored = await writeCustomerDocument(root, bytes, bytes.length);
	const expected = { byteSize: BigInt(stored.byteSize), sha256: stored.sha256 };
	const before = new Set(await readdir(tmpdir()));
	const snapshots: string[] = [];
	try {
		await withVerifiedCustomerDocumentDownload(
			root,
			stored.storageKey,
			expected,
			async (stream, size) => {
				expect(size).toBe(bytes.length);
				snapshots.push(
					...(await readdir(tmpdir())).filter(
						(name) =>
							name.startsWith("crm-document-download-") && !before.has(name),
					),
				);
				for (const name of snapshots)
					expect(await readdir(join(tmpdir(), name))).toEqual([]);
				await writeFile(
					customerDocumentStoragePath(root, stored.storageKey),
					Buffer.alloc(bytes.length, 12),
				);
				const chunks: Buffer[] = [];
				for await (const chunk of stream) chunks.push(chunk);
				expect(Buffer.concat(chunks)).toEqual(bytes);
				expect(chunks.length).toBeGreaterThan(1);
			},
		);
		let consumed = false;
		await expect(
			withVerifiedCustomerDocumentDownload(
				root,
				stored.storageKey,
				expected,
				async () => {
					consumed = true;
				},
			),
		).rejects.toThrow("integrity");
		expect(consumed).toBe(false);
		await writeFile(
			customerDocumentStoragePath(root, stored.storageKey),
			bytes,
		);
		await expect(
			withVerifiedCustomerDocumentDownload(
				root,
				stored.storageKey,
				expected,
				async () => {
					snapshots.push(
						...(await readdir(tmpdir())).filter(
							(name) =>
								name.startsWith("crm-document-download-") && !before.has(name),
						),
					);
					throw new Error("Response disconnected");
				},
			),
		).rejects.toThrow("disconnected");
		expect(snapshots.length).toBeGreaterThanOrEqual(2);
		for (const name of snapshots)
			await expect(access(join(tmpdir(), name))).rejects.toThrow();
	} finally {
		await deleteCustomerDocumentStorage(root, stored.storageKey);
		await rmdir(root);
	}
});

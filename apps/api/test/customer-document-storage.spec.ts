import { expect, test } from "bun:test";
import { mkdtemp, readdir, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import {
	customerDocumentStoragePath,
	deleteCustomerDocumentStorage,
	readCustomerDocument,
	readVerifiedCustomerDocument,
	writeCustomerDocument,
	writeCustomerDocumentStream,
} from "../src/companies/customer-document-storage";

test("private document storage roundtrips exact bytes with generated keys and rejects oversized reads", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-document-test-"));
	let key: string | undefined;
	try {
		const bytes = Buffer.from([0, 1, 2, 255]);
		const stored = await writeCustomerDocument(root, bytes, 4);
		key = stored.storageKey;
		expect(stored.byteSize).toBe(4);
		expect(stored.sha256).toMatch(/^[0-9a-f]{64}$/);
		expect(await readCustomerDocument(root, key, 4)).toEqual(bytes);
		await expect(readCustomerDocument(root, key, 3)).rejects.toThrow();
		await expect(writeCustomerDocument(root, bytes, 3)).rejects.toThrow();
		expect(await readdir(root)).toEqual([key]);
	} finally {
		if (key) await unlink(customerDocumentStoragePath(root, key));
		await rmdir(root);
	}
});

test("streamed document writes preserve chunks and remove partial uploads after overflow or source failure", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-document-stream-test-"));
	let key: string | undefined;
	try {
		const stored = await writeCustomerDocumentStream(
			root,
			Readable.from([Buffer.from("one"), Buffer.from("two")]),
			6,
		);
		key = stored.storageKey;
		expect(
			await readVerifiedCustomerDocument(
				root,
				key,
				{ byteSize: 6n, sha256: stored.sha256 },
				6,
			),
		).toEqual(Buffer.from("onetwo"));
		await expect(
			writeCustomerDocumentStream(
				root,
				Readable.from([Buffer.from("one"), Buffer.from("two")]),
				5,
			),
		).rejects.toThrow("limit");
		async function* interrupted() {
			yield Buffer.from("partial");
			throw new Error("source disconnected");
		}
		await expect(
			writeCustomerDocumentStream(root, Readable.from(interrupted()), 20),
		).rejects.toThrow("disconnected");
		expect(await readdir(root)).toEqual([key]);
	} finally {
		if (key) await deleteCustomerDocumentStorage(root, key);
		await rmdir(root);
	}
});

test("verified document reads reject equal-sized content replacement and mismatched metadata", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-document-integrity-test-"));
	const stored = await writeCustomerDocument(root, Buffer.from("original"), 16);
	const expected = { byteSize: BigInt(stored.byteSize), sha256: stored.sha256 };
	try {
		expect(
			await readVerifiedCustomerDocument(root, stored.storageKey, expected, 16),
		).toEqual(Buffer.from("original"));
		await expect(
			readVerifiedCustomerDocument(
				root,
				stored.storageKey,
				{ ...expected, byteSize: 7n },
				16,
			),
		).rejects.toThrow();
		await expect(
			readVerifiedCustomerDocument(
				root,
				stored.storageKey,
				{ ...expected, sha256: "bad" },
				16,
			),
		).rejects.toThrow();
		await writeFile(
			customerDocumentStoragePath(root, stored.storageKey),
			Buffer.from("replaced"),
		);
		await expect(
			readVerifiedCustomerDocument(root, stored.storageKey, expected, 16),
		).rejects.toThrow("integrity");
	} finally {
		await deleteCustomerDocumentStorage(root, stored.storageKey);
		await rmdir(root);
	}
});

test("document cleanup verifies absence and permits retry without touching other files", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-document-cleanup-test-"));
	const target = await writeCustomerDocument(root, Buffer.from("remove"), 16);
	const kept = await writeCustomerDocument(root, Buffer.from("keep"), 16);
	try {
		expect(
			await deleteCustomerDocumentStorage(root, target.storageKey),
		).toEqual({ deleted: true });
		expect(
			await deleteCustomerDocumentStorage(root, target.storageKey),
		).toEqual({ deleted: true });
		expect(await readCustomerDocument(root, kept.storageKey, 16)).toEqual(
			Buffer.from("keep"),
		);
		await expect(
			deleteCustomerDocumentStorage(root, "../outside"),
		).rejects.toThrow();
		expect(await readdir(root)).toEqual([kept.storageKey]);
	} finally {
		await deleteCustomerDocumentStorage(root, target.storageKey);
		await deleteCustomerDocumentStorage(root, kept.storageKey);
		await rmdir(root);
	}
});

test("document storage keys reject filenames, paths and non-generated identifiers", () => {
	for (const key of [
		"../secret",
		"folder/file",
		"folder\\file",
		"file.pdf",
		"",
		"afca9a67-85e0-1209-83e0-50f132828924",
	])
		expect(() => customerDocumentStoragePath(tmpdir(), key)).toThrow();
});

test("unfinished streams remain identifiable staging files and cannot be read as completed documents", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-document-staging-test-"));
	let stagedKey: string | undefined;
	async function* chunks() {
		yield Buffer.from("first");
		const entries = await readdir(root);
		expect(entries).toHaveLength(1);
		expect(entries[0]).toEndWith(".partial");
		stagedKey = entries[0]?.replace(/\.partial$/, "");
		if (!stagedKey) throw new Error("Missing staged document");
		await expect(readCustomerDocument(root, stagedKey, 16)).rejects.toThrow();
		yield Buffer.from("second");
	}
	try {
		const stored = await writeCustomerDocumentStream(
			root,
			Readable.from(chunks()),
			16,
		);
		expect(stagedKey).toBe(stored.storageKey);
		expect(await readdir(root)).toEqual([stored.storageKey]);
		expect(
			await readVerifiedCustomerDocument(
				root,
				stored.storageKey,
				{
					byteSize: BigInt(stored.byteSize),
					sha256: stored.sha256,
				},
				16,
			),
		).toEqual(Buffer.from("firstsecond"));
	} finally {
		for (const entry of await readdir(root)) await unlink(join(root, entry));
		await rmdir(root);
	}
});

test("buffer uploads persist the bytes provided at invocation despite later caller mutation", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-document-buffer-test-"));
	let key: string | undefined;
	try {
		const bytes = Buffer.from("original");
		const pending = writeCustomerDocument(root, bytes, 16);
		bytes.fill(0);
		const stored = await pending;
		key = stored.storageKey;
		expect(
			await readVerifiedCustomerDocument(
				root,
				key,
				{ byteSize: 8n, sha256: stored.sha256 },
				16,
			),
		).toEqual(Buffer.from("original"));
	} finally {
		if (key) await deleteCustomerDocumentStorage(root, key);
		await rmdir(root);
	}
});

test("aborting an in-progress document stream removes the partial file", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-document-abort-test-"));
	const controller = new AbortController();
	let started = false;
	let timer: ReturnType<typeof setTimeout> | undefined;
	const source = new Readable({
		read() {
			if (started) return;
			started = true;
			this.push(Buffer.from("partial"));
			timer = setTimeout(
				() => controller.abort(new Error("upload cancelled")),
				10,
			);
		},
	});
	try {
		await expect(
			writeCustomerDocumentStream(root, source, 100, controller.signal),
		).rejects.toThrow("cancelled");
		expect(await readdir(root)).toEqual([]);
	} finally {
		if (timer) clearTimeout(timer);
		source.destroy();
		await rmdir(root);
	}
});

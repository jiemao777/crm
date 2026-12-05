import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import {
	mkdtemp,
	readdir,
	readFile,
	rmdir,
	unlink,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import {
	importFormat,
	mailImportOptions,
} from "../src/mail-import/mail-import.contracts";
import {
	importCandidates,
	namespaceImportId,
	parseImportEml,
	readLimited,
} from "../src/mail-import/mail-import-parser";
import {
	deleteImportStorage,
	importStoragePath,
	importStorageRoot,
	receiveImportUpload,
} from "../src/mail-import/mail-import-storage";
import {
	syntheticEml,
	syntheticMultipart,
	syntheticZip,
} from "./mail-import-fixtures";

let storage = "";
const originalDirectory = process.env.MAIL_IMPORT_STORAGE_DIR;
beforeAll(async () => {
	storage = await mkdtemp(join(tmpdir(), "crm-mail-import-unit-"));
	process.env.MAIL_IMPORT_STORAGE_DIR = storage;
});
afterAll(async () => {
	for (const file of await readdir(storage)) await unlink(join(storage, file));
	await rmdir(storage);
	if (originalDirectory === undefined)
		delete process.env.MAIL_IMPORT_STORAGE_DIR;
	else process.env.MAIL_IMPORT_STORAGE_DIR = originalDirectory;
});

describe("mail import streams and parsing", () => {
	it("keeps default storage at the workspace root when started from a package", () => {
		const configured = process.env.MAIL_IMPORT_STORAGE_DIR;
		delete process.env.MAIL_IMPORT_STORAGE_DIR;
		try {
			expect(importStorageRoot()).toBe(
				resolve(import.meta.dir, "../../..", ".data/mail-imports"),
			);
		} finally {
			process.env.MAIL_IMPORT_STORAGE_DIR = configured;
		}
	});
	it("uses historical defaults and rejects unsupported files and unsafe storage keys", () => {
		expect(mailImportOptions.parse({})).toEqual({
			mailboxAccountId: null,
			folderId: null,
			skipAutomation: true,
			skipRules: true,
			autoCreate: false,
		});
		expect(mailImportOptions.safeParse({ autoCreate: true }).success).toBe(
			false,
		);
		expect(importFormat("archive.PST")).toBe("PST");
		expect(() => importFormat("customers.csv")).toThrow();
		for (const key of [
			"../outside",
			"C:/elsewhere",
			"file.eml",
			"",
			"00000000-0000-0000-0000-000000000000",
		])
			expect(() => importStoragePath(key, storage)).toThrow();
		expect(importStoragePath(randomUUID(), storage).startsWith(storage)).toBe(
			true,
		);
	});
	it("isolates Message-ID and References by actor and preserves the original RFC ID", async () => {
		const raw = syntheticEml(
			"hidden-id@example.test",
			"Historical",
			"buyer@example.test",
			"hidden-root@example.test",
		);
		const first = await parseImportEml(raw, "actor-a", "sales@example.test");
		const second = await parseImportEml(raw, "actor-b", "sales@example.test");
		expect(first.originalRfcMessageId).toBe("<hidden-id@example.test>");
		expect(first.message.rfcMessageId).toBe(
			namespaceImportId("actor-a", "hidden-id@example.test"),
		);
		expect(first.message.rfcMessageId).not.toBe(second.message.rfcMessageId);
		expect(first.message.rootMessageId).toBe(
			namespaceImportId("actor-a", "hidden-root@example.test"),
		);
		expect(first.message.sentAt.toISOString()).toBe("2026-10-07T12:00:00.000Z");
		expect(first.message.direction).toBe("INBOUND");
	});
	it("imports a message without a sender under a placeholder address and keeps ID-less imports deterministic", async () => {
		const broken = await parseImportEml(
			Buffer.from("From: Unknown person\r\nSubject: Broken\r\n\r\nbody"),
			"actor-a",
			"sales@example.test",
		);
		expect(broken.message.from).toEqual({
			email: "unknown@import.invalid",
			name: "Unknown person",
		});
		expect(broken.message.direction).toBe("INBOUND");
		const raw = Buffer.from(
			"From: sales@example.test\r\nSubject: No ID\r\n\r\nbody",
		);
		const one = await parseImportEml(raw, "actor-a", "sales@example.test");
		const two = await parseImportEml(raw, "actor-a", "sales@example.test");
		expect(one.message.rfcMessageId).toBe(two.message.rfcMessageId);
		expect(one.originalRfcMessageId).toBeNull();
		expect(one.message.direction).toBe("OUTBOUND");
	});
	it("bounds streamed reads without accepting a truncated message", async () => {
		expect(
			await readLimited(
				Readable.from([Buffer.from("abc"), Buffer.from("def")]),
				6,
			),
		).toEqual(Buffer.from("abcdef"));
		await expect(
			readLimited(Readable.from([Buffer.alloc(4), Buffer.alloc(4)]), 7),
		).rejects.toThrow("50 MB");
	});
	it("streams a multipart upload to a fixed UUID file and verifies deletion", async () => {
		const data = syntheticEml("upload@example.test");
		const multipart = syntheticMultipart(data, "fixture.eml");
		const chunks = Array.from(
			{ length: Math.ceil(multipart.buffer.length / 13) },
			(_, index) => multipart.buffer.subarray(index * 13, index * 13 + 13),
		);
		const file = await receiveImportUpload(
			Readable.from(chunks),
			multipart.headers,
		);
		expect(file.size).toBe(data.length);
		expect(await readFile(importStoragePath(file.storageKey))).toEqual(data);
		await deleteImportStorage(file.storageKey);
		await deleteImportStorage(file.storageKey);
		expect(await readdir(storage)).not.toContain(file.storageKey);
	});
	it("keeps UTF-8 upload file names", async () => {
		const multipart = syntheticMultipart(
			syntheticEml("utf8@example.test"),
			"客户往来邮件.eml",
		);
		const file = await receiveImportUpload(
			Readable.from([multipart.buffer]),
			multipart.headers,
		);
		expect(file.filename).toBe("客户往来邮件.eml");
		await deleteImportStorage(file.storageKey);
	});
	it("cleans up rejected uploads", async () => {
		const key = randomUUID();
		const multipart = syntheticMultipart(
			Buffer.from("rejected"),
			"fixture.csv",
		);
		await expect(
			receiveImportUpload(
				Readable.from([multipart.buffer]),
				multipart.headers,
				key,
			),
		).rejects.toThrow();
		expect(await readdir(storage)).not.toContain(key);
	});
	it("removes partial storage when a multipart request ends before its closing boundary", async () => {
		const key = randomUUID();
		const multipart = syntheticMultipart(
			syntheticEml("truncated@example.test"),
			"fixture.eml",
		);
		await expect(
			receiveImportUpload(
				Readable.from([
					multipart.buffer.subarray(0, multipart.buffer.length - 30),
				]),
				multipart.headers,
				key,
			),
		).rejects.toThrow();
		expect(await readdir(storage)).not.toContain(key);
	});
	it("reads ZIP entries directly and never writes their path onto disk", async () => {
		const key = randomUUID();
		const path = importStoragePath(key);
		await writeFile(
			path,
			syntheticZip([
				{ path: "../../escaped.eml", data: syntheticEml("zip@example.test") },
				{ path: "attachment.csv", data: Buffer.from("csv content") },
			]),
		);
		const generator = importCandidates(
			path,
			"ZIP",
			"actor-a",
			"sales@example.test",
		);
		const first = await generator.next();
		if (first.done) throw new Error("ZIP fixture yielded no mail.");
		expect((await first.value.load()).originalRfcMessageId).toBe(
			"<zip@example.test>",
		);
		const second = await generator.next();
		if (second.done) throw new Error("ZIP fixture yielded no second entry.");
		await expect(second.value.load()).rejects.toThrow("EML");
		expect(await readdir(storage)).toEqual([key]);
		await generator.return(undefined);
		await deleteImportStorage(key);
	});
	it("rejects oversized ZIP metadata before allocating its directory", async () => {
		const key = randomUUID();
		const data = syntheticZip([
			{ path: "first.eml", data: syntheticEml("metadata@example.test") },
		]);
		data.writeUInt32LE(40 * 1024 ** 2, data.length - 10);
		await writeFile(importStoragePath(key), data);
		const generator = importCandidates(
			importStoragePath(key),
			"ZIP",
			"actor-a",
			"sales@example.test",
		);
		await expect(generator.next()).rejects.toThrow("metadata quota");
		await deleteImportStorage(key);
	});
	it("streams MBOX messages in stable order and removes From escaping", async () => {
		const key = randomUUID();
		const path = importStoragePath(key);
		await writeFile(
			path,
			Buffer.concat([
				Buffer.from("From buyer@example.test Wed Oct 7 12:00:00 2026\n"),
				syntheticEml("mbox-one@example.test"),
				Buffer.from(
					"\n>From escaped body\nFrom buyer@example.test Wed Oct 7 13:00:00 2026\n",
				),
				syntheticEml("mbox-two@example.test"),
			]),
		);
		const results = [];
		for await (const candidate of importCandidates(
			path,
			"MBOX",
			"actor-a",
			"sales@example.test",
		))
			results.push({ key: candidate.key, ...(await candidate.load()) });
		expect(results.map((row) => row.key)).toEqual(["mbox:0", "mbox:1"]);
		expect(results[0]?.message.body).toContain("From escaped body");
		expect(results[1]?.originalRfcMessageId).toBe("<mbox-two@example.test>");
		await deleteImportStorage(key);
	});
	it("reads a local PST fixture using the installed file reader and closes it", async () => {
		const path = resolve(
			import.meta.dir,
			"../node_modules/pst-extractor/example/testdata/enron.pst",
		);
		const generator = importCandidates(
			path,
			"PST",
			"actor-a",
			"sales@example.test",
		);
		const first = await generator.next();
		if (first.done) throw new Error("PST fixture yielded no mail.");
		expect(first.value.key).toMatch(/^pst:/);
		const parsed = await first.value.load();
		expect(parsed.message.from.email).toContain("@");
		expect(parsed.message.rfcMessageId).toContain("@crm.local>");
		await generator.return(undefined);
	}, 30000);
});

import { expect, test } from "bun:test";
import { mkdtemp, readdir, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { receiveCustomerDocumentFolderUpload } from "../src/companies/customer-document-folder-upload";
import {
	deleteCustomerDocumentStorage,
	readVerifiedCustomerDocument,
} from "../src/companies/customer-document-storage";

test("folder multipart preserves relative paths and clears rejected batches", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-folder-multipart-"));
	const headers = { "content-type": "multipart/form-data; boundary=fixture" };
	const body = (paths: string[]) =>
		Readable.from([
			`${paths
				.map(
					(path) =>
						`--fixture\r\nContent-Disposition: form-data; name="file"; filename="${path}"\r\nContent-Type: text/plain\r\n\r\ncontent\r\n`,
				)
				.join("")}--fixture--\r\n`,
		]);
	const limits = { maxFiles: 10, maxFileBytes: 100, maxTotalBytes: 100 };
	try {
		const files = await receiveCustomerDocumentFolderUpload(
			body(["folder/a.txt", "folder/sub/b.txt"]),
			headers,
			root,
			limits,
		);
		expect(files.map((file) => file.relativePath).sort()).toEqual([
			"folder/a.txt",
			"folder/sub/b.txt",
		]);
		for (const file of files) {
			expect(
				await readVerifiedCustomerDocument(
					root,
					file.storageKey,
					{ ...file, byteSize: BigInt(file.byteSize) },
					100,
				),
			).toEqual(Buffer.from("content"));
			await deleteCustomerDocumentStorage(root, file.storageKey);
		}
		for (const paths of [
			["folder/a.txt", "folder/a.txt"],
			["folder/a.txt", "../bad.txt"],
		]) {
			await expect(
				receiveCustomerDocumentFolderUpload(body(paths), headers, root, limits),
			).rejects.toThrow();
			expect(await readdir(root)).toEqual([]);
		}
		await expect(
			receiveCustomerDocumentFolderUpload(
				body(["folder/a.txt", "folder/b.txt"]),
				headers,
				root,
				{ ...limits, maxTotalBytes: 8 },
			),
		).rejects.toThrow();
		expect(await readdir(root)).toEqual([]);
	} finally {
		for (const key of await readdir(root))
			await deleteCustomerDocumentStorage(root, key);
		await rmdir(root);
	}
});

test("folder multipart keeps UTF-8 relative paths", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-folder-utf8-"));
	const headers = { "content-type": "multipart/form-data; boundary=fixture" };
	const files = await receiveCustomerDocumentFolderUpload(
		Readable.from([
			`--fixture\r\nContent-Disposition: form-data; name="file"; filename="请款资料/水单.pdf"\r\nContent-Type: text/plain\r\n\r\ncontent\r\n--fixture--\r\n`,
		]),
		headers,
		root,
		{ maxFiles: 10, maxFileBytes: 100, maxTotalBytes: 100 },
	);
	try {
		expect(files.map((file) => file.relativePath)).toEqual([
			"请款资料/水单.pdf",
		]);
	} finally {
		for (const file of files)
			await deleteCustomerDocumentStorage(root, file.storageKey);
		await rmdir(root);
	}
});

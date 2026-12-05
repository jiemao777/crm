import { expect, test } from "bun:test";
import { mkdtemp, readdir, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import {
	deleteCustomerDocumentStorage,
	readVerifiedCustomerDocument,
} from "../src/companies/customer-document-storage";
import { receiveCustomerDocumentUpload } from "../src/companies/customer-document-upload";

const boundary = "crm-document-fixture";
function multipart(parts: string[]) {
	return Readable.from([
		parts.map((part) => `--${boundary}\r\n${part}\r\n`).join("") +
			`--${boundary}--\r\n`,
	]);
}
const headers = { "content-type": `multipart/form-data; boundary=${boundary}` };
const file = (name: string, bytes = "document") =>
	`Content-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: application/pdf\r\n\r\n${bytes}`;

test("multipart document uploads write one verified file and clean rejected multipart inputs", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-document-multipart-test-"));
	let key: string | undefined;
	try {
		const uploaded = await receiveCustomerDocumentUpload(
			multipart([file("quote.pdf")]),
			headers,
			root,
			100,
		);
		key = uploaded.storageKey;
		expect(uploaded.name).toBe("quote.pdf");
		expect(
			await readVerifiedCustomerDocument(
				root,
				key,
				{ byteSize: 8n, sha256: uploaded.sha256 },
				100,
			),
		).toEqual(Buffer.from("document"));
		for (const parts of [
			[file("../quote.pdf")],
			[file("first.pdf"), file("second.pdf")],
			[file("large.pdf", "a".repeat(101))],
			[
				file("first.pdf"),
				'Content-Disposition: form-data; name="ownerId"\r\n\r\nother',
			],
			[],
		]) {
			await expect(
				receiveCustomerDocumentUpload(multipart(parts), headers, root, 100),
			).rejects.toThrow();
			expect(await readdir(root)).toEqual([key]);
		}
	} finally {
		if (key) await deleteCustomerDocumentStorage(root, key);
		await rmdir(root);
	}
});

test("truncated and disconnected multipart uploads reject and remove partially written files", async () => {
	const root = await mkdtemp(
		join(tmpdir(), "crm-document-multipart-failure-test-"),
	);
	const prefix = `--${boundary}\r\n${file("partial.pdf", "partial")}`;
	try {
		await expect(
			receiveCustomerDocumentUpload(
				Readable.from([prefix]),
				headers,
				root,
				100,
			),
		).rejects.toThrow();
		expect(await readdir(root)).toEqual([]);
		async function* disconnected() {
			yield prefix;
			await new Promise((resolve) => setTimeout(resolve, 10));
			throw new Error("request disconnected");
		}
		await expect(
			receiveCustomerDocumentUpload(
				Readable.from(disconnected()),
				headers,
				root,
				100,
			),
		).rejects.toThrow();
		expect(await readdir(root)).toEqual([]);
	} finally {
		await rmdir(root);
	}
});

test("multipart document uploads keep UTF-8 file names", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-document-utf8-test-"));
	let key: string | undefined;
	try {
		const uploaded = await receiveCustomerDocumentUpload(
			multipart([file("请款水单.pdf")]),
			headers,
			root,
			100,
		);
		key = uploaded.storageKey;
		expect(uploaded.name).toBe("请款水单.pdf");
	} finally {
		if (key) await deleteCustomerDocumentStorage(root, key);
		await rmdir(root);
	}
});

import { expect, test } from "bun:test";
import { mkdtemp, readdir, readFile, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readCustomerDocument } from "../src/companies/customer-document-storage";

test("killing an uploader leaves identifiable partial bytes without publishing a document", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-upload-crash-test-"));
	const moduleUrl = new URL(
		"../src/companies/customer-document-storage.ts",
		import.meta.url,
	).href;
	const code = `
		import { Readable } from "node:stream";
		import { readdir, stat } from "node:fs/promises";
		import { join } from "node:path";
		const root = ${JSON.stringify(root)};
		const { writeCustomerDocumentStream } = await import(${JSON.stringify(moduleUrl)});
		const source = new Readable({ read() {} });
		source.push(Buffer.from("partial"));
		const upload = writeCustomerDocumentStream(root, source, 64);
		const timer = setInterval(async () => {
			const entries = await readdir(root);
			if (entries.length === 1 && (await stat(join(root, entries[0]))).size === 7) {
				clearInterval(timer);
				process.stdout.write("ready\\n");
				setInterval(() => {}, 1000);
			}
		}, 10);
		await upload;
	`;
	const child = Bun.spawn([process.execPath, "-e", code], {
		stdout: "pipe",
		stderr: "pipe",
	});
	try {
		const reader = child.stdout.getReader();
		const result = await Promise.race([
			reader.read(),
			Bun.sleep(3000).then(() => {
				throw new Error("Upload child did not become ready");
			}),
		]);
		reader.releaseLock();
		expect(new TextDecoder().decode(result.value)).toBe("ready\n");
		child.kill("SIGKILL");
		expect(await child.exited).not.toBe(0);
		const entries = await readdir(root);
		expect(entries).toHaveLength(1);
		const partial = entries[0];
		if (!partial) throw new Error("Missing interrupted upload");
		expect(partial).toMatch(/^[0-9a-f-]{36}\.partial$/);
		expect(await readFile(join(root, partial))).toEqual(Buffer.from("partial"));
		await expect(
			readCustomerDocument(root, partial.replace(/\.partial$/, ""), 64),
		).rejects.toThrow();
	} finally {
		if (child.exitCode === null) child.kill("SIGKILL");
		await child.exited;
		for (const entry of await readdir(root)) await unlink(join(root, entry));
		await rmdir(root);
	}
}, 10000);

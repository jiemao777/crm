import { expect, test } from "bun:test";
import { mkdtemp, readdir, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import {
	deleteCustomerDocumentStorage,
	writeCustomerDocument,
} from "../src/companies/customer-document-storage";

test("terminating a download process leaves no linked snapshot content", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-download-crash-test-"));
	const stored = await writeCustomerDocument(
		root,
		Buffer.alloc(100000, 63),
		100000,
	);
	const moduleUrl = new URL(
		"../src/companies/customer-document-download.ts",
		import.meta.url,
	).href;
	const code = `
		import { readdir } from "node:fs/promises";
		import { tmpdir } from "node:os";
		import { join } from "node:path";
		const { withVerifiedCustomerDocumentDownload } = await import(${JSON.stringify(moduleUrl)});
		const before = new Set(await readdir(tmpdir()));
		await withVerifiedCustomerDocumentDownload(${JSON.stringify(root)}, ${JSON.stringify(stored.storageKey)}, { byteSize: BigInt(100000), sha256: ${JSON.stringify(stored.sha256)} }, async () => {
			const directory = (await readdir(tmpdir())).find(name => name.startsWith("crm-document-download-") && !before.has(name));
			if (!directory) throw new Error("Missing download snapshot directory");
			process.stdout.write(JSON.stringify({ directory: join(tmpdir(), directory) }) + "\\n");
			setInterval(() => {}, 1000);
			await new Promise(() => {});
		});
	`;
	const child = Bun.spawn([process.execPath, "-e", code], {
		stdout: "pipe",
		stderr: "pipe",
	});
	let snapshotDirectory: string | undefined;
	try {
		const reader = child.stdout.getReader();
		let output = "";
		while (!output.includes("\n")) {
			const result = await Promise.race([
				reader.read(),
				Bun.sleep(3000).then(() => {
					throw new Error("Download child did not become ready");
				}),
			]);
			if (result.done)
				throw new Error("Download child exited before snapshot verification");
			output += new TextDecoder().decode(result.value);
		}
		reader.releaseLock();
		const parsed: unknown = JSON.parse(output.split("\n")[0]!);
		if (
			!parsed ||
			typeof parsed !== "object" ||
			!("directory" in parsed) ||
			typeof parsed.directory !== "string"
		)
			throw new Error("Invalid child fixture result");
		const candidate = resolve(parsed.directory);
		if (
			dirname(candidate) !== resolve(tmpdir()) ||
			!/^crm-document-download-[a-zA-Z0-9]+$/.test(basename(candidate))
		)
			throw new Error("Snapshot directory escaped fixture scope");
		snapshotDirectory = candidate;
		expect(await readdir(snapshotDirectory)).toEqual([]);
		child.kill("SIGKILL");
		expect(await child.exited).not.toBe(0);
		expect(await readdir(snapshotDirectory)).toEqual([]);
	} finally {
		if (child.exitCode === null) child.kill("SIGKILL");
		await child.exited;
		if (snapshotDirectory) await rmdir(snapshotDirectory);
		await deleteCustomerDocumentStorage(root, stored.storageKey);
		await rmdir(root);
	}
}, 10000);

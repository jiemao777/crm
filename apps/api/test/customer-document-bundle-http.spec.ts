import { expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { access, mkdtemp, readdir, rmdir } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { withVerifiedCustomerDocumentBundle } from "../src/companies/customer-document-bundle";
import {
	deleteCustomerDocumentStorage,
	writeCustomerDocument,
} from "../src/companies/customer-document-storage";
import { disconnectDuringDownload } from "./support/disconnect-during-download";

test("real HTTP bundle client cancellation cleans the prepared archive", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-bundle-http-test-"));
	const bytes = randomBytes(8 * 1024 * 1024);
	const stored = await writeCustomerDocument(root, bytes, bytes.length);
	const before = new Set(await readdir(tmpdir()));
	const directories = new Set<string>();
	let outcome = "pending";
	let finish = () => {};
	const finished = new Promise<void>((resolve) => {
		finish = resolve;
	});
	const server = createServer(async (request, response) => {
		const cancellation = new AbortController();
		const disconnected = () => {
			if (!response.writableFinished)
				cancellation.abort(new Error("Client disconnected"));
		};
		request.once("aborted", disconnected);
		response.once("close", disconnected);
		try {
			await withVerifiedCustomerDocumentBundle(
				root,
				[{ ...stored, name: "large.bin", byteSize: BigInt(stored.byteSize) }],
				async () => {
					for (const name of await readdir(tmpdir()))
						if (name.startsWith("crm-document-bundle-") && !before.has(name))
							directories.add(name);
				},
				async (stream, size) => {
					response.writeHead(200, {
						"content-type": "application/zip",
						"content-length": size,
					});
					await pipeline(stream, response, { signal: cancellation.signal });
				},
				cancellation.signal,
			);
			outcome = "complete";
		} catch {
			outcome = "interrupted";
			response.destroy();
		} finally {
			finish();
		}
	});
	try {
		await new Promise<void>((resolve) => {
			server.listen(0, "127.0.0.1", resolve);
		});
		const address = server.address();
		if (!address || typeof address === "string")
			throw new Error("Bundle fixture listener missing");
		await disconnectDuringDownload(address.port, "/");
		await finished;
		expect(outcome).toBe("interrupted");
		expect(directories.size).toBe(1);
		for (const directory of directories)
			await expect(access(join(tmpdir(), directory))).rejects.toThrow();
		expect(await readdir(root)).toEqual([stored.storageKey]);
	} finally {
		server.closeAllConnections();
		await new Promise<void>((resolve) => server.close(() => resolve()));
		await deleteCustomerDocumentStorage(root, stored.storageKey);
		await rmdir(root);
	}
}, 30000);

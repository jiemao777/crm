import { expect, test } from "bun:test";
import { mkdtemp, readdir, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { customerDocumentStoragePath } from "../src/companies/customer-document-storage";
import { customerExportCsv } from "../src/companies/customer-export.contracts";
import {
	readCustomerExport,
	writeCustomerExport,
} from "../src/companies/customer-export-storage";

test("batched export publishes exactly one header and preserves CSV escaping and integrity", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-export-file-"));
	let key: string | undefined;
	try {
		const rows = ["中文", 'comma,quote"\nline', "=formula"].map((name) => ({
			name,
			country: null,
			industry: null,
			website: null,
			phone: null,
		}));
		async function* batches() {
			yield { csv: customerExportCsv(rows.slice(0, 2)), count: 2 };
			yield { csv: customerExportCsv(rows.slice(2)), count: 1 };
		}
		const stored = await writeCustomerExport(root, batches(), 3);
		key = stored.storageKey;
		const expected = {
			byteSize: BigInt(stored.byteSize),
			sha256: stored.sha256,
		};
		expect(
			(await readCustomerExport(root, key, expected)).toString("utf8"),
		).toBe(customerExportCsv(rows));
		expect(await readdir(root)).toEqual([key]);
		await writeFile(
			customerDocumentStoragePath(root, key),
			Buffer.alloc(stored.byteSize, 32),
		);
		await expect(readCustomerExport(root, key, expected)).rejects.toThrow(
			"integrity",
		);
		await expect(
			readCustomerExport(root, "../outside", expected),
		).rejects.toThrow("storage key");
	} finally {
		if (key) await unlink(customerDocumentStoragePath(root, key));
		await rmdir(root);
	}
});

test("incomplete or inconsistent export batches never leave a published file", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-export-incomplete-"));
	const row = {
		name: "Fixture",
		country: null,
		industry: null,
		website: null,
		phone: null,
	};
	const first = { csv: customerExportCsv([row]), count: 1 };
	const source = async function* (next?: { csv: string; count: number }) {
		yield first;
		if (next) yield next;
	};
	try {
		await expect(writeCustomerExport(root, source(), 2)).rejects.toThrow(
			"snapshot count",
		);
		expect(await readdir(root)).toEqual([]);
		await expect(
			writeCustomerExport(
				root,
				source({ csv: customerExportCsv([row], ["name"]), count: 1 }),
				2,
			),
		).rejects.toThrow("columns changed");
		expect(await readdir(root)).toEqual([]);
		await expect(writeCustomerExport(root, source(first), 1)).rejects.toThrow(
			"batch count",
		);
		expect(await readdir(root)).toEqual([]);
		const aborted = new AbortController();
		async function* canceled() {
			yield first;
			aborted.abort(new Error("Export canceled"));
			yield first;
		}
		await expect(
			writeCustomerExport(root, canceled(), 2, aborted.signal),
		).rejects.toThrow("Export canceled");
		expect(await readdir(root)).toEqual([]);
	} finally {
		for (const file of await readdir(root)) await unlink(join(root, file));
		await rmdir(root);
	}
});

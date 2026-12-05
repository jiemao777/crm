import { expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
	mkdtemp,
	readdir,
	readFile,
	rmdir,
	unlink,
	utimes,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	inspectCustomerDocumentStaging,
	inspectCustomerDocumentStagingPages,
} from "../src/companies/customer-document-staging-inspection";

test("staging inspection reports old partials while preserving active uploads and committed files", async () => {
	const root = await mkdtemp(join(tmpdir(), "crm-staging-inspection-"));
	const now = Date.now();
	const old = `${randomUUID()}.partial`;
	const active = `${randomUUID()}.partial`;
	const committed = randomUUID();
	try {
		for (const name of [old, active, committed, "unrelated.partial"])
			await writeFile(join(root, name), "preserved");
		for (const name of [old, committed, "unrelated.partial"])
			await utimes(
				join(root, name),
				new Date(now - 10000),
				new Date(now - 10000),
			);
		expect(await inspectCustomerDocumentStaging(root, now, 100, 5000)).toEqual({
			scanned: 4,
			staleCount: 1,
			unreferencedCount: 0,
			truncated: false,
		});
		const bounded = await inspectCustomerDocumentStaging(root, now, 2, 5000);
		expect(bounded.scanned).toBe(2);
		expect(bounded.truncated).toBe(true);
		const pages = [];
		for await (const page of inspectCustomerDocumentStagingPages(
			root,
			now,
			1,
			5000,
		))
			pages.push(page);
		expect(pages.map((page) => page.scanned)).toEqual([1, 2, 3, 4]);
		expect(pages.at(-1)).toEqual({
			scanned: 4,
			staleCount: 1,
			unreferencedCount: 0,
			truncated: false,
		});
		const interrupted = inspectCustomerDocumentStagingPages(root, now, 1, 5000);
		expect((await interrupted.next()).done).toBe(false);
		await interrupted.return();
		expect((await interrupted.next()).done).toBe(true);
		for (const name of [old, active, committed, "unrelated.partial"])
			expect(await readFile(join(root, name), "utf8")).toBe("preserved");
		await expect(
			inspectCustomerDocumentStaging(root, now, 0),
		).rejects.toThrow();
	} finally {
		for (const name of await readdir(root)) await unlink(join(root, name));
		await rmdir(root);
	}
	expect(await inspectCustomerDocumentStaging(root)).toEqual({
		scanned: 0,
		staleCount: 0,
		unreferencedCount: 0,
		truncated: false,
	});
});

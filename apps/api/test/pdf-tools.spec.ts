import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Db } from "@crm/db";
import { pdfToolSaveEditsInput } from "@crm/db/pdf-tools-contracts";
import { writeCustomerDocument } from "../src/companies/customer-document-storage";
import * as pdfEngine from "../src/pdf-tools/engine";
import type { PdfEngine } from "../src/pdf-tools/pdf-engine.port";
import {
	PDF_TOOL_MAX_BYTES,
	storePdf,
} from "../src/pdf-tools/pdf-tool-storage";
import { PdfToolsService } from "../src/pdf-tools/pdf-tools.service";

const initialRoot = process.env.PDF_TOOL_STORAGE_DIR;
const input = pdfToolSaveEditsInput.parse({
	fileId: "base",
	baseSha256: "0".repeat(64),
	edits: {
		version: 1,
		elements: [
			{
				kind: "whiteout",
				id: "mark",
				page: 0,
				x: 0,
				y: 0,
				width: 1,
				height: 1,
			},
		],
	},
});
const fake: PdfEngine = {
	...pdfEngine,
	inspectPdf: async () => ({ pageCount: 1, encrypted: false, signed: false }),
	loadCjkFont: async () => null,
	applyPdfEdits: async (bytes) => bytes,
};
let root: string;
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "pdf-tools-unit-"));
	process.env.PDF_TOOL_STORAGE_DIR = root;
});
afterEach(async () => {
	if (initialRoot === undefined) delete process.env.PDF_TOOL_STORAGE_DIR;
	else process.env.PDF_TOOL_STORAGE_DIR = initialRoot;
	await rm(root, { recursive: true, force: true });
});
test("storage is optional for startup and every operation reports the disabled capability", async () => {
	delete process.env.PDF_TOOL_STORAGE_DIR;
	const service = new PdfToolsService({} as Db, fake);
	expect(await service.capabilities()).toMatchObject({
		enabled: false,
		editingEnabled: false,
	});
	for (const call of [
		() => service.list("user", { limit: 5 }),
		() => service.rename("user", "id", "name"),
		() => service.delete("user", "id"),
		() => service.download("user", "id"),
		() => service.getEditSession("user", "id"),
		() => service.saveEdits("user", input),
		() => service.saveBack("user", "id"),
		() =>
			service.sendToToolbox("user", {
				kind: "customerDocument",
				documentId: "doc",
			}),
		() =>
			service.upload("user", {
				name: "a.pdf",
				storageKey: crypto.randomUUID(),
				sha256: input.baseSha256,
				byteSize: 4,
			}),
	]) {
		await expect(call()).rejects.toMatchObject({ code: "PDF_TOOL_DISABLED" });
	}
	await service.cleanup();
});
test("inspection rejects bad headers, encrypted, oversized page counts and coded engine errors and discards the staged bytes", async () => {
	for (const [data, inspection, errorCode] of [
		["bad", { pageCount: 1, encrypted: false }, "NOT_A_PDF"],
		["%PDF-", { pageCount: 1, encrypted: true }, "PDF_ENCRYPTED"],
		["%PDF-", { pageCount: 2001, encrypted: false }, "TOO_MANY_PAGES"],
		["%PDF-", null, "PDF_EDITING_UNAVAILABLE"],
	] as const) {
		const engine = {
			...fake,
			inspectPdf: async () => {
				if (!inspection) throw { code: errorCode, message: "internal" };
				return { ...inspection, signed: false };
			},
		};
		const file = await writeCustomerDocument(
			root,
			Buffer.from(data),
			PDF_TOOL_MAX_BYTES,
		);
		const service = new PdfToolsService({} as Db, engine);
		await expect(
			service.upload("user", { ...file, name: "a.pdf" }),
		).rejects.toMatchObject({ code: errorCode, message: errorCode });
		expect(await readdir(root)).toEqual([]);
	}
});
test("discard the new blob on transaction failure", async () => {
	await expect(
		storePdf(root, Buffer.from("%PDF-"), async () => {
			throw new Error("rollback");
		}),
	).rejects.toThrow("rollback");
	expect(await readdir(root)).toEqual([]);
});

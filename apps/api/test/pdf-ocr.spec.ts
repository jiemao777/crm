import { expect, test } from "bun:test";
import { readFile, mkdtemp, rm, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Db } from "@crm/db";
import { pdfOcrInput } from "@crm/db/pdf-tools-contracts";
import { degrees, PDFDocument, rgb, concatTransformationMatrix } from "pdf-lib";
import { createCanvas } from "@napi-rs/canvas";
import { getDocument, Util } from "pdfjs-dist/legacy/build/pdf.mjs";
import * as engine from "../src/pdf-tools/engine";
import { addOcrLayer } from "../src/pdf-tools/engine/ocr";
import { PdfToolsService } from "../src/pdf-tools/pdf-tools.service";
import { writeCustomerDocument } from "../src/companies/customer-document-storage";

const font = await readFile(
	join(import.meta.dir, "fixtures/pdf-tools/NotoSansSC-test-subset.ttf"),
);
const line = { text: "中文报价单", x: 27, y: 38, width: 80, height: 14 };

test("Chinese OCR is searchable, upright and invisible on each cropped page rotation", async () => {
	const doc = await PDFDocument.create();
	for (const angle of [0, 90, 180, 270]) {
		const page = doc.addPage([250, 200]);
		page.setCropBox(12, 16, 210, 160);
		page.setRotation(degrees(angle));
		page.drawRectangle({
			x: 40,
			y: 30,
			width: 100,
			height: 120,
			color: rgb(0.4, 0.6, 0.2),
		});
		page.pushOperators(concatTransformationMatrix(0.5, 0, 0, 0.5, 3, 2));
	}
	const source = await doc.save();
	const output = await addOcrLayer(
		source,
		doc.getPageIndices().map((page) => ({ page, lines: [line] })),
		font,
	);
	const original = getDocument({ data: source }),
		edited = getDocument({ data: output });
	try {
		const a = await original.promise,
			b = await edited.promise;
		for (let n = 1; n <= 4; n++) {
			const before = await a.getPage(n),
				after = await b.getPage(n);
			const viewport = after.getViewport({ scale: 1 });
			const { items, styles } = await after.getTextContent();
			const item = items.find(
				(item) => "str" in item && item.str === line.text,
			);
			if (!item || !("transform" in item))
				throw new Error("Chinese text missing");
			const m = Util.transform(viewport.transform, item.transform);
			expect(m[4]).toBeCloseTo(line.x);
			expect(m[5] + m[3] * styles[item.fontName]!.ascent).toBeCloseTo(
				line.y,
				1,
			);
			expect(item.width).toBeCloseTo(line.width, 1);
			expect(m[1]).toBeCloseTo(0);
			expect(m[2]).toBeCloseTo(0);
			const pixels = async (p: typeof after) => {
				const canvas = createCanvas(viewport.width, viewport.height);
				await p.render({
					viewport,
					canvas: canvas as unknown as HTMLCanvasElement,
				}).promise;
				return canvas.toBuffer("image/png");
			};
			expect(await pixels(after)).toEqual(await pixels(before));
		}
	} finally {
		await original.destroy();
		await edited.destroy();
	}
});

test("OCR is unavailable without a font or bridge and another user's file cannot be queued", async () => {
	const root = await mkdtemp(join(tmpdir(), "ocr-auth-"));
	const previous = process.env.PDF_TOOL_STORAGE_DIR;
	process.env.PDF_TOOL_STORAGE_DIR = root;
	try {
		const input = pdfOcrInput.parse({
			fileId: "private",
			baseSha256: "a".repeat(64),
		});
		const service = new PdfToolsService({} as Db, {
			...engine,
			loadCjkFont: async () => null,
		});
		expect((await service.capabilities()).ocr).toBe(false);
		await expect(service.startOcr("other", input)).rejects.toMatchObject({
			code: "OCR_UNAVAILABLE",
		});
		const tx = {
			member: { findUnique: async () => ({ role: "admin" }) },
			user: { findUnique: async () => ({ disabledAt: null }) },
			pdfToolFile: {
				findFirst: async ({ where }: { where: { ownerId: string } }) => {
					expect(where.ownerId).toBe("other");
					return null;
				},
			},
		};
		const auth = new PdfToolsService(
			{
				$transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
			} as unknown as Db,
			engine,
		);
		auth.capabilities = async () => ({
			...(await service.capabilities()),
			ocr: true,
		});
		await expect(auth.startOcr("other", input)).rejects.toMatchObject({
			code: "FILE_NOT_FOUND",
		});
	} finally {
		if (previous === undefined) delete process.env.PDF_TOOL_STORAGE_DIR;
		else process.env.PDF_TOOL_STORAGE_DIR = previous;
		await rm(root, { recursive: true });
	}
});

test("the API queues a versioned source, commits a distinct searchable file, and rejects stale callbacks", async () => {
	const root = await mkdtemp(join(tmpdir(), "ocr-complete-"));
	const previous = process.env.PDF_TOOL_STORAGE_DIR;
	const previousSecret = process.env.AGENT_BRIDGE_SECRET;
	process.env.PDF_TOOL_STORAGE_DIR = root;
	delete process.env.AGENT_BRIDGE_SECRET;
	try {
		const pdf = await PDFDocument.create();
		pdf.addPage([200, 150]);
		const bytes = await pdf.save();
		const blob = await writeCustomerDocument(root, bytes, 100000);
		const file = {
			...blob,
			id: "base",
			ownerId: "person",
			name: "扫描件.pdf",
			byteSize: BigInt(blob.byteSize),
			pageCount: 1,
		};
		const source = pdfOcrInput.parse({
			fileId: file.id,
			baseSha256: file.sha256,
		});
		const task = {
			id: "job",
			userId: file.ownerId,
			pdfFileId: file.id,
			ocrRequest: { ...source, end: 0 },
			startedAt: null as Date | null,
			finishedAt: null as Date | null,
			outcome: null as string | null,
		};
		let queued = false;
		const outputs: {
			name: string;
			parentId: string;
			storageKey: string;
			sourceKind: string;
		}[] = [];
		const tx = {
			user: { findUnique: async () => ({ disabledAt: null }) },
			member: { findUnique: async () => ({ role: "member" }) },
			appSetting: { findUnique: async () => ({ aiEnabled: true }) },
			pdfToolFile: {
				findFirst: async () => file,
				updateMany: async () => ({ count: 1 }),
				create: async ({ data }: { data: (typeof outputs)[number] }) => {
					outputs.push(data);
					return { id: "derived" };
				},
			},
			agentTask: {
				findFirst: async ({
					where,
				}: {
					where: { attempts?: number; finishedAt?: null };
				}) =>
					queued &&
					!(where.finishedAt === null && task.finishedAt) &&
					(where.attempts === undefined || where.attempts === 1)
						? task
						: null,
				create: async ({
					data,
				}: {
					data: { ocrRequest: typeof task.ocrRequest };
				}) => {
					expect(data.ocrRequest).toEqual(task.ocrRequest);
					queued = true;
					return { id: task.id };
				},
				update: async ({
					data,
				}: {
					data: { outcome: string; finishedAt: Date };
				}) => Object.assign(task, data),
			},
		};
		const svc = new PdfToolsService(
			{
				...tx,
				$transaction: (run: (t: typeof tx) => unknown) => run(tx),
			} as unknown as Db,
			{ ...engine, loadCjkFont: async () => font },
		);
		const caps = await svc.capabilities();
		expect(caps.ocr).toBe(false);
		await expect(svc.startOcr(file.ownerId, source)).rejects.toMatchObject({
			code: "OCR_UNAVAILABLE",
		});
		svc.capabilities = async () => ({ ...caps, ocr: true });
		await expect(
			svc.startOcr(file.ownerId, { ...source, baseSha256: "0".repeat(64) }),
		).rejects.toMatchObject({ code: "FILE_CHANGED" });
		await expect(
			svc.startOcr(file.ownerId, { ...source, end: 100 }),
		).rejects.toMatchObject({ code: "OCR_PAGE_LIMIT" });
		expect(await svc.startOcr(file.ownerId, source)).toEqual({ id: task.id });
		expect((await svc.ocrStatus(file.ownerId, file.id))?.state).toBe("queued");
		task.startedAt = new Date();
		const result = [{ page: 0, lines: [line] }];
		expect(await svc.finishOcr(task.id, 1, result)).toEqual({ id: "derived" });
		expect((await svc.ocrStatus(file.ownerId, file.id))?.state).toBe(
			"completed",
		);
		await expect(svc.finishOcr(task.id, 1, result)).rejects.toMatchObject({
			code: "FILE_NOT_FOUND",
		});
		expect(outputs).toHaveLength(1);
		expect(outputs[0]).toMatchObject({
			name: "扫描件（文字识别）.pdf",
			parentId: file.id,
			sourceKind: "ocr",
		});
		expect(await readFile(join(root, file.storageKey))).toEqual(
			Buffer.from(bytes),
		);
		const check = getDocument({
			data: Uint8Array.from(await readFile(join(root, outputs[0]!.storageKey))),
		});
		try {
			const page = await (await check.promise).getPage(1);
			expect(
				(await page.getTextContent()).items.some(
					(item) => "str" in item && item.str === line.text,
				),
			).toBe(true);
		} finally {
			await check.destroy();
		}
	} finally {
		if (previous === undefined) delete process.env.PDF_TOOL_STORAGE_DIR;
		else process.env.PDF_TOOL_STORAGE_DIR = previous;
		if (previousSecret === undefined) delete process.env.AGENT_BRIDGE_SECRET;
		else process.env.AGENT_BRIDGE_SECRET = previousSecret;
		await rm(root, { recursive: true });
	}
});

test("a cancelled attempt cannot publish a PDF and its temporary output is discarded", async () => {
	const root = await mkdtemp(join(tmpdir(), "ocr-cancel-"));
	const previous = process.env.PDF_TOOL_STORAGE_DIR;
	process.env.PDF_TOOL_STORAGE_DIR = root;
	try {
		const doc = await PDFDocument.create();
		doc.addPage([200, 150]);
		const source = await doc.save();
		const blob = await writeCustomerDocument(root, source, 1000000);
		const userId = "owner",
			id = "task",
			fileId = "file";
		const request = pdfOcrInput.parse({
			fileId,
			baseSha256: blob.sha256,
			end: 0,
		});
		let cancelled = false;
		const tx = {
			member: { findUnique: async () => ({ role: "member" }) },
			user: { findUnique: async () => ({ disabledAt: null }) },
			agentTask: {
				findFirst: async () => (cancelled ? null : { pdfFileId: fileId }),
				updateMany: async () => {
					cancelled = true;
					return { count: 1 };
				},
			},
			pdfToolFile: {
				findFirst: async () => ({
					id: fileId,
					...blob,
					byteSize: BigInt(blob.byteSize),
				}),
			},
		};
		const service = new PdfToolsService(
			{
				$transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
			} as unknown as Db,
			{
				...engine,
				loadCjkFont: async () => {
					await service.cancelOcr(userId, id);
					return font;
				},
			},
		);
		service.ocrSource = async () => ({
			bytes: Buffer.from(source),
			request,
			userId,
		});
		await expect(
			service.finishOcr(id, 1, [{ page: 0, lines: [line] }]),
		).rejects.toMatchObject({ code: "FILE_NOT_FOUND" });
		expect(await readdir(root)).toEqual([blob.storageKey]);
	} finally {
		if (previous === undefined) delete process.env.PDF_TOOL_STORAGE_DIR;
		else process.env.PDF_TOOL_STORAGE_DIR = previous;
		await rm(root, { recursive: true });
	}
});

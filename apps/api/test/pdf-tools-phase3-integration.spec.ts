import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Db } from "@crm/db";
import { PDF_TOOL_SOURCE_KINDS } from "@crm/db/pdf-tools-contracts";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { createCanvas } from "@napi-rs/canvas";
import JSZip from "jszip";
import { PDFDocument, rgb } from "pdf-lib";
import { writeCustomerDocument } from "../src/companies/customer-document-storage";
import { readPdf } from "../src/pdf-tools/pdf-tool-storage";
import { PdfToolsPhase3Service } from "../src/pdf-tools/pdf-tools-phase3.service";
import { Phase3EngineAdapter } from "../src/pdf-tools/phase3-engine.adapter";
import { PdfConvertJobs } from "../src/pdf-tools/phase3-jobs";

const ENV_KEYS = [
	"PDF_QPDF_PATH",
	"PDF_OFFICE_CONVERTER_PATH",
	"ORDER_DOCUMENT_PDF_CONVERTER_PATH",
	"PDF_DOCX_CONVERTER_PYTHON_PATH",
] as const;
const initialEnv = new Map(
	ENV_KEYS.map((key) => [key, process.env[key]] as const),
);
const initialRoot = process.env.PDF_TOOL_STORAGE_DIR;
let root: string;

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "pdf-phase3-integration-"));
	process.env.PDF_TOOL_STORAGE_DIR = root;
	for (const key of ENV_KEYS) delete process.env[key];
});

afterEach(async () => {
	if (initialRoot === undefined) delete process.env.PDF_TOOL_STORAGE_DIR;
	else process.env.PDF_TOOL_STORAGE_DIR = initialRoot;
	for (const key of ENV_KEYS) {
		const value = initialEnv.get(key);
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
	await rm(root, { recursive: true, force: true });
});

type Row = Record<string, unknown> & {
	id: string;
	ownerId: string;
	organizationId: string;
	sha256: string;
	byteSize: bigint;
	storageKey: string;
	deletedAt: Date | null;
};

function fakeDatabase(rows: Map<string, Row>) {
	let created = 0;
	const tx = {
		member: {
			findUnique: async () => ({ role: "member" }),
		},
		user: {
			findUnique: async () => ({ disabledAt: null }),
		},
		pdfToolFile: {
			findFirst: async ({
				where,
			}: {
				where: {
					id?: string;
					ownerId?: string;
					organizationId?: string;
					deletedAt?: null;
				};
			}) => {
				const row = where.id ? rows.get(where.id) : undefined;
				if (
					!row ||
					(where.ownerId !== undefined && row.ownerId !== where.ownerId) ||
					(where.organizationId !== undefined &&
						row.organizationId !== where.organizationId) ||
					(where.deletedAt === null && row.deletedAt !== null)
				)
					return null;
				return row;
			},
			updateMany: async ({ where }: { where: { id?: string } }) => {
				const row = where.id ? rows.get(where.id) : undefined;
				return { count: row && row.deletedAt === null ? 1 : 0 };
			},
			create: async ({
				data,
				select,
			}: {
				data: Record<string, unknown> & { name: string };
				select?: { id?: boolean; name?: boolean };
			}) => {
				const id = `created-${++created}`;
				const row = {
					...data,
					id,
					ownerId: data.ownerId as string,
					organizationId: data.organizationId as string,
					sha256: data.sha256 as string,
					byteSize: BigInt(data.byteSize as number),
					storageKey: data.storageKey as string,
					deletedAt: null,
				} as Row;
				rows.set(id, row);
				return select?.name ? { id, name: row.name } : { id };
			},
		},
	};
	const db = {
		$transaction: async (run: (transaction: typeof tx) => Promise<unknown>) =>
			run(tx),
	} as unknown as Db;
	return db;
}

async function makePdf(pages = 2) {
	const document = await PDFDocument.create();
	for (let index = 0; index < pages; index++) {
		const page = document.addPage([144, 100]);
		page.drawRectangle({
			x: 0,
			y: 0,
			width: 144,
			height: 100,
			color: index % 2 ? rgb(0.1, 0.3, 0.9) : rgb(0.9, 0.2, 0.1),
		});
	}
	return Uint8Array.from(await document.save());
}

async function makeImagePdf() {
	const canvas = createCanvas(900, 700);
	try {
		const context = canvas.getContext("2d");
		for (let y = 0; y < 700; y += 6)
			for (let x = 0; x < 900; x += 6) {
				context.fillStyle = `rgb(${(x * 7 + y * 13) % 256},${(x * 17 + y * 3) % 256},${(x * 11 + y * 19) % 256})`;
				context.fillRect(x, y, 6, 6);
			}
		const jpeg = Uint8Array.from(await canvas.encode("jpeg", 95));
		const document = await PDFDocument.create();
		const image = await document.embedJpg(jpeg);
		document.addPage([300, 200]).drawImage(image, {
			x: 0,
			y: 0,
			width: 300,
			height: 200,
		});
		return Uint8Array.from(await document.save());
	} finally {
		canvas.width = 1;
		canvas.height = 1;
	}
}

async function sourceRow(bytes: Uint8Array, name = "报告.pdf", pageCount = 2) {
	const stored = await writeCustomerDocument(root, bytes, 1024 * 1024);
	return {
		...stored,
		id: "base",
		ownerId: "owner",
		organizationId: WORKSPACE_ID,
		name,
		contentType: "application/pdf",
		byteSize: BigInt(stored.byteSize),
		pageCount,
		sourceKind: "upload",
		attachmentKind: null,
		sourceDocumentId: null,
		sourceLabel: null,
		sourceSha256: null,
		parentId: null,
		deletedAt: null,
	} satisfies Row;
}

async function waitForJob(
	jobs: PdfConvertJobs,
	ownerId: string,
	jobId: string,
) {
	for (let attempt = 0; attempt < 400; attempt++) {
		const status = await jobs.get(ownerId, jobId);
		if (status.status !== "pending" && status.status !== "running")
			return status;
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
	throw new Error("job did not settle");
}

function serviceFor(rows: Map<string, Row>) {
	const jobs = new PdfConvertJobs({
		storageDir: root,
		concurrency: 1,
		autoCleanup: false,
	});
	return {
		jobs,
		service: new PdfToolsPhase3Service(
			fakeDatabase(rows),
			new Phase3EngineAdapter(),
			jobs,
		),
	};
}

describe("phase 3 engine integration", () => {
	test("capabilities never throw and only expose engines available on this host", async () => {
		const engine = new Phase3EngineAdapter();
		await expect(engine.capabilities()).resolves.toEqual({
			exportImages: true,
			compress: true,
			encrypt: false,
			decrypt: false,
			officeToPdf: false,
			pdfToDocx: false,
		});

		process.env.PDF_QPDF_PATH = join(root, "missing-qpdf");
		process.env.PDF_OFFICE_CONVERTER_PATH = join(root, "missing-soffice");
		process.env.PDF_DOCX_CONVERTER_PYTHON_PATH = join(root, "missing-python");
		await expect(engine.capabilities()).resolves.toEqual({
			exportImages: true,
			compress: true,
			encrypt: false,
			decrypt: false,
			officeToPdf: false,
			pdfToDocx: false,
		});
	});

	test("exports a single PNG page through the real service and artifact queue", async () => {
		const source = await sourceRow(await makePdf(2));
		const rows = new Map<string, Row>([[source.id, source]]);
		const { jobs, service } = serviceFor(rows);

		const { jobId } = await service.startExportImages("owner", {
			fileId: "base",
			baseSha256: source.sha256,
			format: "png",
			dpi: 72,
			quality: 0.85,
			pages: [0],
		});
		const finished = await waitForJob(jobs, "owner", jobId);
		expect(finished).toMatchObject({
			status: "completed",
			kind: "exportImages",
			artifactName: "报告（图片）.png",
			artifactContentType: "image/png",
			stats: { pageCount: 1 },
		});
		const artifact = await service.artifact("owner", jobId);
		expect([...artifact.bytes.subarray(0, 8)]).toEqual([
			0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
		]);
	});

	test("exports multiple pages as a numbered ZIP", async () => {
		const source = await sourceRow(await makePdf(2));
		const rows = new Map<string, Row>([[source.id, source]]);
		const { jobs, service } = serviceFor(rows);

		const { jobId } = await service.startExportImages("owner", {
			fileId: "base",
			baseSha256: source.sha256,
			format: "png",
			dpi: 72,
			quality: 0.85,
			pages: [1, 0],
		});
		const finished = await waitForJob(jobs, "owner", jobId);
		expect(finished).toMatchObject({
			status: "completed",
			artifactName: "报告（图片）.zip",
			artifactContentType: "application/zip",
			stats: { pageCount: 2 },
		});
		const artifact = await service.artifact("owner", jobId);
		const archive = await JSZip.loadAsync(artifact.bytes);
		expect(Object.keys(archive.files)).toEqual([
			"page-001.png",
			"page-002.png",
		]);
	});

	test("compresses a real PDF and persists a new convert file", async () => {
		const source = await sourceRow(await makeImagePdf(), "扫描件.pdf", 1);
		const rows = new Map<string, Row>([[source.id, source]]);
		const { jobs, service } = serviceFor(rows);

		const { jobId } = await service.startCompress("owner", {
			fileId: "base",
			baseSha256: source.sha256,
			level: "high",
		});
		const finished = await waitForJob(jobs, "owner", jobId);
		expect(finished).toMatchObject({
			status: "completed",
			kind: "compress",
			resultFileName: "扫描件（已压缩）.pdf",
			stats: { pageCount: 1 },
		});
		expect(finished.stats?.savedBytes ?? 0).toBeGreaterThan(0);
		const created = rows.get(finished.resultFileId!)!;
		expect(created).toMatchObject({
			parentId: "base",
			sourceKind: "convert",
			contentType: "application/pdf",
			name: "扫描件（已压缩）.pdf",
		});
		const output = await readPdf(root, created, "FILE_NOT_FOUND");
		expect((await PDFDocument.load(output)).getPageCount()).toBe(1);
		expect(PDF_TOOL_SOURCE_KINDS).toContain("convert");
	});

	test("maps 0-based Word page bounds to the 1-based converter bounds", async () => {
		const calls: { startPage?: number; endPage?: number }[] = [];
		const docx = Uint8Array.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);
		const engine = new Phase3EngineAdapter({
			pdfToDocxAvailable: async () => true,
			convertPdfToDocx: async (_bytes, options) => {
				calls.push(options ?? {});
				return docx;
			},
		});
		const bytes = await makePdf(3);
		const result = await engine.pdfToDocx({
			bytes,
			filename: "报告.pdf",
			startPage: 0,
			endPage: 2,
		});
		expect(calls).toEqual([{ startPage: 1, endPage: 3 }]);
		expect(result).toEqual({ bytes: docx, pageCount: 3 });

		await engine.pdfToDocx({
			bytes,
			filename: "报告.pdf",
			startPage: 1,
		});
		expect(calls[1]).toEqual({ startPage: 2, endPage: undefined });

		const converter = serviceFor(new Map<string, Row>()).service;
		await expect(
			converter.startPdfToDocx("owner", {
				fileId: "missing",
				baseSha256: "0".repeat(64),
				startPage: 0,
			}),
		).rejects.toMatchObject({ code: "CONVERT_UNAVAILABLE" });
	});
});

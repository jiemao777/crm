import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Db } from "@crm/db";
import {
	PDF_CONVERT_ARTIFACT_TTL_MS,
	PDF_CONVERT_JOBS_PER_OWNER,
	PDF_PHASE3_ERROR_CODES,
	pdfCompressInput,
	pdfConvertOfficeExtension,
	pdfEncryptInput,
	pdfExportImagesInput,
	pdfToDocxInput,
} from "@crm/db/pdf-tools-phase3-contracts";
import { writeCustomerDocument } from "../src/companies/customer-document-storage";
import { PdfToolsPhase3Service } from "../src/pdf-tools/pdf-tools-phase3.service";
import type { PdfPhase3Engine } from "../src/pdf-tools/phase3-engine.port";
import { PdfConvertJobs } from "../src/pdf-tools/phase3-jobs";

const initialRoot = process.env.PDF_TOOL_STORAGE_DIR;
let root: string;

beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), "pdf-phase3-unit-"));
	process.env.PDF_TOOL_STORAGE_DIR = root;
});

afterEach(async () => {
	if (initialRoot === undefined) delete process.env.PDF_TOOL_STORAGE_DIR;
	else process.env.PDF_TOOL_STORAGE_DIR = initialRoot;
	await rm(root, { recursive: true, force: true });
});

const sha = "0".repeat(64);
const capabilities = {
	exportImages: true,
	compress: true,
	encrypt: true,
	decrypt: true,
	officeToPdf: true,
	pdfToDocx: true,
};

function stubEngine(overrides: Partial<PdfPhase3Engine> = {}): PdfPhase3Engine {
	return {
		capabilities: async () => capabilities,
		exportImages: async () => ({
			artifact: {
				bytes: Buffer.from("zip"),
				name: "图片.zip",
				contentType: "application/zip",
			},
			pageCount: 1,
		}),
		compress: async () => ({
			bytes: Buffer.from("%PDF-1.4 compressed"),
			pageCount: 2,
		}),
		encrypt: async () => ({
			bytes: Buffer.from("%PDF-1.4 encrypted"),
			pageCount: 2,
		}),
		decrypt: async () => ({
			bytes: Buffer.from("%PDF-1.4 decrypted"),
			pageCount: 2,
		}),
		officeToPdf: async () => ({
			bytes: Buffer.from("%PDF-1.4 office"),
			pageCount: 1,
		}),
		pdfToDocx: async () => ({
			bytes: Buffer.from("docx"),
			pageCount: 2,
		}),
		...overrides,
	};
}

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

async function sourceRow(name = "报告.pdf") {
	const stored = await writeCustomerDocument(
		root,
		Buffer.from("%PDF-1.4 source"),
		1024,
	);
	return {
		...stored,
		id: "base",
		ownerId: "owner",
		organizationId: "workspace",
		name,
		contentType: "application/pdf",
		byteSize: BigInt(stored.byteSize),
		pageCount: 2,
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
	for (let attempt = 0; attempt < 200; attempt++) {
		const status = await jobs.get(ownerId, jobId);
		if (
			status.status === "completed" ||
			status.status === "failed" ||
			status.status === "cancelled"
		)
			return status;
		await new Promise((resolve) => setTimeout(resolve, 5));
	}
	throw new Error("job did not settle");
}

describe("phase 3 contracts", () => {
	test("applies defaults and rejects out-of-range export settings", () => {
		const images = pdfExportImagesInput.parse({
			fileId: "file",
			baseSha256: sha,
			format: "png",
		});
		expect(images).toMatchObject({ dpi: 150, quality: 0.85, format: "png" });
		expect(
			pdfExportImagesInput.safeParse({
				fileId: "file",
				baseSha256: sha,
				format: "png",
				dpi: 301,
			}).success,
		).toBe(false);
		expect(pdfCompressInput.parse({ fileId: "file", baseSha256: sha })).toEqual(
			{ fileId: "file", baseSha256: sha, level: "medium" },
		);
		expect(
			pdfEncryptInput.parse({
				fileId: "file",
				baseSha256: sha,
				ownerPassword: "owner",
			}),
		).toMatchObject({
			allowPrint: true,
			allowCopy: true,
			allowModify: true,
		});
		expect(
			pdfEncryptInput.safeParse({
				fileId: "file",
				baseSha256: sha,
				ownerPassword: "",
			}).success,
		).toBe(false);
		expect(
			pdfToDocxInput.parse({
				fileId: "file",
				baseSha256: sha,
				startPage: 1,
				endPage: 3,
			}),
		).toMatchObject({ startPage: 1, endPage: 3 });
	});

	test("uses extension-based Office detection and exposes stable error codes", () => {
		expect(pdfConvertOfficeExtension("报价.DOCX")).toBe("docx");
		expect(pdfConvertOfficeExtension("预算.xlsx")).toBe("xlsx");
		expect(pdfConvertOfficeExtension("slides.ppt")).toBe("ppt");
		expect(pdfConvertOfficeExtension("scan.pdf")).toBeNull();
		expect(pdfConvertOfficeExtension("no-extension")).toBeNull();
		for (const code of [
			"CONVERT_UNAVAILABLE",
			"CONVERT_BUSY",
			"CONVERT_FAILED",
			"CONVERT_TIMEOUT",
			"CONVERT_JOB_NOT_FOUND",
			"OFFICE_UNSUPPORTED_TYPE",
			"PDF_WRONG_PASSWORD",
			"PASSWORD_REQUIRED",
			"PAGE_RANGE_INVALID",
		])
			expect(PDF_PHASE3_ERROR_CODES).toContain(
				code as (typeof PDF_PHASE3_ERROR_CODES)[number],
			);
	});
});

describe("phase 3 job queue", () => {
	test("bounds concurrency at two and per-owner active jobs at five", async () => {
		expect(PDF_CONVERT_JOBS_PER_OWNER).toBe(5);
		const jobs = new PdfConvertJobs({
			storageDir: root,
			concurrency: 2,
			perOwnerLimit: 2,
			autoCleanup: false,
		});
		let active = 0;
		let maximum = 0;
		let release = () => {};
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const worker = async () => {
			active++;
			maximum = Math.max(maximum, active);
			await gate;
			active--;
			return { stats: { pageCount: 1 } };
		};
		await jobs.enqueue(
			{ ownerId: "owner", kind: "compress", sourceName: "a.pdf" },
			worker,
		);
		await jobs.enqueue(
			{ ownerId: "owner", kind: "compress", sourceName: "b.pdf" },
			worker,
		);
		await expect(
			jobs.enqueue(
				{ ownerId: "owner", kind: "compress", sourceName: "c.pdf" },
				worker,
			),
		).rejects.toMatchObject({ code: "CONVERT_BUSY" });
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(maximum).toBe(2);
		release();
	});

	test("isolates owners, cancels pending work and keeps job status JSON-safe", async () => {
		const jobs = new PdfConvertJobs({
			storageDir: root,
			concurrency: 1,
			autoCleanup: false,
		});
		let release = () => {};
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const first = await jobs.enqueue(
			{ ownerId: "owner", kind: "compress", sourceName: "a.pdf" },
			async ({ signal }) => {
				await Promise.race([
					gate,
					new Promise((_, reject) =>
						signal.addEventListener(
							"abort",
							() => reject(new Error("aborted")),
							{ once: true },
						),
					),
				]);
				return { stats: { pageCount: 1 } };
			},
		);
		const second = await jobs.enqueue(
			{ ownerId: "owner", kind: "pdfToDocx", sourceName: "b.pdf" },
			async () => ({ stats: { pageCount: 1 } }),
		);
		await expect(jobs.get("other", first.jobId)).rejects.toMatchObject({
			code: "CONVERT_JOB_NOT_FOUND",
		});
		const cancelled = await jobs.cancel("owner", second.jobId);
		expect(cancelled.status).toBe("cancelled");
		expect(cancelled.finishedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
		release();
		const finished = await waitForJob(jobs, "owner", first.jobId);
		expect(finished.status).toBe("completed");
		expect(finished.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
		const listed = await jobs.listForOwner("owner");
		expect(listed.map((job) => job.jobId)).toEqual(
			expect.arrayContaining([first.jobId, second.jobId]),
		);
		expect((await jobs.listForOwner("other")).length).toBe(0);
	});

	test("stores artifacts for 30 minutes, verifies ownership and expires them", async () => {
		expect(PDF_CONVERT_ARTIFACT_TTL_MS).toBe(30 * 60 * 1000);
		let now = 1_000_000;
		const jobs = new PdfConvertJobs({
			storageDir: root,
			artifactTtlMs: 1_000,
			jobTtlMs: 60_000,
			now: () => now,
			autoCleanup: false,
		});
		const { jobId } = await jobs.enqueue(
			{
				ownerId: "owner",
				kind: "pdfToDocx",
				sourceName: "a.pdf",
			},
			async () => ({
				artifact: {
					bytes: Buffer.from("docx"),
					name: "../报告.docx",
					contentType:
						"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
				},
				stats: { pageCount: 2 },
			}),
		);
		const finished = await waitForJob(jobs, "owner", jobId);
		expect(finished).toMatchObject({
			status: "completed",
			artifactName: "报告.docx",
			artifactBytes: 4,
		});
		await expect(jobs.artifact("other", jobId)).rejects.toMatchObject({
			code: "CONVERT_JOB_NOT_FOUND",
		});
		expect((await jobs.artifact("owner", jobId)).bytes.toString()).toBe("docx");
		expect(await readdir(join(root, "convert-artifacts"))).toHaveLength(1);
		now += 1_001;
		const cleaned = await jobs.cleanup(new Date(now));
		expect(cleaned.removedArtifacts).toBe(1);
		await expect(jobs.artifact("owner", jobId)).rejects.toMatchObject({
			code: "ARTIFACT_EXPIRED",
		});
	});
});

describe("phase 3 service", () => {
	test("queues compression, rejects a changed hash and saves a new PDF row", async () => {
		const source = await sourceRow();
		const rows = new Map<string, Row>([[source.id, source]]);
		const jobs = new PdfConvertJobs({
			storageDir: root,
			concurrency: 1,
			autoCleanup: false,
		});
		const service = new PdfToolsPhase3Service(
			fakeDatabase(rows),
			stubEngine(),
			jobs,
		);
		await expect(
			service.startCompress("owner", {
				fileId: "base",
				baseSha256: "f".repeat(64),
				level: "medium",
			}),
		).rejects.toMatchObject({ code: "FILE_CHANGED" });
		const { jobId } = await service.startCompress("owner", {
			fileId: "base",
			baseSha256: source.sha256,
			level: "high",
		});
		const finished = await waitForJob(jobs, "owner", jobId);
		expect(finished.status).toBe("completed");
		expect(finished.resultFileName).toBe("报告（已压缩）.pdf");
		expect(finished.resultFileId).toBeDefined();
		const created = rows.get(finished.resultFileId!)!;
		expect(created).toMatchObject({
			parentId: "base",
			sourceKind: "convert",
			contentType: "application/pdf",
			pageCount: 2,
			name: "报告（已压缩）.pdf",
		});
	});

	test("rechecks the source hash inside the commit transaction after engine work", async () => {
		const source = await sourceRow();
		const rows = new Map<string, Row>([[source.id, source]]);
		let release = () => {};
		const gate = new Promise<void>((resolve) => {
			release = resolve;
		});
		const jobs = new PdfConvertJobs({
			storageDir: root,
			concurrency: 1,
			autoCleanup: false,
		});
		const service = new PdfToolsPhase3Service(
			fakeDatabase(rows),
			stubEngine({
				compress: async () => {
					await gate;
					return {
						bytes: Buffer.from("%PDF-1.4 compressed"),
						pageCount: 2,
					};
				},
			}),
			jobs,
		);
		const { jobId } = await service.startCompress("owner", {
			fileId: "base",
			baseSha256: source.sha256,
			level: "medium",
		});
		source.sha256 = "a".repeat(64);
		release();
		const finished = await waitForJob(jobs, "owner", jobId);
		expect(finished).toMatchObject({
			status: "failed",
			errorCode: "FILE_CHANGED",
		});
		expect(rows.size).toBe(1);
	});

	test("validates page ranges, unavailable capabilities and Office extensions before enqueue", async () => {
		const source = await sourceRow();
		const rows = new Map<string, Row>([[source.id, source]]);
		const jobs = new PdfConvertJobs({
			storageDir: root,
			autoCleanup: false,
		});
		const service = new PdfToolsPhase3Service(
			fakeDatabase(rows),
			stubEngine(),
			jobs,
		);
		await expect(
			service.startExportImages("owner", {
				fileId: "base",
				baseSha256: source.sha256,
				format: "png",
				dpi: 150,
				quality: 0.85,
				pages: [9],
			}),
		).rejects.toMatchObject({ code: "PAGE_RANGE_INVALID" });
		await expect(
			service.startPdfToDocx("owner", {
				fileId: "base",
				baseSha256: source.sha256,
				startPage: 1,
				endPage: 0,
			}),
		).rejects.toMatchObject({ code: "PAGE_RANGE_INVALID" });
		await expect(
			service.startOfficeToPdf("owner", {
				name: "notes.txt",
				contentType: "text/plain",
				bytes: Buffer.from("text"),
			}),
		).rejects.toMatchObject({ code: "OFFICE_UNSUPPORTED_TYPE" });
		const unavailable = new PdfToolsPhase3Service(
			fakeDatabase(rows),
			stubEngine({
				capabilities: async () => ({
					...capabilities,
					compress: false,
				}),
			}),
			new PdfConvertJobs({ storageDir: root, autoCleanup: false }),
		);
		await expect(
			unavailable.startCompress("owner", {
				fileId: "base",
				baseSha256: source.sha256,
				level: "medium",
			}),
		).rejects.toMatchObject({ code: "CONVERT_UNAVAILABLE" });
	});

	test("exports images to an artifact and serves it with the job owner", async () => {
		const source = await sourceRow();
		const rows = new Map<string, Row>([[source.id, source]]);
		const jobs = new PdfConvertJobs({
			storageDir: root,
			concurrency: 1,
			autoCleanup: false,
		});
		const service = new PdfToolsPhase3Service(
			fakeDatabase(rows),
			stubEngine(),
			jobs,
		);
		const { jobId } = await service.startExportImages("owner", {
			fileId: "base",
			baseSha256: source.sha256,
			format: "jpeg",
			dpi: 144,
			quality: 0.9,
			pages: [1, 0],
		});
		const finished = await waitForJob(jobs, "owner", jobId);
		expect(finished).toMatchObject({
			status: "completed",
			artifactName: "图片.zip",
			stats: { pageCount: 2 },
		});
		const artifact = await service.artifact("owner", jobId);
		expect(artifact.name).toBe("图片.zip");
		expect(artifact.contentType).toBe("application/zip");
		expect(artifact.bytes.toString()).toBe("zip");
		await expect(service.artifact("intruder", jobId)).rejects.toMatchObject({
			code: "CONVERT_JOB_NOT_FOUND",
		});
	});

	test("queues Office conversion and saves a parentless PDF result", async () => {
		const rows = new Map<string, Row>();
		const jobs = new PdfConvertJobs({
			storageDir: root,
			concurrency: 1,
			autoCleanup: false,
		});
		const service = new PdfToolsPhase3Service(
			fakeDatabase(rows),
			stubEngine(),
			jobs,
		);
		const { jobId } = await service.startOfficeToPdf("owner", {
			name: "报价.docx",
			contentType:
				"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
			bytes: Buffer.from("docx"),
		});
		const finished = await waitForJob(jobs, "owner", jobId);
		expect(finished).toMatchObject({
			status: "completed",
			resultFileName: "报价.pdf",
			stats: { pageCount: 1 },
		});
		expect(finished.sourceFileId).toBeUndefined();
		const created = rows.get(finished.resultFileId!)!;
		expect(created.parentId).toBeUndefined();
		expect(created).toMatchObject({
			sourceKind: "convert",
			sourceLabel: "Office 转换",
		});
	});
});

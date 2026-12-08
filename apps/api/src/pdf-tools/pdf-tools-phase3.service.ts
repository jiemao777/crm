import type { Db, Prisma } from "@crm/db";
import {
	PDF_CONVERT_MAX_ARTIFACT_BYTES,
	PDF_CONVERT_UNAVAILABLE_CAPABILITIES,
	PDF_OFFICE_MAX_BYTES,
	type PdfCompressRequest,
	type PdfConvertCapabilities,
	type PdfDecryptRequest,
	type PdfEncryptRequest,
	type PdfExportImagesRequest,
	type PdfToDocxRequest,
	pdfConvertOfficeExtension,
} from "@crm/db/pdf-tools-phase3-contracts";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { Inject, Injectable } from "@nestjs/common";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	PDF_TOOL_MAX_PAGES,
	pdfStorageRoot,
	readPdf,
	requirePdfStorage,
	storePdf,
} from "./pdf-tool-storage";
import {
	PDF_PHASE3_ENGINE,
	type PdfPhase3Artifact,
	type PdfPhase3Engine,
} from "./phase3-engine.port";
import {
	PdfConvertFailure,
	PdfConvertJobs,
	type PdfConvertOutcome,
	pdfPhase3ExternalFailure,
} from "./phase3-jobs";

type Tx = Prisma.TransactionClient;

const sourceSelect = {
	id: true,
	name: true,
	contentType: true,
	byteSize: true,
	pageCount: true,
	sha256: true,
	sourceKind: true,
	attachmentKind: true,
	sourceDocumentId: true,
	sourceLabel: true,
	sourceSha256: true,
	parentId: true,
	storageKey: true,
} satisfies Prisma.PdfToolFileSelect;

type SourceRow = Prisma.PdfToolFileGetPayload<{
	select: typeof sourceSelect;
}>;

function owned(ownerId: string) {
	return { ownerId, organizationId: WORKSPACE_ID, deletedAt: null };
}

function fileStem(name: string) {
	return name.replace(/\.[^.\\/]+$/, "") || "文件";
}

function withPdfSuffix(name: string, suffix: string) {
	return `${fileStem(name)}${suffix}.pdf`;
}

function officePdfName(name: string) {
	return `${fileStem(name)}.pdf`;
}

function artifactOutput(
	artifact: PdfPhase3Artifact | undefined,
	fallbackName: string,
	fallbackType: string,
): PdfPhase3Artifact {
	if (
		!(artifact?.bytes instanceof Uint8Array) ||
		artifact.bytes.byteLength === 0
	)
		throw new PdfConvertFailure("CONVERT_FAILED");
	return {
		bytes: artifact.bytes,
		name: artifact.name ?? fallbackName,
		contentType: artifact.contentType ?? fallbackType,
	};
}

function isPdf(bytes: Uint8Array) {
	return Buffer.from(bytes.subarray(0, 5)).toString("latin1") === "%PDF-";
}

@Injectable()
export class PdfToolsPhase3Service {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(PDF_PHASE3_ENGINE) private readonly engine: PdfPhase3Engine,
		@Inject(PdfConvertJobs) readonly jobs: PdfConvertJobs,
	) {}

	async capabilities(): Promise<PdfConvertCapabilities> {
		if (!pdfStorageRoot()) return { ...PDF_CONVERT_UNAVAILABLE_CAPABILITIES };
		let reported: PdfConvertCapabilities;
		try {
			reported = await this.engine.capabilities();
		} catch {
			return { ...PDF_CONVERT_UNAVAILABLE_CAPABILITIES };
		}
		return {
			exportImages: reported.exportImages === true,
			compress: reported.compress === true,
			encrypt: reported.encrypt === true,
			decrypt: reported.decrypt === true,
			officeToPdf: reported.officeToPdf === true,
			pdfToDocx: reported.pdfToDocx === true,
		};
	}

	private async requireCapability(key: keyof PdfConvertCapabilities) {
		if (!(await this.capabilities())[key])
			throw new PdfConvertFailure("CONVERT_UNAVAILABLE");
	}

	private async transaction<T>(
		userId: string,
		run: (tx: Tx) => Promise<T>,
		timeout?: number,
	) {
		requirePdfStorage();
		for (let attempt = 1; ; attempt++) {
			try {
				return await this.db.$transaction(
					async (tx) => {
						await requireWorkspaceRole(tx, userId).catch(() => {
							throw new PdfConvertFailure("SOURCE_FORBIDDEN");
						});
						return run(tx);
					},
					{ isolationLevel: "Serializable", timeout },
				);
			} catch (error) {
				if (attempt >= 4 || !isTransactionWriteConflict(error)) throw error;
			}
		}
	}

	private async fileFor(tx: Tx, ownerId: string, id: string) {
		const row = await tx.pdfToolFile.findFirst({
			where: { ...owned(ownerId), id },
			select: sourceSelect,
		});
		if (!row) throw new PdfConvertFailure("FILE_NOT_FOUND");
		return row;
	}

	private async checkedSource(
		tx: Tx,
		ownerId: string,
		fileId: string,
		baseSha256: string,
	) {
		const row = await this.fileFor(tx, ownerId, fileId);
		if (row.sha256 !== baseSha256) throw new PdfConvertFailure("FILE_CHANGED");
		return row;
	}

	private async touch(tx: Tx, ownerId: string, id: string) {
		const { count } = await tx.pdfToolFile.updateMany({
			where: { id, ...owned(ownerId) },
			data: { lastUsedAt: new Date() },
		});
		if (!count) throw new PdfConvertFailure("FILE_NOT_FOUND");
	}

	private async readSource(userId: string, fileId: string, baseSha256: string) {
		const root = requirePdfStorage();
		const row = await this.transaction(userId, (tx) =>
			this.checkedSource(tx, userId, fileId, baseSha256),
		);
		const bytes = await readPdf(root, row, "FILE_NOT_FOUND").catch((error) => {
			throw pdfPhase3ExternalFailure(error, "FILE_NOT_FOUND");
		});
		return { row, bytes };
	}

	private assertPdfOutput(bytes: Uint8Array, pageCount: number) {
		if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0)
			throw new PdfConvertFailure("CONVERT_FAILED");
		if (bytes.byteLength > PDF_CONVERT_MAX_ARTIFACT_BYTES)
			throw new PdfConvertFailure("PDF_TOO_LARGE");
		if (!isPdf(bytes)) throw new PdfConvertFailure("NOT_A_PDF");
		if (!Number.isInteger(pageCount) || pageCount < 1)
			throw new PdfConvertFailure("PDF_DAMAGED");
		if (pageCount > PDF_TOOL_MAX_PAGES)
			throw new PdfConvertFailure("TOO_MANY_PAGES");
	}

	private async savePdfResult(
		userId: string,
		source: SourceRow,
		baseSha256: string,
		output: {
			bytes: Uint8Array;
			pageCount: number;
			name: string;
			stats?: PdfConvertOutcome["stats"];
		},
		signal: AbortSignal,
	): Promise<PdfConvertOutcome> {
		this.assertPdfOutput(output.bytes, output.pageCount);
		signal.throwIfAborted();
		const result = await storePdf(requirePdfStorage(), output.bytes, (file) =>
			this.transaction(userId, async (tx) => {
				signal.throwIfAborted();
				const current = await this.checkedSource(
					tx,
					userId,
					source.id,
					baseSha256,
				);
				await this.touch(tx, userId, current.id);
				const created = await tx.pdfToolFile.create({
					data: {
						...owned(userId),
						...file,
						name: output.name,
						contentType: "application/pdf",
						pageCount: output.pageCount,
						sourceKind: "convert",
						parentId: current.id,
						attachmentKind: current.attachmentKind,
						sourceDocumentId: current.sourceDocumentId,
						sourceLabel: current.sourceLabel,
						sourceSha256: current.sourceSha256,
					},
					select: { id: true, name: true },
				});
				return {
					result: {
						fileId: created.id,
						fileName: created.name,
						pageCount: output.pageCount,
					},
					stats: { ...output.stats, pageCount: output.pageCount },
				};
			}),
		);
		return result;
	}

	private async saveOfficePdf(
		userId: string,
		output: { bytes: Uint8Array; pageCount: number; name: string },
		signal: AbortSignal,
	): Promise<PdfConvertOutcome> {
		this.assertPdfOutput(output.bytes, output.pageCount);
		signal.throwIfAborted();
		return storePdf(requirePdfStorage(), output.bytes, (file) =>
			this.transaction(userId, async (tx) => {
				signal.throwIfAborted();
				const created = await tx.pdfToolFile.create({
					data: {
						...owned(userId),
						...file,
						name: output.name,
						contentType: "application/pdf",
						pageCount: output.pageCount,
						sourceKind: "convert",
						sourceLabel: "Office 转换",
					},
					select: { id: true, name: true },
				});
				return {
					result: {
						fileId: created.id,
						fileName: created.name,
						pageCount: output.pageCount,
					},
					stats: { pageCount: output.pageCount },
				};
			}),
		);
	}

	async startExportImages(userId: string, input: PdfExportImagesRequest) {
		await this.requireCapability("exportImages");
		this.jobs.assertCapacity(userId);
		const { row, bytes } = await this.readSource(
			userId,
			input.fileId,
			input.baseSha256,
		);
		if (input.pages?.some((page) => page >= row.pageCount))
			throw new PdfConvertFailure("PAGE_RANGE_INVALID");
		const pages = input.pages
			? [...new Set(input.pages)].sort((a, b) => a - b)
			: undefined;
		return this.jobs.enqueue(
			{
				ownerId: userId,
				kind: "exportImages",
				sourceFileId: row.id,
				sourceName: row.name,
			},
			async ({ signal }): Promise<PdfConvertOutcome> => {
				const result = await this.engine
					.exportImages({
						bytes,
						filename: row.name,
						format: input.format,
						dpi: input.dpi,
						quality: input.quality,
						...(pages ? { pages } : {}),
						signal,
					})
					.catch((error) => {
						throw pdfPhase3ExternalFailure(error, "CONVERT_FAILED");
					});
				signal.throwIfAborted();
				return {
					artifact: artifactOutput(
						result.artifact,
						`${fileStem(row.name)}（图片）.zip`,
						"application/zip",
					),
					stats: { pageCount: pages?.length ?? row.pageCount },
				};
			},
		);
	}

	async startCompress(userId: string, input: PdfCompressRequest) {
		await this.requireCapability("compress");
		this.jobs.assertCapacity(userId);
		const { row, bytes } = await this.readSource(
			userId,
			input.fileId,
			input.baseSha256,
		);
		return this.jobs.enqueue(
			{
				ownerId: userId,
				kind: "compress",
				sourceFileId: row.id,
				sourceName: row.name,
			},
			async ({ signal }) => {
				const result = await this.engine
					.compress({ bytes, level: input.level, signal })
					.catch((error) => {
						throw pdfPhase3ExternalFailure(error, "CONVERT_FAILED");
					});
				signal.throwIfAborted();
				return this.savePdfResult(
					userId,
					row,
					input.baseSha256,
					{
						bytes: result.bytes,
						pageCount: result.pageCount || row.pageCount,
						name: withPdfSuffix(row.name, "（已压缩）"),
						stats: {
							originalBytes: bytes.byteLength,
							compressedBytes: result.bytes.byteLength,
							savedBytes: Math.max(
								0,
								bytes.byteLength - result.bytes.byteLength,
							),
						},
					},
					signal,
				);
			},
		);
	}

	async startEncrypt(userId: string, input: PdfEncryptRequest) {
		await this.requireCapability("encrypt");
		this.jobs.assertCapacity(userId);
		const { row, bytes } = await this.readSource(
			userId,
			input.fileId,
			input.baseSha256,
		);
		return this.jobs.enqueue(
			{
				ownerId: userId,
				kind: "encrypt",
				sourceFileId: row.id,
				sourceName: row.name,
			},
			async ({ signal }) => {
				const result = await this.engine
					.encrypt({
						bytes,
						userPassword: input.userPassword,
						ownerPassword: input.ownerPassword,
						allowPrint: input.allowPrint,
						allowCopy: input.allowCopy,
						allowModify: input.allowModify,
						signal,
					})
					.catch((error) => {
						throw pdfPhase3ExternalFailure(error, "CONVERT_FAILED");
					});
				signal.throwIfAborted();
				return this.savePdfResult(
					userId,
					row,
					input.baseSha256,
					{
						bytes: result.bytes,
						pageCount: result.pageCount || row.pageCount,
						name: withPdfSuffix(row.name, "（已加密）"),
					},
					signal,
				);
			},
		);
	}

	async startDecrypt(userId: string, input: PdfDecryptRequest) {
		await this.requireCapability("decrypt");
		this.jobs.assertCapacity(userId);
		const { row, bytes } = await this.readSource(
			userId,
			input.fileId,
			input.baseSha256,
		);
		return this.jobs.enqueue(
			{
				ownerId: userId,
				kind: "decrypt",
				sourceFileId: row.id,
				sourceName: row.name,
			},
			async ({ signal }) => {
				const result = await this.engine
					.decrypt({ bytes, password: input.password, signal })
					.catch((error) => {
						throw pdfPhase3ExternalFailure(error, "CONVERT_FAILED");
					});
				signal.throwIfAborted();
				return this.savePdfResult(
					userId,
					row,
					input.baseSha256,
					{
						bytes: result.bytes,
						pageCount: result.pageCount || row.pageCount,
						name: withPdfSuffix(row.name, "（已解密）"),
					},
					signal,
				);
			},
		);
	}

	async startPdfToDocx(userId: string, input: PdfToDocxRequest) {
		await this.requireCapability("pdfToDocx");
		this.jobs.assertCapacity(userId);
		const { row, bytes } = await this.readSource(
			userId,
			input.fileId,
			input.baseSha256,
		);
		const startPage = input.startPage ?? 0;
		const endPage = input.endPage ?? row.pageCount - 1;
		if (
			!Number.isInteger(startPage) ||
			!Number.isInteger(endPage) ||
			startPage < 0 ||
			endPage < startPage ||
			endPage >= row.pageCount
		)
			throw new PdfConvertFailure("PAGE_RANGE_INVALID");
		return this.jobs.enqueue(
			{
				ownerId: userId,
				kind: "pdfToDocx",
				sourceFileId: row.id,
				sourceName: row.name,
			},
			async ({ signal }): Promise<PdfConvertOutcome> => {
				const result = await this.engine
					.pdfToDocx({
						bytes,
						filename: row.name,
						startPage,
						endPage,
						signal,
					})
					.catch((error) => {
						throw pdfPhase3ExternalFailure(error, "CONVERT_FAILED");
					});
				signal.throwIfAborted();
				if (
					!(result.bytes instanceof Uint8Array) ||
					result.bytes.byteLength === 0
				)
					throw new PdfConvertFailure("CONVERT_FAILED");
				if (result.bytes.byteLength > PDF_CONVERT_MAX_ARTIFACT_BYTES)
					throw new PdfConvertFailure("PDF_TOO_LARGE");
				return {
					artifact: {
						bytes: result.bytes,
						name: `${fileStem(row.name)}.docx`,
						contentType:
							"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
					},
					stats: { pageCount: endPage - startPage + 1 },
				};
			},
		);
	}

	async startOfficeToPdf(
		userId: string,
		file: { name: string; contentType: string; bytes: Uint8Array },
	) {
		await this.requireCapability("officeToPdf");
		const extension = pdfConvertOfficeExtension(file.name);
		if (!extension) throw new PdfConvertFailure("OFFICE_UNSUPPORTED_TYPE");
		if (
			!(file.bytes instanceof Uint8Array) ||
			file.bytes.byteLength === 0 ||
			file.bytes.byteLength > PDF_OFFICE_MAX_BYTES
		)
			throw new PdfConvertFailure("OFFICE_TOO_LARGE");
		this.jobs.assertCapacity(userId);
		const bytes = Buffer.from(file.bytes);
		return this.jobs.enqueue(
			{
				ownerId: userId,
				kind: "officeToPdf",
				sourceName: file.name,
			},
			async ({ signal }) => {
				const result = await this.engine
					.officeToPdf({ bytes, filename: file.name, signal })
					.catch((error) => {
						throw pdfPhase3ExternalFailure(error, "CONVERT_FAILED");
					});
				signal.throwIfAborted();
				return this.saveOfficePdf(
					userId,
					{
						bytes: result.bytes,
						pageCount: result.pageCount,
						name: officePdfName(file.name),
					},
					signal,
				);
			},
		);
	}

	async jobStatus(userId: string, jobId: string) {
		return this.jobs.get(userId, jobId);
	}

	async listJobs(userId: string) {
		return { items: await this.jobs.listForOwner(userId) };
	}

	async cancelJob(userId: string, jobId: string) {
		return this.jobs.cancel(userId, jobId);
	}

	async artifact(userId: string, jobId: string) {
		return this.jobs.artifact(userId, jobId);
	}
}

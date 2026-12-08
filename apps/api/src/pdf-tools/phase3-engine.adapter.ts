import {
	PDF_PHASE3_ERROR_CODES,
	type PdfConvertCapabilities,
	type PdfPhase3ErrorCode,
} from "@crm/db/pdf-tools-phase3-contracts";
import { inspectPdf } from "./engine/inspect";
import {
	compressPdf,
	convertOfficeToPdf,
	convertPdfToDocx,
	decryptPdf,
	encryptPdf,
	exportImagesAvailable,
	exportPdfToImages,
	officeConverterAvailable,
	Phase3EngineError,
	pdfToDocxAvailable,
	qpdfAvailable,
} from "./engine/phase3";
import {
	type PdfPhase3CompressRequest,
	type PdfPhase3DecryptRequest,
	type PdfPhase3EncryptRequest,
	type PdfPhase3Engine,
	PdfPhase3EngineError,
	type PdfPhase3ExportImagesRequest,
	type PdfPhase3OfficeRequest,
	type PdfPhase3PdfResult,
	type PdfPhase3PdfToDocxRequest,
} from "./phase3-engine.port";

type Phase3EngineDependencies = {
	exportImagesAvailable: typeof exportImagesAvailable;
	exportPdfToImages: typeof exportPdfToImages;
	compressPdf: typeof compressPdf;
	encryptPdf: typeof encryptPdf;
	decryptPdf: typeof decryptPdf;
	convertOfficeToPdf: typeof convertOfficeToPdf;
	convertPdfToDocx: typeof convertPdfToDocx;
	officeConverterAvailable: typeof officeConverterAvailable;
	pdfToDocxAvailable: typeof pdfToDocxAvailable;
	qpdfAvailable: typeof qpdfAvailable;
	inspectPdf: typeof inspectPdf;
};

const defaultDependencies: Phase3EngineDependencies = {
	exportImagesAvailable,
	exportPdfToImages,
	compressPdf,
	encryptPdf,
	decryptPdf,
	convertOfficeToPdf,
	convertPdfToDocx,
	officeConverterAvailable,
	pdfToDocxAvailable,
	qpdfAvailable,
	inspectPdf,
};

type FailureContext = "images" | "compress" | "office" | "docx" | "security";

const engineErrorCodes: Record<string, PdfPhase3ErrorCode> = {
	PDF_WRONG_PASSWORD: "PDF_WRONG_PASSWORD",
	PAGE_OUT_OF_RANGE: "PAGE_RANGE_INVALID",
	TOO_MANY_PAGES: "TOO_MANY_PAGES",
	PDF_ENCRYPTED: "PDF_ENCRYPTED",
	PDF_DAMAGED: "PDF_DAMAGED",
	EXPORT_IMAGES_UNAVAILABLE: "CONVERT_UNAVAILABLE",
	COMPRESSION_UNAVAILABLE: "CONVERT_UNAVAILABLE",
	OFFICE_CONVERTER_UNAVAILABLE: "CONVERT_UNAVAILABLE",
	PDF_TO_DOCX_UNAVAILABLE: "CONVERT_UNAVAILABLE",
	QPDF_UNAVAILABLE: "CONVERT_UNAVAILABLE",
	UNSUPPORTED_OFFICE_FORMAT: "OFFICE_UNSUPPORTED_TYPE",
	OFFICE_FILE_INVALID: "OFFICE_UNSUPPORTED_TYPE",
	QPDF_TIMEOUT: "CONVERT_TIMEOUT",
};

function isPhase3ErrorCode(value: string): value is PdfPhase3ErrorCode {
	return (PDF_PHASE3_ERROR_CODES as readonly string[]).includes(value);
}

function errorCode(
	error: unknown,
	context: FailureContext,
): PdfPhase3ErrorCode {
	if (!(error instanceof Phase3EngineError)) return "CONVERT_FAILED";
	if (error.code === "INVALID_OPTIONS")
		return context === "docx" ? "PAGE_RANGE_INVALID" : "CONVERT_FAILED";
	if (/timeout|timed out|超时/i.test(error.message)) return "CONVERT_TIMEOUT";
	const mapped = engineErrorCodes[error.code];
	return mapped && isPhase3ErrorCode(mapped) ? mapped : "CONVERT_FAILED";
}

export function toEnginePage(page: number | undefined): number | undefined {
	return page !== undefined ? page + 1 : undefined;
}

function imageName(filename: string | undefined, extension: string): string {
	const stem = filename?.replace(/\.[^.\\/]+$/, "") || "文件";
	return `${stem}（图片）.${extension}`;
}

export class Phase3EngineAdapter implements PdfPhase3Engine {
	private readonly engine: Phase3EngineDependencies;

	constructor(dependencies: Partial<Phase3EngineDependencies> = {}) {
		this.engine = { ...defaultDependencies, ...dependencies };
	}

	private async available(check: () => Promise<boolean>): Promise<boolean> {
		try {
			return (await check()) === true;
		} catch {
			return false;
		}
	}

	async capabilities(): Promise<PdfConvertCapabilities> {
		try {
			const [exportImages, qpdf, officeToPdf, pdfToDocx] = await Promise.all([
				this.available(this.engine.exportImagesAvailable),
				this.available(this.engine.qpdfAvailable),
				this.available(this.engine.officeConverterAvailable),
				this.available(this.engine.pdfToDocxAvailable),
			]);
			return {
				exportImages,
				compress: true,
				encrypt: qpdf,
				decrypt: qpdf,
				officeToPdf,
				pdfToDocx,
			};
		} catch {
			return {
				exportImages: false,
				compress: true,
				encrypt: false,
				decrypt: false,
				officeToPdf: false,
				pdfToDocx: false,
			};
		}
	}

	private async run<T>(
		signal: AbortSignal | undefined,
		context: FailureContext,
		action: () => Promise<T>,
	): Promise<T> {
		signal?.throwIfAborted();
		try {
			const result = await action();
			signal?.throwIfAborted();
			return result;
		} catch (error) {
			if (signal?.aborted)
				throw signal.reason instanceof Error
					? signal.reason
					: new PdfPhase3EngineError("CONVERT_CANCELLED");
			throw new PdfPhase3EngineError(
				errorCode(error, context),
				error instanceof Error ? error.message : undefined,
			);
		}
	}

	private async pageCount(
		bytes: Uint8Array,
		fallback: number,
	): Promise<number> {
		try {
			const inspection = await this.engine.inspectPdf(bytes);
			return Number.isInteger(inspection.pageCount) && inspection.pageCount > 0
				? inspection.pageCount
				: fallback;
		} catch {
			return fallback;
		}
	}

	async exportImages(request: PdfPhase3ExportImagesRequest) {
		const result = await this.run(request.signal, "images", () =>
			this.engine.exportPdfToImages(request.bytes, {
				format: request.format,
				dpi: request.dpi,
				quality: request.quality,
				...(request.pages ? { pages: request.pages } : {}),
			}),
		);
		return {
			artifact: {
				bytes: result.bytes,
				name: imageName(request.filename, result.extension),
				contentType: result.contentType,
			},
			pageCount: result.pageCount,
		};
	}

	async compress(
		request: PdfPhase3CompressRequest,
	): Promise<PdfPhase3PdfResult> {
		const result = await this.run(request.signal, "compress", () =>
			this.engine.compressPdf(request.bytes, { level: request.level }),
		);
		return {
			bytes: result.bytes,
			pageCount: await this.pageCount(result.bytes, 0),
		};
	}

	async encrypt(request: PdfPhase3EncryptRequest): Promise<PdfPhase3PdfResult> {
		const result = await this.run(request.signal, "security", () =>
			this.engine.encryptPdf(request.bytes, {
				userPassword: request.userPassword,
				ownerPassword: request.ownerPassword,
				allowPrint: request.allowPrint,
				allowCopy: request.allowCopy,
				allowModify: request.allowModify,
			}),
		);
		return {
			bytes: result,
			pageCount: await this.pageCount(result, 0),
		};
	}

	async decrypt(request: PdfPhase3DecryptRequest): Promise<PdfPhase3PdfResult> {
		const result = await this.run(request.signal, "security", () =>
			this.engine.decryptPdf(request.bytes, { password: request.password }),
		);
		return {
			bytes: result,
			pageCount: await this.pageCount(result, 0),
		};
	}

	async officeToPdf(
		request: PdfPhase3OfficeRequest,
	): Promise<PdfPhase3PdfResult> {
		const result = await this.run(request.signal, "office", () =>
			this.engine.convertOfficeToPdf(request.bytes, request.filename),
		);
		return {
			bytes: result,
			pageCount: await this.pageCount(result, 1),
		};
	}

	async pdfToDocx(
		request: PdfPhase3PdfToDocxRequest,
	): Promise<PdfPhase3PdfResult> {
		const startPage = toEnginePage(request.startPage);
		const endPage = toEnginePage(request.endPage);
		const bytes = await this.run(request.signal, "docx", () =>
			this.engine.convertPdfToDocx(request.bytes, { startPage, endPage }),
		);
		let pageCount: number;
		if (startPage !== undefined && endPage !== undefined) {
			pageCount = endPage - startPage + 1;
		} else {
			const total = await this.pageCount(request.bytes, 1);
			pageCount = (endPage ?? total) - (startPage ?? 1) + 1;
		}
		return { bytes, pageCount: Math.max(1, pageCount) };
	}
}

export const phase3EngineAdapter = new Phase3EngineAdapter();

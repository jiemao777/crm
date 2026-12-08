import {
	PDF_CONVERT_UNAVAILABLE_CAPABILITIES,
	type PdfCompressLevel,
	type PdfConvertCapabilities,
	type PdfPhase3ErrorCode,
} from "@crm/db/pdf-tools-phase3-contracts";

export const PDF_PHASE3_ENGINE = Symbol("PDF_PHASE3_ENGINE");

export type PdfPhase3Artifact = {
	bytes: Uint8Array;
	name?: string;
	contentType?: string;
};

export type PdfPhase3PdfResult = {
	bytes: Uint8Array;
	pageCount: number;
};

type Abortable = { signal?: AbortSignal };

export type PdfPhase3ExportImagesRequest = Abortable & {
	bytes: Uint8Array;
	filename?: string;
	format: "png" | "jpeg";
	dpi: number;
	quality: number;
	pages?: number[];
};

export type PdfPhase3CompressRequest = Abortable & {
	bytes: Uint8Array;
	level: PdfCompressLevel;
};

export type PdfPhase3EncryptRequest = Abortable & {
	bytes: Uint8Array;
	userPassword?: string;
	ownerPassword: string;
	allowPrint: boolean;
	allowCopy: boolean;
	allowModify: boolean;
};

export type PdfPhase3DecryptRequest = Abortable & {
	bytes: Uint8Array;
	password?: string;
};

export type PdfPhase3OfficeRequest = Abortable & {
	bytes: Uint8Array;
	filename: string;
};

export type PdfPhase3PdfToDocxRequest = Abortable & {
	bytes: Uint8Array;
	filename: string;
	startPage?: number;
	endPage?: number;
};

export interface PdfPhase3Engine {
	capabilities(): Promise<PdfConvertCapabilities>;
	exportImages(
		request: PdfPhase3ExportImagesRequest,
	): Promise<{ artifact: PdfPhase3Artifact; pageCount: number }>;
	compress(request: PdfPhase3CompressRequest): Promise<PdfPhase3PdfResult>;
	encrypt(request: PdfPhase3EncryptRequest): Promise<PdfPhase3PdfResult>;
	decrypt(request: PdfPhase3DecryptRequest): Promise<PdfPhase3PdfResult>;
	officeToPdf(request: PdfPhase3OfficeRequest): Promise<PdfPhase3PdfResult>;
	pdfToDocx(request: PdfPhase3PdfToDocxRequest): Promise<PdfPhase3PdfResult>;
}

export class PdfPhase3EngineError extends Error {
	constructor(
		readonly code: PdfPhase3ErrorCode,
		message: string = code,
	) {
		super(message);
		this.name = "PdfPhase3EngineError";
	}
}

const unavailable = async (): Promise<never> => {
	throw new PdfPhase3EngineError("CONVERT_UNAVAILABLE");
};

export const unavailablePdfPhase3Engine: PdfPhase3Engine = {
	capabilities: async () => ({ ...PDF_CONVERT_UNAVAILABLE_CAPABILITIES }),
	exportImages: unavailable,
	compress: unavailable,
	encrypt: unavailable,
	decrypt: unavailable,
	officeToPdf: unavailable,
	pdfToDocx: unavailable,
};

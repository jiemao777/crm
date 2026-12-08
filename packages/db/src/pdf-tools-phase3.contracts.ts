import { z } from "zod";

const fileId = z.string().trim().min(1).max(100);
const jobId = z.string().trim().min(1).max(100);
const sha256 = z.string().regex(/^[0-9a-f]{64}$/);
const password = z.string().max(128);

export const PDF_PHASE3_ERROR_CODES = [
	"CONVERT_UNAVAILABLE",
	"CONVERT_BUSY",
	"CONVERT_FAILED",
	"CONVERT_TIMEOUT",
	"CONVERT_JOB_NOT_FOUND",
	"CONVERT_CANCELLED",
	"OFFICE_UNSUPPORTED_TYPE",
	"OFFICE_TOO_LARGE",
	"PDF_WRONG_PASSWORD",
	"PASSWORD_REQUIRED",
	"PAGE_RANGE_INVALID",
	"ARTIFACT_NOT_FOUND",
	"ARTIFACT_EXPIRED",
	"FILE_NOT_FOUND",
	"FILE_CHANGED",
	"NOT_A_PDF",
	"PDF_ENCRYPTED",
	"PDF_DAMAGED",
	"PDF_TOO_LARGE",
	"TOO_MANY_PAGES",
	"PDF_TOOL_DISABLED",
	"SOURCE_FORBIDDEN",
] as const;
export type PdfPhase3ErrorCode = (typeof PDF_PHASE3_ERROR_CODES)[number];

export const PDF_CONVERT_KINDS = [
	"exportImages",
	"compress",
	"encrypt",
	"decrypt",
	"officeToPdf",
	"pdfToDocx",
] as const;
export type PdfConvertKind = (typeof PDF_CONVERT_KINDS)[number];

export const PDF_OFFICE_MAX_BYTES = 30 * 1024 * 1024;
export const PDF_CONVERT_MAX_ARTIFACT_BYTES = 100 * 1024 * 1024;
export const PDF_CONVERT_ARTIFACT_TTL_MS = 30 * 60 * 1000;
export const PDF_CONVERT_CONCURRENCY = 2;
export const PDF_CONVERT_JOBS_PER_OWNER = 5;

export const PDF_CONVERT_OFFICE_EXTENSIONS = [
	"docx",
	"doc",
	"xlsx",
	"xls",
	"pptx",
	"ppt",
] as const;
export type PdfConvertOfficeExtension =
	(typeof PDF_CONVERT_OFFICE_EXTENSIONS)[number];

export const PDF_CONVERT_OFFICE_MIME_TYPES: Record<
	PdfConvertOfficeExtension,
	readonly string[]
> = {
	docx: [
		"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
	],
	doc: ["application/msword"],
	xlsx: ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
	xls: ["application/vnd.ms-excel"],
	pptx: [
		"application/vnd.openxmlformats-officedocument.presentationml.presentation",
	],
	ppt: ["application/vnd.ms-powerpoint"],
};

export function pdfConvertOfficeExtension(
	name: string,
): PdfConvertOfficeExtension | null {
	const match = /\.([a-z0-9]+)$/i.exec(name.trim());
	const extension = match?.[1]?.toLowerCase();
	if (!extension) return null;
	return (
		PDF_CONVERT_OFFICE_EXTENSIONS.find((value) => value === extension) ?? null
	);
}

export const PDF_EXPORT_IMAGE_DPI_MIN = 72;
export const PDF_EXPORT_IMAGE_DPI_MAX = 300;
export const PDF_EXPORT_IMAGE_DPI_DEFAULT = 150;
export const PDF_EXPORT_IMAGE_QUALITY_MIN = 0.1;
export const PDF_EXPORT_IMAGE_QUALITY_MAX = 1;
export const PDF_EXPORT_IMAGE_QUALITY_DEFAULT = 0.85;

export const pdfExportImagesInput = z.object({
	fileId,
	baseSha256: sha256,
	format: z.enum(["png", "jpeg"]),
	dpi: z
		.number()
		.int()
		.min(PDF_EXPORT_IMAGE_DPI_MIN)
		.max(PDF_EXPORT_IMAGE_DPI_MAX)
		.default(PDF_EXPORT_IMAGE_DPI_DEFAULT),
	quality: z
		.number()
		.min(PDF_EXPORT_IMAGE_QUALITY_MIN)
		.max(PDF_EXPORT_IMAGE_QUALITY_MAX)
		.default(PDF_EXPORT_IMAGE_QUALITY_DEFAULT),
	pages: z
		.array(z.number().int().min(0).max(999_999))
		.min(1)
		.max(2000)
		.optional(),
});
export type PdfExportImagesInput = z.input<typeof pdfExportImagesInput>;
export type PdfExportImagesRequest = z.output<typeof pdfExportImagesInput>;

export const pdfCompressInput = z.object({
	fileId,
	baseSha256: sha256,
	level: z.enum(["low", "medium", "high"]).default("medium"),
});
export type PdfCompressInput = z.input<typeof pdfCompressInput>;
export type PdfCompressRequest = z.output<typeof pdfCompressInput>;
export type PdfCompressLevel = PdfCompressRequest["level"];

export const pdfEncryptInput = z.object({
	fileId,
	baseSha256: sha256,
	userPassword: password.min(1).optional(),
	ownerPassword: password.min(1),
	allowPrint: z.boolean().default(true),
	allowCopy: z.boolean().default(true),
	allowModify: z.boolean().default(true),
});
export type PdfEncryptInput = z.input<typeof pdfEncryptInput>;
export type PdfEncryptRequest = z.output<typeof pdfEncryptInput>;

export const pdfDecryptInput = z.object({
	fileId,
	baseSha256: sha256,
	password: password.optional(),
});
export type PdfDecryptInput = z.input<typeof pdfDecryptInput>;
export type PdfDecryptRequest = z.output<typeof pdfDecryptInput>;

export const pdfToDocxInput = z.object({
	fileId,
	baseSha256: sha256,
	startPage: z.number().int().min(0).max(999_999).optional(),
	endPage: z.number().int().min(0).max(999_999).optional(),
});
export type PdfToDocxInput = z.input<typeof pdfToDocxInput>;
export type PdfToDocxRequest = z.output<typeof pdfToDocxInput>;

export const pdfConvertJobIdInput = z.object({ jobId });
export type PdfConvertJobIdInput = z.input<typeof pdfConvertJobIdInput>;
export type PdfConvertJobIdRequest = z.output<typeof pdfConvertJobIdInput>;

export type PdfConvertCapabilities = {
	exportImages: boolean;
	compress: boolean;
	encrypt: boolean;
	decrypt: boolean;
	officeToPdf: boolean;
	pdfToDocx: boolean;
};

export const PDF_CONVERT_UNAVAILABLE_CAPABILITIES: PdfConvertCapabilities = {
	exportImages: false,
	compress: false,
	encrypt: false,
	decrypt: false,
	officeToPdf: false,
	pdfToDocx: false,
};

export type PdfConvertJobState =
	| "pending"
	| "running"
	| "completed"
	| "failed"
	| "cancelled";

export type PdfConvertJobStats = {
	originalBytes?: number;
	compressedBytes?: number;
	savedBytes?: number;
	pageCount?: number;
};

export type PdfConvertJobStatus = {
	jobId: string;
	kind: PdfConvertKind;
	status: PdfConvertJobState;
	sourceFileId?: string;
	sourceName: string;
	createdAt: string;
	finishedAt?: string;
	errorCode?: PdfPhase3ErrorCode;
	errorMessage?: string;
	resultFileId?: string;
	resultFileName?: string;
	artifactName?: string;
	artifactContentType?: string;
	artifactBytes?: number;
	stats?: PdfConvertJobStats;
};

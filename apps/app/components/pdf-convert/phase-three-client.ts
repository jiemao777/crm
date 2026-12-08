export type PdfConvertCapabilities = {
	exportImages: boolean;
	compress: boolean;
	encrypt: boolean;
	decrypt: boolean;
	officeToPdf: boolean;
	pdfToDocx: boolean;
};

export type PdfConvertJobKind =
	| "exportImages"
	| "compress"
	| "encrypt"
	| "decrypt"
	| "officeToPdf"
	| "pdfToDocx";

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

export type PdfConvertJob = {
	jobId: string;
	kind: PdfConvertJobKind;
	status: PdfConvertJobState;
	sourceFileId?: string | null;
	sourceName: string;
	createdAt: string;
	finishedAt?: string | null;
	errorCode?: string | null;
	errorMessage?: string | null;
	resultFileId?: string | null;
	resultFileName?: string | null;
	artifactName?: string | null;
	artifactContentType?: string | null;
	artifactBytes?: number | null;
	stats?: PdfConvertJobStats;
};

export type PdfConvertJobStatus = PdfConvertJob;

export type PdfConvertImageFormat = "png" | "jpeg";

export type PdfConvertImageDpi = 100 | 150 | 200 | 300;

export type PdfCompressLevel = "low" | "medium" | "high";

export type PdfConvertFileInput = {
	fileId: string;
	baseSha256: string;
};

export type PdfExportImagesInput = PdfConvertFileInput & {
	format: PdfConvertImageFormat;
	dpi: PdfConvertImageDpi;
	quality?: number;
	pages?: number[];
};

export type PdfCompressInput = PdfConvertFileInput & {
	level: PdfCompressLevel;
};

export type PdfEncryptInput = PdfConvertFileInput & {
	userPassword?: string;
	ownerPassword: string;
	allowPrint: boolean;
	allowCopy: boolean;
	allowModify: boolean;
};

export type PdfDecryptInput = PdfConvertFileInput & {
	password?: string;
};

export type PdfToDocxInput = PdfConvertFileInput & {
	startPage?: number;
	endPage?: number;
};

export type PdfConvertStartResult = {
	jobId: string;
};

export type PhaseThreeApi = {
	capabilities(): Promise<PdfConvertCapabilities>;
	startExportImages(
		input: PdfExportImagesInput,
	): Promise<PdfConvertStartResult>;
	startCompress(input: PdfCompressInput): Promise<PdfConvertStartResult>;
	startEncrypt(input: PdfEncryptInput): Promise<PdfConvertStartResult>;
	startDecrypt(input: PdfDecryptInput): Promise<PdfConvertStartResult>;
	startPdfToDocx(input: PdfToDocxInput): Promise<PdfConvertStartResult>;
	jobStatus(jobId: string): Promise<PdfConvertJob>;
	listJobs(): Promise<{ items: PdfConvertJob[] }>;
	cancelJob(jobId: string): Promise<PdfConvertJob>;
	uploadOffice(file: File): Promise<PdfConvertStartResult>;
	artifactDownloadUrl(jobId: string): string;
};

export function pdfConvertArtifactUrl(jobId: string): string {
	return `/api/pdf-tools/convert/artifacts/${encodeURIComponent(jobId)}`;
}

export const PHASE_THREE_POLL_INTERVAL_MS = 1500;

export const OFFICE_MAX_BYTES = 30 * 1024 * 1024;

export const OFFICE_FILE_EXTENSIONS = [
	".docx",
	".doc",
	".xlsx",
	".xls",
	".pptx",
	".ppt",
] as const;

export const PDF_PASSWORD_MAX_LENGTH = 128;

const PAGE_RANGE_FORMAT_ERROR =
	"页码范围格式不正确，请使用如「1-3, 5, 8-10」的格式。";
const PAGE_NUMBER_ERROR = "页码必须是大于 0 的整数。";

function pageRangeProblem(page: number, totalPages: number): string | null {
	if (!Number.isSafeInteger(page) || page < 1) return PAGE_NUMBER_ERROR;
	if (page > totalPages) return `页码超出文件范围（共 ${totalPages} 页）。`;
	return null;
}

export function parsePageRanges(
	input: string,
	totalPages: number,
): { pages: number[] } | { error: string } {
	const total = Math.floor(totalPages);
	if (!Number.isSafeInteger(total) || total < 1)
		return { error: "无法确定文件页数，暂时不能解析页码范围。" };
	const value = input.trim();
	if (!value)
		return { pages: Array.from({ length: total }, (_, index) => index) };
	const pages = new Set<number>();
	for (const raw of value.split(/[,，]/)) {
		const part = raw.trim();
		if (!part) return { error: PAGE_RANGE_FORMAT_ERROR };
		if (/^\d+$/.test(part)) {
			const page = Number(part);
			const problem = pageRangeProblem(page, total);
			if (problem) return { error: problem };
			pages.add(page - 1);
			continue;
		}
		const match = /^(\d+)\s*-\s*(\d+)$/.exec(part);
		if (!match) return { error: PAGE_RANGE_FORMAT_ERROR };
		const start = Number(match[1] ?? "");
		const end = Number(match[2] ?? "");
		const startProblem = pageRangeProblem(start, total);
		if (startProblem) return { error: startProblem };
		const endProblem = pageRangeProblem(end, total);
		if (endProblem) return { error: endProblem };
		if (start > end) return { error: "起始页码不能大于结束页码。" };
		for (let page = start; page <= end; page += 1) pages.add(page - 1);
	}
	return { pages: [...pages].sort((left, right) => left - right) };
}

function formatDecimal(value: number): string {
	const rounded = Math.round(value * 10) / 10;
	return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function formatByteSize(bytes: number): string {
	if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
	if (bytes < 1024) return `${Math.round(bytes)} B`;
	const units = ["B", "KB", "MB", "GB", "TB", "PB"] as const;
	let value = bytes;
	let unit = 0;
	while (value >= 1024 && unit < units.length - 1) {
		value /= 1024;
		unit += 1;
	}
	return `${formatDecimal(value)} ${units[unit] ?? "B"}`;
}

export function formatCompressionSummary(
	original: number,
	compressed: number,
): string {
	if (
		!Number.isFinite(original) ||
		!Number.isFinite(compressed) ||
		original <= 0 ||
		compressed < 0
	)
		return "暂无法计算压缩效果。";
	const originalText = formatByteSize(original);
	const compressedText = formatByteSize(compressed);
	const saved = original - compressed;
	if (saved <= 0)
		return `原始大小 ${originalText}，压缩后 ${compressedText}，体积未减小。`;
	const percent = formatDecimal((saved / original) * 100);
	return `原始大小 ${originalText}，压缩后 ${compressedText}，节省 ${formatByteSize(saved)}（${percent}%）`;
}

export function validateOfficeFile(file: {
	name: string;
	size: number;
}): string | null {
	const name = file.name.trim();
	if (!name) return "请选择要转换的文件。";
	const lower = name.toLowerCase();
	if (!OFFICE_FILE_EXTENSIONS.some((extension) => lower.endsWith(extension)))
		return "仅支持 Word、Excel 和 PowerPoint 文件（.docx/.doc/.xlsx/.xls/.pptx/.ppt）。";
	if (!Number.isFinite(file.size) || file.size <= 0)
		return "文件内容为空，请重新选择。";
	if (file.size > OFFICE_MAX_BYTES) return "文件不能超过 30 MB，请压缩后重试。";
	return null;
}

export type PdfEncryptPasswordInput = {
	openPassword: string;
	permissionsPassword?: string;
	confirmPassword: string;
};

export function validateEncryptPasswords(
	input: PdfEncryptPasswordInput,
): string | null {
	if (!input.openPassword) return "请输入打开密码。";
	if (input.openPassword.length > PDF_PASSWORD_MAX_LENGTH)
		return `打开密码不能超过 ${PDF_PASSWORD_MAX_LENGTH} 个字符。`;
	if (input.confirmPassword !== input.openPassword)
		return "两次输入的打开密码不一致。";
	if (
		input.permissionsPassword &&
		input.permissionsPassword.length > PDF_PASSWORD_MAX_LENGTH
	)
		return `权限密码不能超过 ${PDF_PASSWORD_MAX_LENGTH} 个字符。`;
	return null;
}

export function validateDecryptPassword(password: string): string | null {
	if (password.length > PDF_PASSWORD_MAX_LENGTH)
		return `密码不能超过 ${PDF_PASSWORD_MAX_LENGTH} 个字符。`;
	return null;
}

export function isConvertJobActive(status: PdfConvertJobState): boolean {
	return status === "pending" || status === "running";
}

const PDF_RESULT_KINDS: ReadonlySet<PdfConvertJobKind> = new Set([
	"compress",
	"encrypt",
	"decrypt",
	"officeToPdf",
]);

export function isPdfConvertResult(job: PdfConvertJob): boolean {
	const contentType = job.artifactContentType?.toLowerCase() ?? "";
	if (contentType.includes("pdf")) return true;
	const name = job.artifactName ?? job.resultFileName ?? "";
	if (name.toLowerCase().endsWith(".pdf")) return true;
	return PDF_RESULT_KINDS.has(job.kind);
}

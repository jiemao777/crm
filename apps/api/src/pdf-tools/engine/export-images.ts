import JSZip from "jszip";
import { getRenderer, rendererOptions } from "./redact";

const MAX_PIXELS = 40_000_000;
const MAX_EDGE = 32767;
const DEFAULT_MAX_PAGES = 100;

export type ExportImagesFormat = "png" | "jpeg";

export type ExportPdfToImagesOptions = {
	format: ExportImagesFormat;
	dpi: number;
	quality?: number;
	pages?: number[];
	maxPages?: number;
};

export type ExportPdfToImagesResult = {
	bytes: Uint8Array;
	contentType: "image/png" | "image/jpeg" | "application/zip";
	extension: "png" | "jpg" | "zip";
	pageCount: number;
};

export class Phase3EngineError extends Error {
	constructor(
		readonly code: string,
		message = String(code),
	) {
		super(message);
		this.name = "Phase3EngineError";
	}
}

function invalid(message: string): never {
	throw new Phase3EngineError("INVALID_OPTIONS", message);
}

export async function exportImagesAvailable() {
	return !!(await getRenderer());
}

function selectedPages(total: number, options: ExportPdfToImagesOptions) {
	const maxPages = options.maxPages ?? DEFAULT_MAX_PAGES;
	if (!Number.isInteger(maxPages) || maxPages < 1)
		invalid("maxPages 必须是正整数");
	const requested = options.pages;
	if (requested !== undefined) {
		if (!Array.isArray(requested) || requested.length === 0)
			invalid("pages 必须包含至少一个页码");
		for (const page of requested)
			if (!Number.isInteger(page) || page < 0 || page >= total)
				throw new Phase3EngineError(
					"PAGE_OUT_OF_RANGE",
					`页码 ${String(page)} 超出范围`,
				);
	}
	const pages = requested ?? Array.from({ length: total }, (_, index) => index);
	if (pages.length > maxPages)
		throw new Phase3EngineError("TOO_MANY_PAGES", `最多导出 ${maxPages} 页`);
	return pages;
}

export async function exportPdfToImages(
	bytes: Uint8Array,
	options: ExportPdfToImagesOptions,
): Promise<ExportPdfToImagesResult> {
	if (options.format !== "png" && options.format !== "jpeg")
		invalid("format 必须是 png 或 jpeg");
	if (!Number.isFinite(options.dpi) || options.dpi < 72 || options.dpi > 300)
		invalid("dpi 必须在 72 到 300 之间");
	const quality = options.quality ?? 0.85;
	if (!Number.isFinite(quality) || quality < 0.1 || quality > 1)
		invalid("quality 必须在 0.1 到 1 之间");
	if (!bytes.length) throw new Phase3EngineError("PDF_DAMAGED", "PDF 文件为空");

	const runtime = await getRenderer();
	if (!runtime)
		throw new Phase3EngineError(
			"EXPORT_IMAGES_UNAVAILABLE",
			"图片导出引擎不可用",
		);
	const { pdfjs, createCanvas } = runtime;
	let task: ReturnType<typeof pdfjs.getDocument> | undefined;
	try {
		task = pdfjs.getDocument(rendererOptions(bytes));
		const pdf = await task.promise;
		const pages = selectedPages(pdf.numPages, options);
		const images: { bytes: Uint8Array; extension: "png" | "jpg" }[] = [];
		for (const index of pages) {
			const page = await pdf.getPage(index + 1);
			try {
				const viewport = page.getViewport({ scale: 1 });
				const { width, height } = viewport;
				if (
					!Number.isFinite(width) ||
					!Number.isFinite(height) ||
					width <= 0 ||
					height <= 0
				)
					throw new Phase3EngineError("PDF_DAMAGED", "PDF 页面尺寸无效");
				const scale = Math.min(
					options.dpi / 72,
					Math.sqrt(MAX_PIXELS / (width * height)),
					MAX_EDGE / Math.max(width, height),
				);
				const targetWidth = Math.max(1, Math.floor(width * scale));
				const targetHeight = Math.max(1, Math.floor(height * scale));
				const canvas = createCanvas(targetWidth, targetHeight);
				try {
					const context = canvas.getContext("2d");
					context.fillStyle = "#ffffff";
					context.fillRect(0, 0, targetWidth, targetHeight);
					await page.render({
						canvas: canvas as unknown as HTMLCanvasElement,
						viewport,
						transform: [targetWidth / width, 0, 0, targetHeight / height, 0, 0],
					}).promise;
					images.push(
						options.format === "png"
							? {
									bytes: Uint8Array.from(await canvas.encode("png")),
									extension: "png",
								}
							: {
									bytes: Uint8Array.from(
										await canvas.encode("jpeg", Math.round(quality * 100)),
									),
									extension: "jpg",
								},
					);
				} finally {
					canvas.width = 1;
					canvas.height = 1;
				}
			} finally {
				page.cleanup();
			}
		}
		const [image] = images;
		if (image && images.length === 1) {
			return {
				bytes: image.bytes,
				contentType: image.extension === "png" ? "image/png" : "image/jpeg",
				extension: image.extension,
				pageCount: 1,
			};
		}
		const zip = new JSZip();
		for (const [index, image] of images.entries())
			zip.file(
				`page-${String(index + 1).padStart(3, "0")}.${image.extension}`,
				image.bytes,
			);
		return {
			bytes: Uint8Array.from(await zip.generateAsync({ type: "uint8array" })),
			contentType: "application/zip",
			extension: "zip",
			pageCount: images.length,
		};
	} catch (error) {
		if (error instanceof Phase3EngineError) throw error;
		if (
			error instanceof Error &&
			(error.name === "PasswordException" || /password/i.test(error.message))
		)
			throw new Phase3EngineError("PDF_ENCRYPTED", "PDF 文件已加密");
		throw new Phase3EngineError("PDF_DAMAGED", "无法读取 PDF 文件");
	} finally {
		await task?.destroy().catch(() => undefined);
	}
}

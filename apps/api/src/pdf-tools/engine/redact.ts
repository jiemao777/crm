import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import {
	PDF_REDACT_DPI_DEFAULT,
	type PdfEditElement,
} from "@crm/db/pdf-tools-contracts";
import { PDFDocument, type PDFRef } from "pdf-lib";
import { copySelectedPages } from "./copy-pages";
import { PdfToolError } from "./errors";
import { intersectsPage } from "./geometry";
import { protectRedactedResources } from "./redact-resources";

type Redact = Extract<PdfEditElement, { kind: "redact" }>;

async function loadRenderer() {
	try {
		const { createCanvas } = await import("@napi-rs/canvas");
		const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
		await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
		createCanvas(1, 1).getContext("2d");
		return { pdfjs, createCanvas };
	} catch {
		return null;
	}
}
let renderer: ReturnType<typeof loadRenderer> | undefined;
export function getRenderer() {
	renderer ??= loadRenderer();
	return renderer;
}
export async function redactionAvailable() {
	return !!(await getRenderer());
}

export function rendererOptions(bytes: Uint8Array) {
	const dir = dirname(
		createRequire(import.meta.url).resolve("pdfjs-dist/package.json"),
	);
	return {
		data: Uint8Array.from(bytes),
		isEvalSupported: false,
		stopAtErrors: true,
		standardFontDataUrl: join(dir, "standard_fonts") + "/",
		cMapUrl: join(dir, "cmaps") + "/",
		wasmUrl: join(dir, "wasm") + "/",
		iccUrl: join(dir, "iccs") + "/",
	};
}

export async function redactPages(
	source: PDFDocument,
	bytes: Uint8Array,
	masks: Redact[],
	dpi = PDF_REDACT_DPI_DEFAULT,
) {
	const runtime = await getRenderer();
	if (!runtime) throw new PdfToolError("REDACTION_UNAVAILABLE");
	const { pdfjs, createCanvas } = runtime;
	const task = pdfjs.getDocument(rendererOptions(bytes));
	try {
		const pdf = await task.promise;
		const groups = new Map<number, Redact[]>();
		for (const mask of masks) {
			if (mask.page >= pdf.numPages)
				throw new PdfToolError("ELEMENT_OUT_OF_PAGE");
			const group = groups.get(mask.page) ?? [];
			group.push(mask);
			groups.set(mask.page, group);
		}
		const result = await PDFDocument.create();
		const kept = source.getPageIndices().filter((i) => !groups.has(i));
		const verify = protectRedactedResources(source, new Set(groups.keys()));
		const replacements = new Map<number, PDFRef>();
		for (const i of source.getPageIndices()) {
			const group = groups.get(i);
			if (!group) continue;
			const page = await pdf.getPage(i + 1);
			const { width, height } = page.getViewport({ scale: 1 });
			if (!Number.isFinite(width * height) || width <= 0 || height <= 0)
				throw new PdfToolError("PDF_DAMAGED");
			const scale = Math.min(
				dpi / 72,
				Math.sqrt(40_000_000 / (width * height)),
				32767 / Math.max(width, height),
			);
			const w = Math.max(1, Math.floor(width * scale));
			const h = Math.max(1, Math.floor(height * scale));
			const canvas = createCanvas(w, h);
			try {
				const viewport = page.getViewport({ scale: 1 });
				await page.render({
					canvas: canvas as unknown as HTMLCanvasElement,
					viewport,
					transform: [w / width, 0, 0, h / height, 0, 0],
					annotationMode: pdfjs.AnnotationMode.DISABLE,
				}).promise;
				const context = canvas.getContext("2d");
				for (const mask of group) {
					if (!intersectsPage(mask, width, height))
						throw new PdfToolError("ELEMENT_OUT_OF_PAGE");
					const x = Math.floor((mask.x * w) / width);
					const y = Math.floor((mask.y * h) / height);
					context.fillStyle = mask.color;
					context.fillRect(
						x,
						y,
						Math.ceil(((mask.x + mask.width) * w) / width) - x,
						Math.ceil(((mask.y + mask.height) * h) / height) - y,
					);
				}
				const image = await result.embedJpg(
					Uint8Array.from(await canvas.encode("jpeg", 85)),
				);
				const replacement = result.addPage([width, height]);
				replacement.drawImage(image, { x: 0, y: 0, width, height });
				replacements.set(i, replacement.ref);
			} finally {
				canvas.width = 1;
				canvas.height = 1;
				page.cleanup();
			}
		}
		const copies = await copySelectedPages(result, source, kept, replacements);
		for (const [n, index] of kept.entries())
			result.insertPage(index, copies[n]!);
		verify(result);
		return result;
	} catch (error) {
		if (error instanceof PdfToolError) throw error;
		throw new PdfToolError("PDF_DAMAGED");
	} finally {
		await task.destroy();
	}
}

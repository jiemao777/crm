import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

const resolveModule = createRequire(import.meta.url);

async function load() {
	const { createCanvas, loadImage }: typeof import("@napi-rs/canvas") =
		resolveModule(resolveModule.resolve("@napi-rs/canvas"));
	const pdfPath = resolveModule.resolve("pdfjs-dist/legacy/build/pdf.mjs");
	const pdfjs: typeof import("pdfjs-dist/legacy/build/pdf.mjs") = await import(
		pathToFileURL(pdfPath).href
	);
	await import(
		pathToFileURL(
			resolveModule.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs"),
		).href
	);
	createCanvas(1, 1);
	return {
		createCanvas,
		loadImage,
		pdfjs,
		dir: join(dirname(pdfPath), "..", ".."),
	};
}
let runtime: Promise<Awaited<ReturnType<typeof load>> | null> | undefined;
export function ocrRenderer() {
	return (runtime ??= load().catch(() => null));
}
export async function openOcrPages(bytes: Uint8Array) {
	const renderer = await ocrRenderer();
	if (!renderer) throw new Error("OCR_UNAVAILABLE");
	const { pdfjs, createCanvas, dir } = renderer;
	const task = pdfjs.getDocument({
		data: bytes,
		stopAtErrors: true,
		standardFontDataUrl: join(dir, "standard_fonts") + "/",
		cMapUrl: join(dir, "cmaps") + "/",
		wasmUrl: join(dir, "wasm") + "/",
		iccUrl: join(dir, "iccs") + "/",
	});
	try {
		const doc = await task.promise;
		return {
			close: () => task.destroy(),
			async render(index: number, force: boolean, signal: AbortSignal) {
				const page = await doc.getPage(index + 1);
				try {
					if (
						!force &&
						(await page.getTextContent()).items.some(
							(item) => "str" in item && item.str.trim(),
						)
					)
						return null;
					signal.throwIfAborted();
					const viewport = page.getViewport({ scale: 1 });
					const { width, height } = viewport;
					if (!(width > 0 && height > 0 && Number.isFinite(width * height)))
						throw new Error("PDF_DAMAGED");
					const scale = Math.min(2.5, 3200 / Math.max(width, height));
					const w = Math.max(1, Math.ceil(width * scale)),
						h = Math.max(1, Math.ceil(height * scale));
					const canvas = createCanvas(w, h);
					const render = page.render({
						viewport,
						canvas: canvas as unknown as HTMLCanvasElement,
						transform: [w / width, 0, 0, h / height, 0, 0],
						annotationMode: pdfjs.AnnotationMode.DISABLE,
					});
					const cancel = () => render.cancel();
					signal.addEventListener("abort", cancel, { once: true });
					try {
						await render.promise;
						return {
							width,
							height,
							image: Uint8Array.from(await canvas.encode("jpeg", 90)),
						};
					} finally {
						signal.removeEventListener("abort", cancel);
						canvas.width = canvas.height = 1;
					}
				} finally {
					page.cleanup();
				}
			},
		};
	} catch (error) {
		await task.destroy();
		throw error;
	}
}

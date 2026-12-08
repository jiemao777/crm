import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { PDFDocument } from "pdf-lib";
import {
	getRenderer,
	rendererOptions,
} from "../../../src/pdf-tools/engine/redact";

export const matchFonts = join(import.meta.dir, "match-fonts");
export const matchFontPaths = {
	PDF_EDITOR_CJK_FONT_PATH: join(matchFonts, "NotoSansSC[wght].ttf"),
	PDF_EDITOR_CJK_SERIF_FONT_PATH: join(matchFonts, "NotoSerifSC[wght].ttf"),
	PDF_EDITOR_LATIN_SERIF_FONT_PATH: join(matchFonts, "Tinos-Regular.ttf"),
	PDF_EDITOR_LATIN_SERIF_BOLD_FONT_PATH: join(matchFonts, "Tinos-Bold.ttf"),
	PDF_EDITOR_LATIN_SANS_FONT_PATH: join(matchFonts, "Arimo[wght].ttf"),
};
export async function sample() {
	const rows = PNG.sync.read(await readFile(join(matchFonts, "lines.png")));
	const img = new PNG({ width: 900, height: 1050 });
	img.data.fill(255);
	PNG.bitblt(rows, img, 0, 68, 480, 68, 80, 142);
	const doc = await PDFDocument.create(),
		page = doc.addPage([450, 525]);
	const raster = await doc.embedPng(PNG.sync.write(img));
	page.drawImage(raster, { x: 0, y: 0, width: 450, height: 525 });
	return doc.save();
}
export async function render(bytes: Uint8Array) {
	const renderer = (await getRenderer())!;
	const task = renderer.pdfjs.getDocument(rendererOptions(bytes));
	try {
		const page = await (await task.promise).getPage(1),
			viewport = page.getViewport({ scale: 2 });
		const canvas = renderer.createCanvas(viewport.width, viewport.height);
		await page.render({
			viewport,
			canvas: canvas as unknown as HTMLCanvasElement,
		}).promise;
		return canvas.toBuffer("image/png");
	} finally {
		await task.destroy();
	}
}

import { readFile } from "node:fs/promises";
import fontkit from "@pdf-lib/fontkit";
import type { PDFDocument } from "pdf-lib";
import subsetFont from "subset-font";
import { PdfToolError } from "./errors";

let cached: { path: string; bytes: Promise<Buffer | null> } | undefined;

export async function loadCjkFont(): Promise<Uint8Array | null> {
	const path = process.env.PDF_EDITOR_CJK_FONT_PATH;
	if (!path) return null;
	if (cached?.path !== path) {
		const bytes = readFile(path).catch(() => {
			if (cached?.bytes === bytes) cached = undefined;
			return null;
		});
		cached = { path, bytes };
	}
	return cached.bytes;
}

export async function embedTextFont(
	doc: PDFDocument,
	bytes: Uint8Array,
	text: string,
) {
	try {
		const subset = await subsetFont(
			Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength),
			text,
			{
				targetFormat: "truetype",
				variationAxes: { wght: 400 },
			},
		);
		doc.registerFontkit(fontkit);
		const font = await doc.embedFont(subset, {
			subset: false,
			customName: "NotoSansSC-Regular",
			features: {
				liga: false,
				clig: false,
				calt: false,
				dlig: false,
				ccmp: false,
				rlig: false,
				locl: false,
			},
		});
		const face = fontkit.create(subset);
		return { font, ascent: face.ascent / face.unitsPerEm };
	} catch {
		throw new PdfToolError("PDF_EDITING_UNAVAILABLE");
	}
}

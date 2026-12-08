import { readFile } from "node:fs/promises";
import fontkit from "@pdf-lib/fontkit";
import type { PDFDocument } from "pdf-lib";
import subsetFont from "subset-font";
import { PdfToolError } from "./errors";

const files = new Map<
	string,
	{ path: string; bytes: Promise<Buffer | null> }
>();
function readFace(key: string, path?: string) {
	if (!path) return null;
	const cached = files.get(key);
	if (cached?.path === path) return cached.bytes;
	const bytes = readFile(path).catch(() => {
		if (files.get(key)?.bytes === bytes) files.delete(key);
		return null;
	});
	files.set(key, { path, bytes });
	return bytes;
}

export async function loadCjkFont(): Promise<Uint8Array | null> {
	return readFace("base", process.env.PDF_EDITOR_CJK_FONT_PATH);
}

export async function editorFace(key: string, base: Uint8Array, bold: boolean) {
	const weight = bold ? 700 : 400;
	const faces = {
		"cjk-serif": [process.env.PDF_EDITOR_CJK_SERIF_FONT_PATH, "NotoSerifSC"],
		"latin-sans": [process.env.PDF_EDITOR_LATIN_SANS_FONT_PATH, "Arimo"],
		"latin-serif": [
			bold
				? process.env.PDF_EDITOR_LATIN_SERIF_BOLD_FONT_PATH
				: process.env.PDF_EDITOR_LATIN_SERIF_FONT_PATH,
			"Tinos",
		],
	} as const;
	const config = Object.hasOwn(faces, key)
		? faces[key as keyof typeof faces]
		: undefined;
	const optional =
		config &&
		(await readFace(key === "latin-serif" ? key + weight : key, config[0]));
	return {
		bytes: optional || base,
		name:
			(optional ? config![1] : "NotoSansSC") + (bold ? "-Bold" : "-Regular"),
		weight,
	};
}

function hasWeightAxis(data: Buffer) {
	for (let i = 0; i < data.readUInt16BE(4); i++) {
		const entry = 12 + i * 16;
		if (data.toString("ascii", entry, entry + 4) !== "fvar") continue;
		const table = data.readUInt32BE(entry + 8),
			axes = table + data.readUInt16BE(table + 4);
		for (let n = 0; n < data.readUInt16BE(table + 8); n++) {
			const tag = axes + n * data.readUInt16BE(table + 10);
			if (data.toString("ascii", tag, tag + 4) === "wght") return true;
		}
	}
	return false;
}

export async function embedTextFont(
	doc: PDFDocument,
	bytes: Uint8Array,
	text: string,
	customName = "NotoSansSC-Regular",
	weight = 400,
) {
	try {
		const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		const variable = hasWeightAxis(data);
		const subset = await subsetFont(data, text, {
			targetFormat: "truetype",
			...(variable ? { variationAxes: { wght: weight } } : {}),
		});
		doc.registerFontkit(fontkit);
		const font = await doc.embedFont(subset, {
			subset: false,
			customName,
			features: {
				liga: false,
				clig: false,
				calt: false,
				dlig: false,
				ccmp: false,
				rlig: false,
				locl: false,
				kern: false,
			},
		});
		const face = fontkit.create(subset);
		return { font, ascent: face.ascent / face.unitsPerEm };
	} catch {
		throw new PdfToolError("PDF_EDITING_UNAVAILABLE");
	}
}

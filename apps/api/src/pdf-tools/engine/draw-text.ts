import { pdfFontRuns, type PdfEditElement } from "@crm/db/pdf-tools-contracts";
import {
	beginText,
	endText,
	setCharacterSpacing,
	PDFName,
	PDFDict,
	PDFBool,
	type PDFDocument,
	type PDFPage,
	rgb,
	concatTransformationMatrix,
	pushGraphicsState,
	popGraphicsState,
} from "pdf-lib";
import { originalFace } from "./source-font";
import { embedTextFont, editorFace } from "./font";
type TextFont = Awaited<ReturnType<typeof embedTextFont>>;
type TextElement = Extract<PdfEditElement, { kind: "text" }>;

export function color(hex: string) {
	const value = Number.parseInt(hex.slice(1), 16);
	return rgb(
		(value >> 16) / 255,
		((value >> 8) & 255) / 255,
		(value & 255) / 255,
	);
}

function printableText(text: string) {
	return text
		.replace(/\r\n/g, "\n")
		.replace(/[\r\f]/g, " ")
		.replace(/[\t\u0085\u2028\u2029]/g, "    ")
		.replace(/[\b\v]/g, "");
}

export async function prepareText(
	doc: PDFDocument,
	source: PDFDocument,
	texts: TextElement[],
	base: Uint8Array,
) {
	const originals = new Map<string, ReturnType<typeof originalFace>>();
	const faces = new Map<
		string,
		{ bytes: Uint8Array; name: string; weight: number; chars: Set<string> }
	>();
	const assignments = new Map<TextElement, Map<boolean, string>>();
	for (const element of texts) {
		const text = printableText(element.text);
		const family =
			element.fontFamily === "auto"
				? (element.detectedFamily ?? "sans")
				: element.fontFamily;
		let original: ReturnType<typeof originalFace>;
		const sourceId = element.page + "/" + element.sourceFont;
		if (
			element.sourceFont &&
			element.fontFamily === "auto" &&
			element.page < source.getPageCount()
		) {
			if (!originals.has(sourceId))
				originals.set(
					sourceId,
					originalFace(source.getPage(element.page), element.sourceFont),
				);
			const candidate = originals.get(sourceId);
			if (
				candidate &&
				candidate.bold === !!element.bold &&
				Array.from(text).every(
					(c) =>
						c === "\n" ||
						candidate.face.hasGlyphForCodePoint(c.codePointAt(0)!),
				)
			)
				original = candidate;
		}
		const keys = new Map<boolean, string>();
		for (const run of pdfFontRuns(text)) {
			let id = keys.get(run.latin);
			if (!id) {
				const key =
					(run.latin && family ? "latin-" : "cjk-") + (family ?? "sans");
				const face = original ?? (await editorFace(key, base, !!element.bold));
				id = original ? "source/" + sourceId : face.name;
				keys.set(run.latin, id);
				if (!faces.has(id)) faces.set(id, { ...face, chars: new Set() });
			}
			const chars = faces.get(id)!.chars;
			for (const c of run.text) chars.add(c);
		}
		assignments.set(element, keys);
	}
	const fonts = new Map<string, TextFont>();
	for (const [id, face] of faces)
		fonts.set(
			id,
			await embedTextFont(
				doc,
				face.bytes,
				[...face.chars].join(""),
				face.name,
				face.weight,
			),
		);
	return {
		get: (element: TextElement, latin: boolean) =>
			fonts.get(assignments.get(element)!.get(latin)!)!,
		markSubsets: async () => {
			for (const { font } of fonts.values()) {
				await font.embed();
				doc.context
					.lookup(font.ref, PDFDict)
					.set(PDFName.of("AIcrmSubset"), PDFBool.True);
			}
		},
	};
}

export function drawText(
	page: PDFPage,
	height: number,
	element: TextElement,
	face: (element: TextElement, latin: boolean) => TextFont,
) {
	const { fontSize, align } = element;
	const lines = printableText(element.text)
		.split("\n")
		.map((line) => {
			const segments: Array<TextFont & { text: string; width: number }> = [];
			for (const run of pdfFontRuns(line)) {
				const { font, ascent } = face(element, run.latin);
				const width =
					font.widthOfTextAtSize(run.text, fontSize) +
					(element.letterSpacing ?? 0) * Array.from(run.text).length;
				const last = segments.at(-1);
				if (last?.font === font) {
					last.text += run.text;
					last.width += width;
				} else segments.push({ text: run.text, font, ascent, width });
			}
			return segments;
		});
	const paint = (runs: (typeof lines)[number], x: number, y: number) => {
		for (const run of runs) {
			page.drawText(run.text, {
				x,
				y,
				size: fontSize,
				font: run.font,
				color: color(element.color),
			});
			x += run.width;
		}
	};
	page.pushOperators(
		pushGraphicsState(),
		beginText(),
		setCharacterSpacing(element.letterSpacing ?? 0),
		endText(),
	);
	if (element.baseline) {
		const { x, y, angle } = element.baseline;
		page.pushOperators(
			concatTransformationMatrix(
				1,
				0,
				0,
				1,
				element.x + x,
				height - element.y - y,
			),
		);
		const rad = (-angle * Math.PI) / 180;
		page.pushOperators(
			concatTransformationMatrix(
				Math.cos(rad),
				Math.sin(rad),
				-Math.sin(rad),
				Math.cos(rad),
				0,
				0,
			),
		);
		for (const [i, runs] of lines.entries())
			paint(runs, 0, -i * fontSize * element.lineHeight);
		page.pushOperators(popGraphicsState());
		return;
	}
	let y = height - element.y - (lines.flat().at(0)?.ascent ?? 1) * fontSize;
	for (const line of lines) {
		if (line.length) {
			const extra =
				element.width - line.reduce((sum, run) => sum + run.width, 0);
			const x =
				element.x +
				(align === "center" ? extra / 2 : align === "right" ? extra : 0);
			paint(line, x, y);
		}
		y -= fontSize * element.lineHeight;
	}
	page.pushOperators(popGraphicsState());
}

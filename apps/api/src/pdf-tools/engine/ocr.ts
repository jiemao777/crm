import type { PdfOcrResult } from "@crm/db/pdf-tools-contracts";
import {
	beginText,
	concatTransformationMatrix,
	endText,
	popGraphicsState,
	pushGraphicsState,
	setFontAndSize,
	setTextMatrix,
	setTextRenderingMode,
	showText,
	TextRenderingMode,
} from "pdf-lib";
import { PdfToolError } from "./errors";
import { embedTextFont } from "./font";
import { pageGeometry } from "./geometry";
import { openPdf } from "./inspect";

export async function addOcrLayer(
	bytes: Uint8Array,
	pages: PdfOcrResult,
	fontBytes: Uint8Array,
) {
	const { doc } = await openPdf(bytes);
	const text = pages
		.flatMap(({ lines }) => lines.map((line) => line.text))
		.join("");
	if (!text) return bytes;
	const { font, ascent } = await embedTextFont(doc, fontBytes, text);
	for (const { page: index, lines } of pages) {
		if (!lines.length) continue;
		const page = doc.getPage(index);
		const { width, height, matrix } = pageGeometry(page);
		const key = page.node.newFontDictionary(font.name, font.ref);
		page.pushOperators(
			pushGraphicsState(),
			concatTransformationMatrix(...matrix),
			beginText(),
			setTextRenderingMode(TextRenderingMode.Invisible),
		);
		for (const line of lines) {
			if (
				line.x + line.width > width + 0.01 ||
				line.y + line.height > height + 0.01
			)
				throw new PdfToolError("OCR_INVALID_RESULT");
			const size = font.sizeAtHeight(line.height);
			const advance = font.widthOfTextAtSize(line.text, size);
			if (advance <= 0) throw new PdfToolError("OCR_INVALID_RESULT");
			page.pushOperators(
				setFontAndSize(key, size),
				setTextMatrix(
					line.width / advance,
					0,
					0,
					1,
					line.x,
					height - line.y - ascent * size,
				),
				showText(font.encodeText(line.text)),
			);
		}
		page.pushOperators(endText(), popGraphicsState());
	}
	return doc.save({ useObjectStreams: true, updateFieldAppearances: false });
}

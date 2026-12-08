import {
	isSourceEdit,
	type PdfEditDocumentInput,
	type PdfEditElement,
	pdfEditDocument,
} from "@crm/db/pdf-tools-contracts";
import {
	concatTransformationMatrix,
	degrees,
	type PDFImage,
	type PDFPage,
	popGraphicsState,
	pushGraphicsState,
	rgb,
} from "pdf-lib";
import { ZodError } from "zod";
import { PdfToolError } from "./errors";
import { embedTextFont } from "./font";
import { intersectsPage, pageGeometry } from "./geometry";
import { embedImage } from "./images";
import { redactPages } from "./redact";
import { removeTextBlocks } from "./text-blocks";
import { editSourceImages } from "./page-images";
import { fillForm } from "./forms";
import { openPdf } from "./inspect";

type TextFont = Awaited<ReturnType<typeof embedTextFont>>;
type TextElement = Extract<PdfEditElement, { kind: "text" }>;

function parseEdits(edits: PdfEditDocumentInput) {
	try {
		return pdfEditDocument.parse(edits);
	} catch (error) {
		if (error instanceof ZodError) {
			if (error.issues.some((issue) => issue.path[0] === "formValues"))
				throw new PdfToolError("FORM_VALUE_INVALID");
			if (error.issues.some((issue) => issue.path.at(-1) === "dataUrl"))
				throw new PdfToolError("IMAGE_INVALID");
			if (error.issues.some((issue) => issue.path.at(-1) === "page"))
				throw new PdfToolError("ELEMENT_OUT_OF_PAGE");
		}
		throw error;
	}
}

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

function drawText(
	page: PDFPage,
	height: number,
	element: TextElement,
	{ font, ascent }: TextFont,
) {
	const { fontSize, align } = element;
	if (element.baseline) {
		const { x, y, angle } = element.baseline;
		page.pushOperators(
			pushGraphicsState(),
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
		for (const [i, line] of printableText(element.text).split("\n").entries())
			if (line)
				page.drawText(line, {
					x: 0,
					y: -i * fontSize * element.lineHeight,
					size: fontSize,
					font,
					color: color(element.color),
				});
		page.pushOperators(popGraphicsState());
		return;
	}
	let y = height - element.y - ascent * fontSize;
	for (const line of printableText(element.text).split("\n")) {
		if (line) {
			const extra = element.width - font.widthOfTextAtSize(line, fontSize);
			const x =
				element.x +
				(align === "center" ? extra / 2 : align === "right" ? extra : 0);
			page.drawText(line, {
				x,
				y,
				size: fontSize,
				font,
				color: color(element.color),
			});
		}
		y -= fontSize * element.lineHeight;
	}
}

function drawShape(
	page: PDFPage,
	height: number,
	element: Exclude<
		PdfEditElement,
		{
			kind:
				| "text"
				| "image"
				| "removeText"
				| "eraseRegion"
				| "moveImage"
				| "removeImage"
				| "seal";
		}
	>,
) {
	const ink = color(element.color);
	if (element.kind === "line") {
		page.drawLine({
			start: { x: element.x1, y: height - element.y1 },
			end: { x: element.x2, y: height - element.y2 },
			color: ink,
			thickness: element.strokeWidth,
		});
		return;
	}
	const box = {
		x: element.x,
		y: height - element.y - element.height,
		width: element.width,
		height: element.height,
	};
	switch (element.kind) {
		case "whiteout":
		case "highlight":
			page.drawRectangle({
				...box,
				color: ink,
				opacity: element.kind === "highlight" ? element.opacity : 1,
			});
			break;
		case "rectangle":
			page.drawRectangle({
				...box,
				borderColor: ink,
				borderWidth: element.strokeWidth,
			});
			break;
		case "check":
		case "cross": {
			const point = (x: number, y: number) => ({
				x: box.x + x * box.width,
				y: box.y + y * box.height,
			});
			const stroke = (
				start: ReturnType<typeof point>,
				end: ReturnType<typeof point>,
			) =>
				page.drawLine({
					start,
					end,
					color: ink,
					thickness: element.strokeWidth,
				});
			if (element.kind === "check") {
				stroke(point(0.1, 0.5), point(0.4, 0.15));
				stroke(point(0.4, 0.15), point(0.9, 0.85));
			} else {
				stroke(point(0.1, 0.1), point(0.9, 0.9));
				stroke(point(0.1, 0.9), point(0.9, 0.1));
			}
		}
	}
}

export async function applyPdfEdits(
	bytes: Uint8Array,
	edits: PdfEditDocumentInput,
	options: {
		fontBytes: Uint8Array | null;
		acknowledgeSignatureLoss: boolean;
		maxPages: number;
		redactDpi?: number;
		sealImages?: ReadonlyMap<string, Uint8Array>;
	},
): Promise<Uint8Array> {
	const parsed = parseEdits(edits);
	const { elements } = parsed;
	const { doc: source, inspection } = await openPdf(bytes);
	if (inspection.pageCount > options.maxPages)
		throw new PdfToolError("TOO_MANY_PAGES");
	if (inspection.signed && !options.acknowledgeSignatureLoss)
		throw new PdfToolError("PDF_SIGNED");
	if (!options.fontBytes?.length && elements.some((e) => !isSourceEdit(e)))
		throw new PdfToolError("PDF_EDITING_UNAVAILABLE");
	const textRemovals = elements.filter((e) => e.kind === "removeText");
	await removeTextBlocks(source, textRemovals);
	const removals = elements.filter(
		(e) =>
			e.kind === "removeImage" ||
			e.kind === "eraseRegion" ||
			e.kind === "moveImage",
	);
	if (removals.length) await editSourceImages(source, removals);
	const formEdited = !!(
		Object.keys(parsed.formValues ?? {}).length || parsed.flattenForm
	);
	if (formEdited) await fillForm(source, parsed, options.fontBytes);
	const masks = elements.filter((element) => element.kind === "redact");
	const doc = masks.length
		? await redactPages(
				source,
				textRemovals.length || removals.length || formEdited
					? await source.save({ updateFieldAppearances: false })
					: bytes,
				masks,
				options.redactDpi,
			)
		: source;
	let imageBytes = 0;
	const texts = elements.filter((element) => element.kind === "text");
	const textFont = texts.length
		? await embedTextFont(
				doc,
				options.fontBytes!,
				texts.map((element) => printableText(element.text)).join(""),
			)
		: null;
	const pages = doc.getPages();
	const seals = new Map<string, PDFImage>();
	const active = new Map<PDFPage, ReturnType<typeof pageGeometry>>();
	try {
		for (const element of elements) {
			if (element.kind === "redact" || isSourceEdit(element)) continue;
			const page = pages[element.page];
			if (!page) throw new PdfToolError("ELEMENT_OUT_OF_PAGE");
			let geometry = active.get(page);
			if (!geometry) {
				geometry = pageGeometry(page);
				active.set(page, geometry);
				page.pushOperators(
					pushGraphicsState(),
					concatTransformationMatrix(...geometry.matrix),
				);
			}
			const { width, height } = geometry;
			if (!intersectsPage(element, width, height))
				throw new PdfToolError("ELEMENT_OUT_OF_PAGE");
			if (element.kind === "text") {
				if (textFont) drawText(page, height, element, textFont);
			} else if (element.kind === "seal") {
				let image = seals.get(element.sealId);
				if (!image) {
					const png = options.sealImages?.get(element.sealId);
					if (!png) throw new PdfToolError("SEAL_NOT_FOUND");
					image = await doc.embedPng(png);
					seals.set(element.sealId, image);
				}
				const { width: w, height: h, rotation, opacity } = element;
				const angle = (-rotation * Math.PI) / 180;
				const cos = Math.cos(angle),
					sin = Math.sin(angle);
				page.drawImage(image, {
					x: element.x + (w - w * cos + h * sin) / 2,
					y: height - element.y - (h + w * sin + h * cos) / 2,
					width: w,
					height: h,
					rotate: degrees(-rotation),
					opacity,
				});
			} else if (element.kind === "image") {
				const { image, totalBytes } = await embedImage(
					doc,
					element,
					imageBytes,
				);
				imageBytes = totalBytes;
				page.drawImage(image, {
					x: element.x,
					y: height - element.y - element.height,
					width: element.width,
					height: element.height,
				});
			} else {
				drawShape(page, height, element);
			}
		}
		for (const page of active.keys()) page.pushOperators(popGraphicsState());
		return await doc.save({
			useObjectStreams: true,
			updateFieldAppearances: false,
		});
	} catch (error) {
		if (error instanceof PdfToolError) throw error;
		throw new PdfToolError("PDF_DAMAGED");
	}
}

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
} from "pdf-lib";
import { ZodError } from "zod";
import { PdfToolError } from "./errors";
import { color, prepareText, drawText } from "./draw-text";
export { color } from "./draw-text";
import { intersectsPage, pageGeometry } from "./geometry";
import { embedImage } from "./images";
import { redactPages } from "./redact";
import { removeTextBlocks } from "./text-blocks";
import { editSourceImages } from "./page-images";
import { fillForm } from "./forms";
import { openPdf } from "./inspect";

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
	const textFont = await prepareText(doc, source, texts, options.fontBytes!);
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
				drawText(page, height, element, textFont.get);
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
		await textFont.markSubsets();
		return await doc.save({
			useObjectStreams: true,
			updateFieldAppearances: false,
		});
	} catch (error) {
		if (error instanceof PdfToolError) throw error;
		throw new PdfToolError("PDF_DAMAGED");
	}
}

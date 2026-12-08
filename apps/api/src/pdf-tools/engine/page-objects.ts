import {
	PDF_OBJECT_MAX_PAGES,
	PDF_OBJECT_MAX_PIXELS,
	type PdfSourceObject,
} from "@crm/db/pdf-tools-contracts";
import { openPdf } from "./inspect";
import { PdfToolError } from "./errors";
import { inventory, imageFingerprint } from "./page-images";
import { pixelRegions, rasterPixels } from "./scan-regions";
import { textBlocks } from "./text-blocks";

export async function pageObjects(
	bytes: Uint8Array,
	page: number,
): Promise<PdfSourceObject[]> {
	const { doc } = await openPdf(bytes);
	if (doc.getPageCount() > PDF_OBJECT_MAX_PAGES)
		throw new PdfToolError("OBJECT_LIMIT");
	if (page < 0 || page >= doc.getPageCount())
		throw new PdfToolError("ELEMENT_OUT_OF_PAGE");
	const objects: PdfSourceObject[] = [];
	let pixels = 0;
	for (const drawing of inventory(doc, page)[page]!) {
		const { imageId, x, y, width, height, reason, coversPage } = drawing;
		objects.push({
			kind: "image",
			id: imageId,
			page,
			x,
			y,
			width,
			height,
			deletable: !reason,
			coversPage,
			fingerprint: imageFingerprint(drawing.target),
		});
		if (Math.min(width, height) < 8) continue;
		const count = rasterPixels(drawing.target);
		if (count > PDF_OBJECT_MAX_PIXELS) continue;
		pixels += count || 0;
		if (pixels > PDF_OBJECT_MAX_PIXELS * 2)
			throw new PdfToolError("OBJECT_LIMIT");
		for (const [i, { box }] of (await pixelRegions(drawing)).entries())
			objects.push({
				kind: "scan",
				id: imageId + "-" + i,
				imageId,
				page,
				...box,
				deletable: !reason,
			});
	}
	for (const { shows, ...block } of (await textBlocks(doc, page)).blocks)
		objects.push({
			kind: "text",
			id: block.blockId,
			page,
			...block,
			deletable: true,
		});
	if (objects.length > 5000) throw new PdfToolError("OBJECT_LIMIT");
	return objects;
}

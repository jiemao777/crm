import type {
	ObjectBox,
	PdfEditElement,
	PdfSourceObject,
} from "@crm/db/pdf-tools-contracts";
import { elementId } from "./editor-state";
import type { PageImages } from "./phase-four-client";

export const defaultScanInk = "#000000";
export function sameBox(a: ObjectBox, b: ObjectBox, tolerance = 0.01) {
	return (["x", "y", "width", "height"] as const).every(
		(k) => Math.abs(a[k] - b[k]) <= tolerance,
	);
}
export function removed(o: PdfSourceObject, edits: PdfEditElement[]) {
	return edits.some(
		(e) =>
			e.page === o.page &&
			((e.kind === "removeImage" &&
				e.imageId === (o.kind === "scan" ? o.imageId : o.id)) ||
				(e.kind === "eraseRegion" &&
					o.kind === "scan" &&
					e.imageId === o.imageId &&
					sameBox(e, o)) ||
				(e.kind === "removeText" &&
					o.kind === "text" &&
					e.blockId === o.blockId) ||
				(e.kind === "redact" &&
					o.kind === "text" &&
					o.fallback &&
					sameBox(e, o))),
	);
}
export function displayBox(
	o: PdfSourceObject,
	edits: PdfEditElement[],
): ObjectBox {
	const move = edits.find(
		(e) =>
			e.kind === "moveImage" &&
			e.page === o.page &&
			e.imageId === (o.kind === "scan" ? o.imageId : o.id),
	);
	if (move?.kind !== "moveImage") return o;
	const d = move.destination,
		sx = d.width / move.width,
		sy = d.height / move.height;
	return {
		x: d.x + (o.x - move.x) * sx,
		y: d.y + (o.y - move.y) * sy,
		width: o.width * sx,
		height: o.height * sy,
	};
}
export function deletion(o: PdfSourceObject): PdfEditElement {
	const { page, x, y, width, height } = o;
	const box = { page, x, y, width, height, id: elementId() };
	if (o.kind === "image") return { ...box, kind: "removeImage", imageId: o.id };
	if (o.kind === "scan")
		return { ...box, kind: "eraseRegion", imageId: o.imageId };
	return o.fallback
		? { ...box, kind: "redact", color: "#ffffff" }
		: { ...box, kind: "removeText", blockId: o.blockId };
}
export function matchingImages(
	selected: PdfSourceObject[],
	inventory: PageImages,
	edits: PdfEditElement[],
) {
	const matches: PdfSourceObject[] = [];
	for (const { page, images } of inventory.pages)
		for (const image of images) {
			if (
				!image.deletable ||
				!image.fingerprint ||
				!selected.some(
					(s) =>
						s.kind === "image" &&
						s.page !== page &&
						s.fingerprint === image.fingerprint &&
						sameBox(s, image, 1),
				)
			)
				continue;
			const other: PdfSourceObject = {
				...image,
				id: image.imageId,
				page,
				kind: "image",
				fingerprint: image.fingerprint,
			};
			if (!removed(other, edits)) matches.push(other);
		}
	return matches;
}

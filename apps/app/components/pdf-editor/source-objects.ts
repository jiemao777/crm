import type {
	ObjectBox,
	PdfEditElement,
	PdfSourceObject,
} from "@crm/db/pdf-tools-contracts";
import { elementId } from "./editor-state";
import { elementBox, type Size } from "./geometry";
import type { PageImages } from "./phase-four-client";

const kindRank: Record<PdfSourceObject["kind"], number> = {
	image: 0,
	scan: 1,
	text: 2,
};

export function sortSourceObjects(
	objects: PdfSourceObject[],
	edits: PdfEditElement[],
) {
	return [...objects].sort((a, b) => {
		const boxA = displayBox(a, edits),
			boxB = displayBox(b, edits);
		const diff = boxB.width * boxB.height - boxA.width * boxA.height;
		return Math.abs(diff) > 0.01 ? diff : kindRank[a.kind] - kindRank[b.kind];
	});
}

export function objectsInMarquee(
	objects: PdfSourceObject[],
	overlays: PdfEditElement[],
	edits: PdfEditElement[],
	rect: ObjectBox,
	size: Size,
	scale: number,
) {
	const snap = 4 / Math.max(scale, 0.25);
	const tolerance = 1;
	const left = rect.x <= snap ? 0 : rect.x;
	const top = rect.y <= snap ? 0 : rect.y;
	const right =
		rect.x + rect.width >= size.width - snap
			? size.width
			: rect.x + rect.width;
	const bottom =
		rect.y + rect.height >= size.height - snap
			? size.height
			: rect.y + rect.height;
	const inside = (b: ObjectBox) => {
		const x1 = Math.max(0, b.x);
		const y1 = Math.max(0, b.y);
		const x2 = Math.min(size.width, b.x + b.width);
		const y2 = Math.min(size.height, b.y + b.height);
		return (
			x1 >= left - tolerance &&
			y1 >= top - tolerance &&
			x2 <= right + tolerance &&
			y2 <= bottom + tolerance
		);
	};
	return [
		...objects
			.filter((o) => inside(displayBox(o, edits)))
			.map((o) => o.id),
		...overlays.filter((o) => inside(elementBox(o))).map((o) => o.id),
	];
}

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

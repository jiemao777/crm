import { expect, test } from "bun:test";
import type {
	PdfSourceObject,
	PdfEditElement,
} from "@crm/db/pdf-tools-contracts";
import {
	deletion,
	displayBox,
	matchingImages,
	removed,
} from "../components/pdf-editor/source-objects";

const image: Extract<PdfSourceObject, { kind: "image" }> = {
	kind: "image",
	page: 0,
	id: "logo",
	deletable: true,
	fingerprint: "digest",
	x: 24,
	y: 70,
	width: 90,
	height: 30,
	coversPage: false,
};
const base = { ...image, imageId: image.id };
test("only available matching drawings on other pages are offered in a batch", () => {
	const candidate = { ...base, imageId: "match" };
	const pages = [
		{ page: 0, images: [base] },
		{
			page: 1,
			images: [
				candidate,
				{ ...base, imageId: "unrelated", fingerprint: "other" },
				{ ...base, imageId: "offset", x: 42 },
			],
		},
		{ page: 2, images: [{ ...base, imageId: "shared", deletable: false }] },
	];
	const matches = matchingImages([image], { pages }, []);
	expect(matches.map((o) => o.id)).toEqual(["match"]);
	expect(matchingImages([image], { pages }, matches.map(deletion))).toEqual([]);
});
test("moving a scan maps its text frames to the destination while erasures still address original pixels", () => {
	const scan: PdfSourceObject = {
		kind: "scan",
		page: 0,
		id: "region",
		imageId: "logo",
		deletable: true,
		x: 34,
		y: 75,
		width: 40,
		height: 8,
	};
	const move: PdfEditElement = {
		...base,
		kind: "moveImage",
		id: "move",
		destination: { x: 0, y: 0, width: 180, height: 60 },
	};
	expect(displayBox(scan, [move])).toEqual({
		x: 20,
		y: 10,
		width: 80,
		height: 16,
	});
	expect(deletion(scan)).toMatchObject({ kind: "eraseRegion", x: 34, y: 75 });
	expect(removed(scan, [move])).toBe(false);
	expect(removed(scan, [deletion(image)])).toBe(true);
});

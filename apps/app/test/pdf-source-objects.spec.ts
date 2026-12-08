import { expect, test } from "bun:test";
import type {
	PdfSourceObject,
	PdfEditElement,
} from "@crm/db/pdf-tools-contracts";
import {
	deletion,
	displayBox,
	matchingImages,
	objectsInMarquee,
	removed,
	sortSourceObjects,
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

test("smaller bottom-right overlay images stay above larger scans and equal-area non-images stay above images", () => {
	const scan: PdfSourceObject = {
		kind: "image",
		page: 0,
		id: "scan",
		deletable: true,
		fingerprint: "scan-fp",
		x: 35,
		y: 0,
		width: 525,
		height: 742,
		coversPage: false,
	};
	const ad: PdfSourceObject = {
		kind: "image",
		page: 0,
		id: "ad",
		deletable: true,
		fingerprint: "ad-fp",
		x: 324.44226,
		y: 741.89,
		width: 270.83334,
		height: 100,
		coversPage: false,
	};
	const sameAreaScan: PdfSourceObject = {
		kind: "scan",
		regionType: "graphic",
		page: 0,
		id: "graphic",
		imageId: "scan",
		deletable: true,
		x: 324.44226,
		y: 741.89,
		width: 270.83334,
		height: 100,
	};
	expect(sortSourceObjects([ad, sameAreaScan, scan], []).map((o) => o.id)).toEqual([
		"scan",
		"ad",
		"graphic",
	]);
	const enlarged: PdfEditElement = {
		...ad,
		kind: "moveImage",
		id: "move-ad",
		imageId: ad.id,
		destination: { x: 0, y: 0, width: 595, height: 842 },
	};
	expect(sortSourceObjects([ad, scan], [enlarged]).map((o) => o.id)).toEqual([
		"ad",
		"scan",
	]);
});

test("marquee selection near the page bottom-right edge selects an edge-flush ad without selecting the surrounding scan", () => {
	const size = { width: 595.276, height: 841.89 };
	const fullScan: PdfSourceObject = {
		kind: "image",
		page: 0,
		id: "scan",
		deletable: true,
		fingerprint: "scan-fp",
		x: 0,
		y: 0,
		width: 595.276,
		height: 841.89,
		coversPage: true,
	};
	const ad: PdfSourceObject = {
		kind: "image",
		page: 0,
		id: "ad",
		deletable: true,
		fingerprint: "ad-fp",
		x: 324.44226,
		y: 741.89,
		width: 270.83334,
		height: 100,
		coversPage: false,
	};
	const line: PdfSourceObject = {
		kind: "scan",
		regionType: "line",
		page: 0,
		id: "line",
		imageId: "scan",
		deletable: true,
		x: 80,
		y: 100,
		width: 200,
		height: 12,
	};
	expect(
		objectsInMarquee(
			[fullScan, ad, line],
			[],
			[],
			{ x: 310, y: 730, width: 284, height: 110.5 },
			size,
			1.8,
		),
	).toEqual(["ad"]);
	expect(
		objectsInMarquee(
			[fullScan, ad, line],
			[],
			[],
			{ x: 60, y: 90, width: 240, height: 40 },
			size,
			1.8,
		),
	).toEqual(["line"]);
});

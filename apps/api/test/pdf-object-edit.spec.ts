import { expect, test } from "bun:test";
import {
	PDFDocument,
	PDFName,
	PDFRawStream,
	decodePDFRawStream,
} from "pdf-lib";
import {
	applyPdfEdits,
	pageImages,
	pageObjects,
} from "../src/pdf-tools/engine";
import {
	scanFixture,
	textFixture,
	objectFont,
} from "./fixtures/pdf-tools/object-fixtures";
import { rendererOptions } from "../src/pdf-tools/engine/redact";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import type { PdfEditElementInput } from "@crm/db/pdf-tools-contracts";

function rotatedPoint(
	x: number,
	y: number,
	w: number,
	h: number,
	rotation: number,
) {
	switch (rotation) {
		case 90:
			return { x: h - y, y: x };
		case 180:
			return { x: w - x, y: h - y };
		case 270:
			return { x: y, y: w - x };
		default:
			return { x, y };
	}
}
const apply = async (bytes: Uint8Array, elements: PdfEditElementInput[]) =>
	applyPdfEdits(
		bytes,
		{ version: 1, elements },
		{
			fontBytes: await objectFont(),
			maxPages: 20,
			acknowledgeSignatureLoss: false,
		},
	);
async function extract(bytes: Uint8Array, page: number) {
	const task = getDocument(rendererOptions(bytes));
	try {
		return (
			await (await (await task.promise).getPage(page + 1)).getTextContent()
		).items
			.flatMap((i) => ("str" in i ? [i.str] : []))
			.join("");
	} finally {
		await task.destroy();
	}
}
async function pixels(bytes: Uint8Array, page: number) {
	const doc = await PDFDocument.load(bytes),
		dict = doc.getPage(page).node.Resources()!.lookup(PDFName.of("XObject"));
	const image = (dict as import("pdf-lib").PDFDict).lookup(PDFName.of("Scan"));
	if (!(image instanceof PDFRawStream)) throw Error("missing scan stream");
	return Buffer.from(decodePDFRawStream(image).decode());
}
test("three scanned pages expose the same advertisement at the same position and batch removal preserves each scan", async () => {
	const source = await scanFixture(),
		inventory = await pageImages(source);
	const edits = inventory.pages.map(({ images, page }) => {
		const ad = images[1]!;
		expect(ad).toMatchObject({
			x: 324,
			y: 742,
			width: 271,
			height: 100,
			deletable: true,
			fingerprint: inventory.pages[0]!.images[1]!.fingerprint,
		});
		return {
			...ad,
			imageId: ad.imageId,
			id: "delete-" + page,
			page,
			kind: "removeImage" as const,
		};
	});
	const saved = await apply(source, edits);
	expect((await pageImages(saved)).pages.map((p) => p.images.length)).toEqual([
		1, 1, 1,
	]);
	expect(await pixels(saved, 0)).toEqual(await pixels(source, 0));
});
for (const [page, rotation] of [0, 90, 180, 270].entries()) {
	test(
		"original text, removal and CJK replacement at rotation " + rotation,
		async () => {
			const bytes = await textFixture(),
				objects = await pageObjects(bytes, page);
			const block = objects.find(
				(o) => o.kind === "text" && o.text === "First paragraph",
			);
			expect(block).toMatchObject({
				kind: "text",
				fallback: false,
				color: "#336699",
				fontSize: 18,
			});
			expect(
				objects.some((o) => o.kind === "text" && o.text === "中文测试"),
			).toBe(true);
			if (block?.kind !== "text") throw Error();
			const origin = rotatedPoint(36, 100, 420, 580, rotation);
			expect(block.baseline.x).toBeCloseTo(origin.x, 4);
			expect(block.baseline.y).toBeCloseTo(origin.y, 4);
			const saved = await apply(bytes, [
				{ ...block, kind: "removeText" },
				{
					...block,
					id: "replacement",
					kind: "text",
					text: "中文",
					baseline: {
						x: block.baseline.x - block.x,
						y: block.baseline.y - block.y,
						angle: block.baseline.angle,
					},
					fontSize: block.fontSize,
					color: block.color,
				},
			]);
			const recaptured = (await pageObjects(saved, page)).find(
				(o) => o.kind === "text" && o.text === "中文",
			);
			expect(recaptured?.kind).toBe("text");
			if (recaptured?.kind === "text") {
				for (const k of ["x", "y", "angle"] as const)
					expect(recaptured.baseline[k]).toBeCloseTo(block.baseline[k], 4);
			}
			const text = await extract(saved, page);
			expect(text).not.toContain("First");
			expect(text).toContain("Keep this paragraph");
			expect(text).toContain("中文测试");
			expect(text.split("中文")).toHaveLength(3);
			expect(await extract(saved, (page + 1) % 4)).toContain("First paragraph");
		},
	);
	test("pixel erasure and image matrix at rotation " + rotation, async () => {
		const source = await scanFixture([rotation]),
			objects = await pageObjects(source, 0);
		expect(objects.filter((o) => o.kind === "image")).toHaveLength(2);
		const scan = objects.find((o) => o.kind === "scan"),
			ad = objects.filter((o) => o.kind === "image")[1]!;
		if (scan?.kind !== "scan") throw Error("missing scan");
		const corners = [
			rotatedPoint((110 * 525) / 1458, (120 * 742) / 2061, 595, 842, rotation),
			rotatedPoint((910 * 525) / 1458, (139 * 742) / 2061, 595, 842, rotation),
		];
		expect(
			Math.abs(scan.x - Math.min(corners[0]!.x, corners[1]!.x)),
		).toBeLessThan(2);
		expect(
			Math.abs(scan.y - Math.min(corners[0]!.y, corners[1]!.y)),
		).toBeLessThan(2);
		expect(
			Math.abs(scan.width - Math.abs(corners[0]!.x - corners[1]!.x)),
		).toBeLessThan(3);
		expect(
			Math.abs(scan.height - Math.abs(corners[0]!.y - corners[1]!.y)),
		).toBeLessThan(3);
		const destination = { x: 40, y: 30, width: 110, height: 55 };
		const saved = await apply(source, [
			{ ...scan, id: "erase", kind: "eraseRegion" },
			{ ...ad, id: "move", kind: "moveImage", imageId: ad.id, destination },
		]);
		const before = await pixels(source, 0),
			after = await pixels(saved, 0);
		let changed = 0;
		for (let i = 0; i < before.length; i++)
			if (before[i] !== after[i]) {
				const x = i % 1458,
					y = Math.floor(i / 1458);
				if (y < 120 || y >= 139 || x < 110 || x >= 910 || after[i] !== 236)
					throw Error("unrelated pixel changed");
				changed++;
			}
		expect(changed).toBeGreaterThan(10000);
		const moved = (await pageImages(saved)).pages[0]!.images[1]!;
		for (const k of ["x", "y", "width", "height"] as const)
			expect(moved[k]).toBeCloseTo(destination[k], 4);
	});
}
test("uncertain text advance uses a disclosed region redaction and rejects direct removal", async () => {
	const doc = await PDFDocument.create(),
		page = doc.addPage([200, 200]);
	const font = await doc.embedFont("Helvetica");
	page.node.setFontDictionary(PDFName.of("F"), font.ref);
	page.node.addContentStream(
		doc.context.register(
			doc.context.flateStream(
				"BT /F 12 Tf 1 0 0 1 10 90 Tm (secret) Tj 1 0 0 rg (keep) Tj ET",
			),
		),
	);
	const bytes = await doc.save(),
		objects = await pageObjects(bytes, 0);
	const block = objects.find((o) => o.kind === "text" && o.text === "secret");
	expect(block).toMatchObject({ fallback: true });
	if (block?.kind !== "text") throw Error();
	await expect(
		apply(bytes, [{ ...block, kind: "removeText" }]),
	).rejects.toMatchObject({ code: "OBJECT_CHANGED" });
	const result = await apply(bytes, [
		{ ...block, kind: "redact", color: "#ffffff" },
	]);
	expect(await extract(result, 0)).toBe("");
	const saved = await PDFDocument.load(result);
	expect(
		saved.context
			.enumerateIndirectObjects()
			.filter(
				([, s]) =>
					s instanceof PDFRawStream &&
					s.dict.get(PDFName.of("Subtype")) !== PDFName.of("Image"),
			)
			.some(([, s]) =>
				Buffer.from(decodePDFRawStream(s as PDFRawStream).decode()).includes(
					"(secret)",
				),
			),
	).toBe(false);
});
test("consecutive text operators on a line are removed together and an unaffected stream retains its text", async () => {
	const doc = await PDFDocument.create(),
		page = doc.addPage([250, 250]),
		font = await doc.embedFont("Helvetica");
	page.node.setFontDictionary(PDFName.of("F"), font.ref);
	for (const code of [
		"BT /F 12 Tf 1 0 0 1 10 100 Tm (alpha) Tj [(beta)] TJ ET",
		"BT /F 12 Tf 1 0 0 1 10 70 Tm (kept) Tj ET",
	])
		page.node.addContentStream(
			doc.context.register(doc.context.flateStream(code)),
		);
	const bytes = await doc.save(),
		objects = await pageObjects(bytes, 0);
	const block = objects.find(
		(o) => o.kind === "text" && o.text === "alphabeta",
	);
	expect(block).toMatchObject({ fallback: false });
	if (block?.kind !== "text") throw Error();
	const result = await apply(bytes, [{ ...block, kind: "removeText" }]);
	expect(await extract(result, 0)).toBe("kept");
	const saved = await PDFDocument.load(result);
	const streams = saved.context
		.enumerateIndirectObjects()
		.flatMap(([, o]) =>
			o instanceof PDFRawStream
				? [Buffer.from(decodePDFRawStream(o).decode()).toString("latin1")]
				: [],
		);
	expect(streams.join("")).not.toContain("alpha");
	expect(streams.join("")).not.toContain("beta");
});
test("scan replacement erases the original ink, embeds searchable new text and rejects stale regions", async () => {
	const bytes = await scanFixture([0]),
		scan = (await pageObjects(bytes, 0)).find((o) => o.kind === "scan");
	if (scan?.kind !== "scan") throw Error();
	const erase = { ...scan, id: "erase", kind: "eraseRegion" as const };
	await expect(
		apply(bytes, [{ ...erase, x: erase.x + 2 }]),
	).rejects.toMatchObject({ code: "OBJECT_CHANGED" });
	const saved = await apply(bytes, [
		erase,
		{
			...scan,
			id: "new",
			kind: "text",
			text: "中文",
			color: "#000000",
			fontSize: 10,
		},
	]);
	expect(await extract(saved, 0)).toBe("中文");
	expect((await pixels(saved, 0))[125 * 1458 + 125]).toBe(236);
	expect((await pixels(bytes, 0))[125 * 1458 + 125]).toBe(25);
});
test("a shared scan rejects erasing one appearance", async () => {
	const bytes = await scanFixture([0, 0], true),
		scan = (await pageObjects(bytes, 0)).find((o) => o.kind === "scan");
	if (scan?.kind !== "scan") throw Error("missing scan");
	await expect(
		apply(bytes, [{ ...scan, id: "erase", kind: "eraseRegion" }]),
	).rejects.toMatchObject({ code: "IMAGE_SHARED_CONTENT" });
});

test("model boxes follow the scan drawing at all four rotations and overlays are never submitted", async () => {
	const previous = {
		url: process.env.AGENT_URL,
		secret: process.env.AGENT_BRIDGE_SECRET,
	};
	let requests = 0;
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		async fetch(request) {
			if (
				new URL(request.url).pathname !== "/internal/crm/pdf-layout" ||
				request.headers.get("authorization") !== "Bearer fixture-layout"
			)
				return new Response(null, { status: 401 });
			const width = Number(request.headers.get("x-layout-width")),
				height = Number(request.headers.get("x-layout-height"));
			if ((await request.arrayBuffer()).byteLength !== width * height)
				return new Response(null, { status: 400 });
			requests++;
			return Response.json([
				{ x: width / 4, y: height / 2, width: width / 4, height: height / 16 },
			]);
		},
	});
	try {
		process.env.AGENT_URL = server.url.origin;
		process.env.AGENT_BRIDGE_SECRET = "fixture-layout";
		const rotations = [0, 90, 180, 270],
			source = await scanFixture(rotations);
		for (const [page, rotation] of rotations.entries()) {
			const objects = await pageObjects(source, page);
			const lines = objects.filter(
				(o) => o.kind === "scan" && o.regionType === "line",
			);
			expect(lines).toHaveLength(1);
			expect(requests).toBe(page + 1);
			const a = rotatedPoint(525 / 4, 742 / 2, 595, 842, rotation),
				b = rotatedPoint(525 / 2, (742 * 9) / 16, 595, 842, rotation);
			const box = lines[0]!;
			expect(Math.abs(box.x - Math.min(a.x, b.x))).toBeLessThan(1);
			expect(Math.abs(box.y - Math.min(a.y, b.y))).toBeLessThan(1);
			expect(Math.abs(box.width - Math.abs(a.x - b.x))).toBeLessThan(1);
			expect(Math.abs(box.height - Math.abs(a.y - b.y))).toBeLessThan(1);
		}
	} finally {
		server.stop(true);
		if (previous.url === undefined) delete process.env.AGENT_URL;
		else process.env.AGENT_URL = previous.url;
		if (previous.secret === undefined) delete process.env.AGENT_BRIDGE_SECRET;
		else process.env.AGENT_BRIDGE_SECRET = previous.secret;
	}
});

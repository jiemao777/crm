import { expect, test } from "bun:test";
import { mkdtemp, readFile, rmdir, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	PDF_EDIT_MAX_IMAGE_BYTES,
	PDF_EDIT_MAX_TOTAL_IMAGE_BYTES,
	type PdfEditElementInput,
	pdfEditDocument,
} from "@crm/db/pdf-tools-contracts";
import fontkit from "@pdf-lib/fontkit";
import { encode } from "jpeg-js";
import {
	concatTransformationMatrix,
	decodePDFRawStream,
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFName,
	PDFNumber,
	PDFRawStream,
	PDFString,
} from "pdf-lib";
import { getDocument, Util } from "pdfjs-dist/legacy/build/pdf.mjs";
import { PNG } from "pngjs";
import {
	applyPdfEdits,
	inspectPdf,
	loadCjkFont,
	PdfToolError,
} from "../src/pdf-tools/engine";

const fontPath = join(
	import.meta.dir,
	"fixtures",
	"pdf-tools",
	"NotoSansSC-test-subset.ttf",
);
const fontBytes = await readFile(fontPath);
const options = { fontBytes, maxPages: 20, acknowledgeSignatureLoss: false };
const box = { page: 0, id: "box", x: 10, y: 20, width: 120, height: 50 };
const label = {
	...box,
	kind: "text",
	fontSize: 12,
	text: "中文",
	color: "#165438",
} as const;
const whiteout = { ...box, kind: "whiteout" } as const;
const image = { ...box, kind: "image", role: "picture" } as const;

function edits(...elements: PdfEditElementInput[]) {
	return pdfEditDocument.parse({ version: 1, elements });
}

async function source(pages = 1) {
	const doc = await PDFDocument.create();
	for (let i = 0; i < pages; i++) doc.addPage([240, 160]);
	return doc.save();
}

function dataUrl(type: string, bytes: Uint8Array) {
	return `data:image/${type};base64,${Buffer.from(bytes).toString("base64")}`;
}

test("pdf.js places each overlay upright at the requested display position", async () => {
	const doc = await PDFDocument.create();
	doc.catalog.Pages().set(PDFName.of("Rotate"), PDFNumber.of(90));
	const rotations = [0, 90, 180, 270, -90, undefined];
	for (const angle of rotations) {
		const page = doc.addPage();
		page.setMediaBox(100, 200, 300, 240);
		page.setCropBox(50, 220, 310, 300);
		if (angle !== undefined)
			page.node.set(PDFName.of("Rotate"), PDFNumber.of(angle));
		else page.node.set(PDFName.of("UserUnit"), PDFNumber.of(2));
		page.pushOperators(concatTransformationMatrix(0.5, 0, 0, 0.5, 130, 105));
	}
	const elements = rotations.flatMap((rotation, page) => {
		const width = rotation === undefined ? 440 : rotation % 180 ? 220 : 260;
		return [
			{ ...label, page },
			{ ...label, page, id: "right", x: width - 80, y: 130, text: "右下" },
		];
	});
	const output = await applyPdfEdits(
		await doc.save(),
		edits(...elements),
		options,
	);
	const task = getDocument({ data: output });
	try {
		const pdf = await task.promise;
		const face = fontkit.create(fontBytes);
		const ascent = (face.ascent / face.unitsPerEm) * label.fontSize;
		for (let n = 1; n <= pdf.numPages; n++) {
			const page = await pdf.getPage(n);
			expect(page.view).toEqual([100, 220, 360, 440]);
			const viewport = page.getViewport({ scale: 1 });
			const { items } = await page.getTextContent();
			for (const [word, x, y] of [
				["中文", box.x, box.y],
				["右下", viewport.width - 80, 130],
			] as const) {
				const item = items.find((item) => "str" in item && item.str === word);
				if (!item || !("transform" in item))
					throw new Error(`Missing ${word} on page ${n}`);
				const m = Util.transform(viewport.transform, item.transform);
				expect(m[0]).toBeCloseTo(label.fontSize);
				expect(m[1]).toBeCloseTo(0);
				expect(m[2]).toBeCloseTo(0);
				expect(m[3]).toBeCloseTo(-label.fontSize);
				expect(m[4]).toBeCloseTo(x);
				expect(m[5]).toBeCloseTo(y + ascent);
			}
		}
	} finally {
		await task.destroy();
	}
});

test("CJK, punctuation and ffi round-trip with the requested alignment, blank lines and subset", async () => {
	const first = "中文报价单……—— ffi";
	const last = "第二行";
	const input = await source(3);
	const alignments = ["left", "center", "right"] as const;
	const output = await applyPdfEdits(
		input,
		edits(
			...alignments.map((align, page) => ({
				...label,
				page,
				align,
				width: 100,
				x: 40,
				lineHeight: 1.5,
				text: `${first}\r\n\n${last}`,
			})),
		),
		options,
	);
	expect(output.length - input.length).toBeLessThan(14_000);
	const doc = await PDFDocument.load(output);
	const desc = doc.context
		.enumerateIndirectObjects()
		.map(([, obj]) => obj)
		.find((obj) => obj instanceof PDFDict && obj.has(PDFName.of("FontFile2")));
	if (!(desc instanceof PDFDict))
		throw new Error("Missing TrueType descriptor");
	expect(desc.lookup(PDFName.of("FontName"), PDFName).toString()).toBe(
		"/NotoSansSC-Regular",
	);
	const stream = desc.lookup(PDFName.of("FontFile2"));
	if (!(stream instanceof PDFRawStream))
		throw new Error("Missing TrueType stream");
	const embedded = decodePDFRawStream(stream).decode();
	const face = fontkit.create(embedded);
	expect(face.hasGlyphForCodePoint("签".codePointAt(0)!)).toBe(false);
	expect(face.hasGlyphForCodePoint("报".codePointAt(0)!)).toBe(true);
	expect(embedded.length).toBeLessThan(fontBytes.length);
	const task = getDocument({ data: output });
	try {
		const pdf = await task.promise;
		for (const [index, align] of alignments.entries()) {
			const page = await pdf.getPage(index + 1);
			const viewport = page.getViewport({ scale: 1 });
			const { items } = await page.getTextContent({
				disableNormalization: true,
			});
			const lines = items
				.filter((item) => "str" in item)
				.filter((item) => item.str);
			expect(lines.map((item) => item.str)).toEqual([first, last]);
			for (const [i, line] of lines.entries()) {
				const matrix = Util.transform(viewport.transform, line.transform);
				const extra = 100 - line.width;
				expect(matrix[4]).toBeCloseTo(
					40 + (align === "center" ? extra / 2 : align === "right" ? extra : 0),
				);
				expect(matrix[5]).toBeCloseTo(
					box.y + (face.ascent / face.unitsPerEm) * 12 + i * 36,
				);
			}
		}
	} finally {
		await task.destroy();
	}
});

test("rendered pixels preserve layer order, border, opacity, marks, line, and both image formats", async () => {
	const pixels = Buffer.from([0, 160, 0, 255, 255, 220, 0, 255]);
	const png = PNG.sync.write(
		Object.assign(new PNG({ width: 1, height: 2 }), { data: pixels }),
	);
	const jpg = encode({
		width: 1,
		height: 1,
		data: Buffer.from([255, 0, 0, 255]),
	}).data;
	const shape = { ...box, x: 10, y: 10, width: 30, height: 30 };
	const output = await applyPdfEdits(
		await source(),
		edits(
			{ ...shape, kind: "whiteout", color: "#0000ff", width: 60 },
			{ ...shape, kind: "highlight", color: "#ff0000", opacity: 0.5 },
			{ ...shape, kind: "whiteout", x: 30, width: 10 },
			{ ...shape, kind: "rectangle", color: "#00ff00", strokeWidth: 4 },
			{ ...shape, kind: "check", x: 80, color: "#000000", strokeWidth: 3 },
			{ ...shape, kind: "cross", x: 120, color: "#000000", strokeWidth: 3 },
			{
				...shape,
				kind: "line",
				x1: -10,
				y1: 50,
				x2: 50,
				y2: 50,
				color: "#000000",
				strokeWidth: 3,
			},
			{
				...image,
				x: 10,
				y: 70,
				width: 40,
				height: 40,
				role: "signature",
				dataUrl: dataUrl("png", png),
			},
			{
				...image,
				x: 60,
				y: 70,
				width: 40,
				height: 40,
				dataUrl: dataUrl("jpeg", jpg),
			},
		),
		options,
	);
	const task = getDocument({ data: output, useSystemFonts: false });
	try {
		const pdf = await task.promise;
		const page = await pdf.getPage(1);
		const viewport = page.getViewport({ scale: 1 });
		const factory = pdf.canvasFactory as {
			create(
				w: number,
				h: number,
			): {
				canvas: Parameters<typeof page.render>[0]["canvas"];
				context: {
					getImageData(
						x: number,
						y: number,
						w: number,
						h: number,
					): { data: Uint8ClampedArray };
				};
			};
		};
		const { canvas, context } = factory.create(viewport.width, viewport.height);
		await page.render({ canvas, viewport }).promise;
		function sample(x: number, y: number, expected: number[]) {
			const actual = context.getImageData(x, y, 1, 1).data;
			for (const [channel, value] of expected.entries())
				expect(Math.abs(actual[channel]! - value)).toBeLessThan(5);
		}
		sample(20, 20, [128, 0, 127]);
		sample(35, 20, [255, 255, 255]);
		sample(10, 20, [0, 255, 0]);
		sample(50, 20, [0, 0, 255]);
		sample(92, 34, [0, 0, 0]);
		sample(135, 25, [0, 0, 0]);
		sample(5, 50, [0, 0, 0]);
		sample(20, 75, [0, 160, 0]);
		sample(20, 105, [255, 220, 0]);
		sample(80, 90, [255, 0, 0]);
	} finally {
		await task.destroy();
	}
});

test("inspection and editing distinguish bad headers, damaged data and an encryption trailer", async () => {
	const encrypted = await PDFDocument.create();
	encrypted.addPage();
	encrypted.context.trailerInfo.Encrypt = encrypted.context.register(
		encrypted.context.obj({ Filter: "Standard", V: 2, R: 3, P: -4 }),
	);
	for (const [bytes, code] of [
		[Buffer.from(" %PDF-1.7"), "NOT_A_PDF"],
		[Buffer.from("%PDF-1.7\ninvalid\n%%EOF"), "PDF_DAMAGED"],
		[await encrypted.save({ useObjectStreams: false }), "PDF_ENCRYPTED"],
	] as const) {
		for (const run of [
			() => inspectPdf(bytes),
			() => applyPdfEdits(bytes, edits(whiteout), options),
		]) {
			await expect(run()).rejects.toMatchObject({ name: "PdfToolError", code });
		}
	}
	const bytes = await source(2);
	expect(await inspectPdf(bytes)).toEqual({
		pageCount: 2,
		encrypted: false,
		signed: false,
	});
	await expect(
		applyPdfEdits(bytes, edits(whiteout), { ...options, maxPages: 1 }),
	).rejects.toMatchObject({ code: "TOO_MANY_PAGES" });
	await expect(
		applyPdfEdits(bytes, edits(label), {
			...options,
			fontBytes: Buffer.alloc(0),
		}),
	).rejects.toBeInstanceOf(PdfToolError);
	await expect(
		applyPdfEdits(bytes, edits(label), {
			...options,
			fontBytes: Buffer.from("broken"),
		}),
	).rejects.toMatchObject({ code: "PDF_EDITING_UNAVAILABLE" });
});

test("form values, widgets, links and metadata survive editing, and only a valued signature requires confirmation", async () => {
	const doc = await PDFDocument.create();
	const page = doc.addPage([240, 160]);
	const form = doc.getForm();
	const name = form.createTextField("customer.name");
	name.setText("ACME");
	name.addToPage(page);
	const checkbox = form.createCheckBox("agreed");
	checkbox.check();
	checkbox.addToPage(page);
	const link = doc.context.obj({
		Type: "Annot",
		Subtype: "Link",
		Rect: [5, 6, 40, 45],
		A: { S: "URI", URI: PDFString.of("https://example.com") },
	});
	page.node.addAnnot(doc.context.register(link));
	const sig = doc.context.obj({ FT: "Sig", T: PDFString.of("approval") });
	doc.catalog
		.AcroForm()!
		.lookup(PDFName.of("Fields"), PDFArray)
		.push(doc.context.register(sig));
	const date = new Date("2000-01-02T03:04:05Z");
	doc.setModificationDate(date);
	const unsigned = await doc.save();
	expect((await inspectPdf(unsigned)).signed).toBe(false);
	await applyPdfEdits(unsigned, edits(whiteout), options);
	sig.set(
		PDFName.of("V"),
		doc.context.register(
			doc.context.obj({
				Type: "Sig",
				ByteRange: [0, 1, 2, 3],
				Contents: PDFString.of("00"),
			}),
		),
	);
	const signed = await doc.save();
	expect((await inspectPdf(signed)).signed).toBe(true);
	await expect(
		applyPdfEdits(signed, edits(label), options),
	).rejects.toMatchObject({ code: "PDF_SIGNED" });
	const out = await applyPdfEdits(signed, edits(label), {
		...options,
		acknowledgeSignatureLoss: true,
	});
	const saved = await PDFDocument.load(out, { updateMetadata: false });
	expect(saved.getModificationDate()).toEqual(date);
	expect(saved.getForm().getTextField("customer.name").getText()).toBe("ACME");
	expect(saved.getForm().getCheckBox("agreed").isChecked()).toBe(true);
	const annots = saved.getPage(0).node.Annots()!;
	expect(annots.size()).toBe(3);
	const action = annots.lookup(2, PDFDict).lookup(PDFName.of("A"), PDFDict);
	expect(action.lookup(PDFName.of("URI"), PDFString).decodeText()).toBe(
		"https://example.com",
	);
});

test("validates page indexes, visible boxes and line segment intersection", async () => {
	const input = await source();
	for (const element of [
		{ ...whiteout, page: 1 },
		{ ...whiteout, page: -1 },
		{ ...whiteout, x: 240 },
		{ ...whiteout, y: -box.height },
		{
			kind: "line",
			id: "miss",
			page: 0,
			x1: -80,
			y1: 10,
			x2: 10,
			y2: -80,
			color: "#000000",
			strokeWidth: 2,
		},
	] as const) {
		const document = {
			version: 1 as const,
			elements: [{ ...element, color: "#000000" }],
		};
		await expect(applyPdfEdits(input, document, options)).rejects.toMatchObject(
			{ code: "ELEMENT_OUT_OF_PAGE" },
		);
	}
	await applyPdfEdits(
		input,
		edits(
			{ ...whiteout, x: -10 },
			{
				kind: "line",
				id: "through",
				page: 0,
				x1: -10,
				y1: 0,
				x2: 260,
				y2: 160,
				color: "#000000",
			},
		),
		options,
	);
});

test("enforces image format, decodability, individual and total decoded byte limits", async () => {
	const input = await source();
	const png = PNG.sync.write(new PNG({ width: 1, height: 1 }));
	const jpg = encode({ width: 1, height: 1, data: Buffer.alloc(4) }).data;
	for (const url of [
		dataUrl("jpeg", png),
		dataUrl("png", jpg),
		dataUrl("png", png.subarray(0, 24)),
		dataUrl("jpeg", jpg.subarray(0, jpg.length - 20)),
		"data:image/png;base64,%%%",
		"data:image/png;base64,Q===",
		dataUrl("png", Buffer.alloc(PDF_EDIT_MAX_IMAGE_BYTES + 1)),
		dataUrl("png", Buffer.alloc(PDF_EDIT_MAX_IMAGE_BYTES + 100)),
	]) {
		await expect(
			applyPdfEdits(
				input,
				{ version: 1, elements: [{ ...image, dataUrl: url }] },
				options,
			),
		).rejects.toMatchObject({ code: "IMAGE_INVALID" });
	}
	const padding = Buffer.alloc(PDF_EDIT_MAX_IMAGE_BYTES - jpg.length, 0x20);
	const fullSize = dataUrl("jpeg", Buffer.concat([jpg, padding]));
	const atLimit = Array.from(
		{ length: PDF_EDIT_MAX_TOTAL_IMAGE_BYTES / PDF_EDIT_MAX_IMAGE_BYTES },
		(_, i) => ({ ...image, id: String(i), dataUrl: fullSize }),
	);
	await applyPdfEdits(input, edits(...atLimit), options);
	await expect(
		applyPdfEdits(
			input,
			edits(...atLimit, { ...image, dataUrl: dataUrl("png", png) }),
			options,
		),
	).rejects.toMatchObject({ code: "IMAGE_INVALID" });
});

test("optional font loading caches successful reads and retries a missing file", async () => {
	const original = process.env.PDF_EDITOR_CJK_FONT_PATH;
	const dir = await mkdtemp(join(tmpdir(), "pdf-engine-font-"));
	const path = join(dir, "font.ttf");
	try {
		delete process.env.PDF_EDITOR_CJK_FONT_PATH;
		expect(await loadCjkFont()).toBeNull();
		process.env.PDF_EDITOR_CJK_FONT_PATH = path;
		expect(await loadCjkFont()).toBeNull();
		await writeFile(path, fontBytes);
		expect(await loadCjkFont()).toEqual(fontBytes);
		await unlink(path);
		expect(await loadCjkFont()).toEqual(fontBytes);
	} finally {
		if (original === undefined) delete process.env.PDF_EDITOR_CJK_FONT_PATH;
		else process.env.PDF_EDITOR_CJK_FONT_PATH = original;
		await unlink(path).catch(() => {});
		await rmdir(dir);
	}
});

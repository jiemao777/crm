import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
	type PdfEditElementInput,
	type PdfToolPagePlanInput,
	pdfEditDocument,
	pdfToolPagePlanInput,
} from "@crm/db/pdf-tools-contracts";
import { createCanvas } from "@napi-rs/canvas";
import {
	decodePDFRawStream,
	degrees,
	PDFArray,
	PDFDict,
	PDFDocument,
	PDFName,
	PDFNumber,
	PDFRawStream,
	PDFString,
} from "pdf-lib";
import { getDocument, Util } from "pdfjs-dist/legacy/build/pdf.mjs";
import {
	applyPdfEdits,
	organizePdf,
	redactionAvailable,
	splitPdf,
} from "../src/pdf-tools/engine";

const fontBytes = await readFile(
	join(import.meta.dir, "fixtures/pdf-tools/NotoSansSC-test-subset.ttf"),
);
const options = {
	fontBytes,
	maxPages: 2000,
	acknowledgeSignatureLoss: false,
	redactDpi: 144,
};
const mask = {
	kind: "redact",
	page: 0,
	id: "redaction",
	x: 10,
	y: 12,
	width: 70,
	height: 32,
	color: "#007acc",
} as const;
const source = { fileId: "file", sha256: "0".repeat(64) };
const entry = { type: "source", page: 0, source: 0 } as const;
const edit = (bytes: Uint8Array, ...elements: PdfEditElementInput[]) =>
	applyPdfEdits(
		bytes,
		pdfEditDocument.parse({ version: 1, elements }),
		options,
	);
async function withPdf<T>(
	bytes: Uint8Array,
	read: (doc: Awaited<ReturnType<typeof getDocument>["promise"]>) => Promise<T>,
) {
	const task = getDocument({ data: Uint8Array.from(bytes) });
	try {
		return await read(await task.promise);
	} finally {
		await task.destroy();
	}
}
function plan(overrides: Partial<PdfToolPagePlanInput> = {}) {
	return pdfToolPagePlanInput.parse({
		sources: [source],
		pages: [entry],
		...overrides,
	});
}

test("Bun redacts the displayed pixels, removes the original JPEG, annotation and text streams, and preserves untouched content and fields", async () => {
	expect(await redactionAvailable()).toBe(true);
	const doc = await PDFDocument.create();
	const page = doc.addPage([220, 160]);
	page.setCropBox(10, 20, 180, 120);
	page.setRotation(degrees(90));
	const scan = createCanvas(220, 160);
	const ctx = scan.getContext("2d");
	ctx.fillStyle = "#f09030";
	ctx.fillRect(0, 0, 220, 160);
	const jpeg = await scan.encode("jpeg", 93);
	page.drawImage(await doc.embedJpg(Uint8Array.from(jpeg)), {
		x: 0,
		y: 0,
		width: 220,
		height: 160,
	});
	page.drawText("SECRET", { x: 24, y: 42, size: 9, rotate: degrees(90) });
	const kept = doc.addPage([220, 160]);
	kept.drawText("KEEP", { x: 10, y: 100, size: 12 });
	const field = doc.getForm().createTextField("private");
	field.setText("remove me");
	field.addToPage(page, { x: 100, y: 60, width: 40, height: 15 });
	const live = doc.getForm().createTextField("retained");
	live.setText("still editable");
	live.addToPage(kept, { x: 5, y: 10, width: 100, height: 20 });
	const note = doc.context.obj({
		Type: "Annot",
		Subtype: "Text",
		Rect: [0, 0, 20, 20],
		Contents: PDFString.of("drop annotation"),
	});
	page.node.addAnnot(doc.context.register(note));
	const original = await doc.save();
	await withPdf(original, async (pdf) => {
		const items = (await (await pdf.getPage(1)).getTextContent()).items;
		expect(items.some((item) => "str" in item && item.str === "SECRET")).toBe(
			true,
		);
	});
	const output = await edit(
		original,
		{
			...mask,
			kind: "text",
			text: "中文",
			fontSize: 12,
			color: "#000000",
			y: 100,
		},
		mask,
	);
	const saved = await PDFDocument.load(output);
	expect(saved.getPageCount()).toBe(2);
	expect(saved.getPage(0).getRotation().angle).toBe(0);
	expect(saved.getPage(0).getSize()).toEqual({ width: 120, height: 180 });
	expect(
		saved
			.getForm()
			.getFields()
			.map((f) => f.getName()),
	).toEqual(["retained"]);
	expect(saved.getForm().getTextField("retained").getText()).toBe(
		"still editable",
	);
	const images = saved.context
		.enumerateIndirectObjects()
		.map(([, o]) => o)
		.filter(
			(o): o is PDFRawStream =>
				o instanceof PDFRawStream &&
				o.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"),
		);
	expect(images).toHaveLength(1);
	expect(Buffer.from(images[0]!.contents).equals(jpeg)).toBe(false);
	expect(
		images[0]!.dict.lookup(PDFName.of("Width"), PDFNumber).asNumber(),
	).toBe(240);
	const streams = (d: PDFDocument) => {
		const contents = d.getPage(1).node.Contents() as PDFArray;
		return contents
			.asArray()
			.map((ref) =>
				Array.from(
					decodePDFRawStream(d.context.lookup(ref) as PDFRawStream).decode(),
				),
			);
	};
	expect(streams(saved)).toEqual(streams(await PDFDocument.load(original)));
	await withPdf(output, async (pdf) => {
		const first = await pdf.getPage(1);
		expect(await first.getAnnotations()).toEqual([]);
		const text = (await first.getTextContent()).items
			.flatMap((item) => ("str" in item ? [item.str] : []))
			.join("");
		expect(text).toBe("中文");
		const second = await pdf.getPage(2);
		expect(
			(await second.getTextContent()).items.some(
				(item) => "str" in item && item.str === "KEEP",
			),
		).toBe(true);
		const canvas = createCanvas(120, 180);
		await first.render({
			canvas: canvas as unknown as HTMLCanvasElement,
			viewport: first.getViewport({ scale: 1 }),
		}).promise;
		for (const [x, y, expected] of [
			[28, 25, [0, 122, 204]],
			[93, 25, [240, 144, 48]],
			[28, 75, [240, 144, 48]],
			[47, 120, [240, 144, 48]],
		] as const) {
			const pixel = canvas.getContext("2d").getImageData(x, y, 1, 1).data;
			for (const [i, v] of expected.entries())
				expect(Math.abs(pixel[i]! - v)).toBeLessThan(8);
		}
	});
});
test("shared resource dictionaries do not retain a redacted scan on another page", async () => {
	const doc = await PDFDocument.create();
	const scan = await doc.embedJpg(
		Uint8Array.from(await createCanvas(40, 40).encode("jpeg", 90)),
	);
	const masked = doc.addPage([40, 40]);
	masked.drawImage(scan, { x: 0, y: 0, width: 40, height: 40 });
	const kept = doc.addPage([40, 40]);
	kept.node.set(PDFName.Resources, masked.node.Resources()!);
	const clean = await PDFDocument.load(await edit(await doc.save(), mask));
	const resources = clean.getPage(1).node.Resources()!;
	expect(resources.lookup(PDFName.of("XObject"), PDFDict).keys()).toHaveLength(
		0,
	);
	kept.drawImage(scan, { x: 0, y: 0, width: 40, height: 40 });
	doc.addPage([40, 40]);
	doc.addPage([40, 40]).drawImage(scan);
	const shared = await doc.save();
	await expect(edit(shared, mask)).rejects.toMatchObject({
		code: "REDACTION_SHARED_CONTENT",
		relatedPages: [2, 4],
	});
	const allMasked = await edit(
		shared,
		mask,
		{ ...mask, page: 1 },
		{ ...mask, page: 3 },
	);
	expect((await PDFDocument.load(allMasked)).getPageCount()).toBe(4);
});
test("Bun bounds a large redacted page while retaining its physical size", async () => {
	const doc = await PDFDocument.create();
	doc.addPage([40000, 1000]);
	const out = await PDFDocument.load(await edit(await doc.save(), mask));
	const image = out.context
		.enumerateIndirectObjects()
		.map(([, o]) => o)
		.find(
			(o): o is PDFRawStream =>
				o instanceof PDFRawStream &&
				o.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"),
		)!;
	const w = image.dict.lookup(PDFName.of("Width"), PDFNumber).asNumber();
	const h = image.dict.lookup(PDFName.of("Height"), PDFNumber).asNumber();
	expect(w * h).toBeLessThanOrEqual(40_000_000);
	expect(out.getPage(0).getWidth()).toBe(40000);
});
test("plans reorder, delete, merge, insert blanks and add to inherited rotation", async () => {
	const a = await PDFDocument.create(),
		b = await PDFDocument.create();
	a.catalog.Pages().set(PDFName.of("Rotate"), PDFNumber.of(90));
	a.addPage([100, 200]);
	a.addPage([110, 200]);
	a.addPage([120, 200]);
	const page = b.addPage([130, 220]);
	const field = b.getForm().createTextField("code");
	field.setText("A123");
	field.addToPage(page);
	const input = plan({
		sources: [source, { ...source, fileId: "b" }],
		pages: [
			{ ...entry, page: 2, rotate: 270 },
			{ ...entry, source: 1 },
			{ type: "blank", width: 595.28, height: 841.89 },
			{ ...entry, rotate: 90 },
		],
	});
	const output = await PDFDocument.load(
		await organizePdf([await a.save(), await b.save()], input, null),
	);
	expect(
		output.getPages().map((p) => [p.getWidth(), p.getRotation().angle]),
	).toEqual([
		[120, 0],
		[130, 0],
		[595.28, 0],
		[100, 180],
	]);
	expect(output.getForm().getTextField("code").getText()).toBe("A123");
	expect(output.getPage(1).node.Annots()?.size()).toBe(1);
});

test("merged forms keep separate names, font defaults and page links", async () => {
	async function make(size: number) {
		const d = await PDFDocument.create();
		const page = d.addPage([200, 200]);
		const other = d.addPage([200, 200]);
		const field = d.getForm().createTextField("client");
		field.setText(String(size));
		field.addToPage(page);
		const font = await d.embedFont("Helvetica");
		const original = d.catalog.AcroForm()!;
		original.set(
			PDFName.of("DR"),
			d.context.obj({ Font: { Shared: font.ref } }),
		);
		original.set(PDFName.of("DA"), PDFString.of("/Shared " + size + " Tf"));
		field.acroField.dict.delete(PDFName.of("DA"));
		page.node.addAnnot(
			d.context.register(
				d.context.obj({
					Type: "Annot",
					Subtype: "Link",
					Rect: [0, 0, 40, 20],
					Dest: [other.ref, "Fit"],
				}),
			),
		);
		return d.save({ updateFieldAppearances: false });
	}
	const out = await PDFDocument.load(
		await organizePdf(
			[await make(9), await make(12)],
			plan({
				sources: [source, source],
				pages: [
					entry,
					{ ...entry, source: 1 },
					{ ...entry, page: 1 },
					{ ...entry, page: 1, source: 1 },
				],
			}),
			null,
		),
	);
	const fonts = out.catalog
		.AcroForm()!
		.lookup(PDFName.of("DR"), PDFDict)
		.lookup(PDFName.Font, PDFDict);
	expect(fonts.keys()).toHaveLength(2);
	for (const [i, name] of ["client", "client (2)"].entries()) {
		const field = out.getForm().getTextField(name);
		const size = i === 0 ? 9 : 12;
		expect(field.getText()).toBe(String(size));
		expect(field.acroField.getDefaultAppearance()).toBe(
			fonts.keys()[i]!.toString() + " " + size + " Tf",
		);
		const link = out.getPage(i).node.Annots()!.lookup(1, PDFDict);
		expect(link.lookup(PDFName.of("Dest"), PDFArray).get(0)).toBe(
			out.getPage(i + 2).ref,
		);
	}
});

test.each(["n", "n_of_total", "chinese_n_of_total"] as const)(
	"watermark and page numbers %s follow display space at every rotation",
	async (format) => {
		const d = await PDFDocument.create();
		for (const r of [0, 90, 180, 270]) {
			const p = d.addPage([400, 300]);
			p.setCropBox(10, 20, 340, 260);
			p.setRotation(degrees(r));
		}
		const settings = plan({
			pages: d.getPageIndices().map((page) => ({ ...entry, page })),
			watermark: { text: "中文", angle: 35, fontSize: 32 },
			pageNumbers: { format, startAt: 3, position: "top-right" },
		});
		const input = await d.save();
		await expect(organizePdf([input], settings, null)).rejects.toMatchObject({
			code: "PDF_EDITING_UNAVAILABLE",
		});
		const bytes = await organizePdf([input], settings, fontBytes);
		await withPdf(bytes, async (pdf) => {
			for (let i = 0; i < 4; i++) {
				const page = await pdf.getPage(i + 1);
				const v = page.getViewport({ scale: 1 });
				const { items, styles } = await page.getTextContent();
				const text = items
					.filter((item) => "str" in item)
					.filter((item) => item.str);
				const mark = text.find((t) => t.str === "中文")!;
				const m = Util.transform(v.transform, mark.transform);
				const angle = (35 * Math.PI) / 180;
				expect(m[0]).toBeCloseTo(32 * Math.cos(angle));
				expect(m[1]).toBeCloseTo(-32 * Math.sin(angle));
				const metrics = styles[mark.fontName]!;
				const cy = 16 * (metrics.ascent + metrics.descent);
				expect(
					m[4] + (mark.width / 2) * Math.cos(angle) - cy * Math.sin(angle),
				).toBeCloseTo(v.width / 2, 0);
				expect(
					m[5] - (mark.width / 2) * Math.sin(angle) - cy * Math.cos(angle),
				).toBeCloseTo(v.height / 2, 0);
				const label =
					format === "n"
						? String(3 + i)
						: format === "n_of_total"
							? 3 + i + " / 4"
							: "第 " + (3 + i) + " 页 / 共 4 页";
				const number = text.find((t) => t.str === label)!;
				const pos = Util.transform(v.transform, number.transform);
				expect(pos[4] + number.width).toBeCloseTo(v.width - 12, 1);
				expect(pos[5]).toBeLessThan(30);
			}
		});
	},
);
test("invalid selections and ranges are rejected, split ranges are inclusive and signed inputs require consent", async () => {
	const doc = await PDFDocument.create();
	for (let i = 0; i < 4; i++) doc.addPage([200 + i, 300]);
	const bytes = await doc.save();
	for (const pages of [
		[{ ...entry, source: 1 }],
		[{ ...entry, page: 4 }],
		Array(2001).fill(entry),
		[],
	]) {
		await expect(
			organizePdf([bytes], { ...plan(), pages }, null),
		).rejects.toMatchObject({ code: "PAGE_PLAN_INVALID" });
	}
	const split = async (
		ranges: { start: number; end: number }[],
		input = bytes,
	) => {
		const widths: number[][] = [];
		for await (const output of splitPdf(input, ranges))
			widths.push(
				(await PDFDocument.load(output)).getPages().map((p) => p.getWidth()),
			);
		return widths;
	};
	expect(
		await split([
			{ start: 2, end: 3 },
			{ start: 0, end: 0 },
		]),
	).toEqual([[202, 203], [200]]);
	for (const range of [
		{ start: 1, end: 0 },
		{ start: 0, end: 4 },
	])
		await expect(split([range])).rejects.toMatchObject({
			code: "PAGE_PLAN_INVALID",
		});
	const sig = doc.context.obj({
		FT: "Sig",
		T: PDFString.of("approval"),
		V: doc.context.obj({ Type: "Sig" }),
	});
	doc.catalog
		.getOrCreateAcroForm()
		.normalizedEntries()
		.Fields.push(doc.context.register(sig));
	const signed = await doc.save();
	await expect(
		organizePdf([bytes, signed], plan({ sources: [source, source] }), null),
	).rejects.toMatchObject({ code: "PDF_SIGNED" });
	await expect(
		organizePdf([signed], plan({ acknowledgeSignatureLoss: true }), null),
	).resolves.toBeInstanceOf(Uint8Array);
	await expect(split([{ start: 0, end: 0 }], signed)).rejects.toMatchObject({
		code: "PDF_SIGNED",
	});
});

import { expect, test } from "bun:test";
import { deflateSync } from "node:zlib";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { PdfEditDocumentInput } from "@crm/db/pdf-tools-contracts";
import { createCanvas } from "@napi-rs/canvas";
import { PDFDocument, PDFDict, PDFName, PDFRawStream, degrees } from "pdf-lib";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { applyPdfEdits, pageImages, formFields } from "../src/pdf-tools/engine";
const fontBytes = await readFile(
	join(import.meta.dir, "fixtures/pdf-tools/NotoSansSC-test-subset.ttf"),
);
const edit = (
	bytes: Uint8Array,
	edits: Omit<PdfEditDocumentInput, "version">,
	font: Uint8Array | null = fontBytes,
) =>
	applyPdfEdits(
		bytes,
		{ version: 1, ...edits },
		{ fontBytes: font, maxPages: 10, acknowledgeSignatureLoss: false },
	);
const remove = (
	image: Awaited<
		ReturnType<typeof pageImages>
	>["pages"][number]["images"][number],
) => ({ ...image, kind: "removeImage" as const, id: "remove", page: 0 });
async function readPage(bytes: Uint8Array, number = 1) {
	const task = getDocument({
		data: Uint8Array.from(bytes),
		useSystemFonts: false,
	});
	try {
		const page = await (await task.promise).getPage(number);
		const viewport = page.getViewport({ scale: 1 });
		const canvas = createCanvas(viewport.width, viewport.height);
		await page.render({
			canvas: canvas as unknown as HTMLCanvasElement,
			viewport,
		}).promise;
		return {
			pixels: canvas
				.getContext("2d")
				.getImageData(0, 0, canvas.width, canvas.height).data,
			text: (await page.getTextContent()).items
				.flatMap((i) => ("str" in i ? [i.str] : []))
				.join(""),
		};
	} finally {
		await task.destroy();
	}
}
async function logoDoc() {
	const doc = await PDFDocument.create();
	const logo = createCanvas(12, 12);
	logo.getContext("2d").fillRect(0, 0, 12, 12);
	const jpeg = await logo.encode("jpeg", 85);
	const image = await doc.embedJpg(Uint8Array.from(jpeg));
	const p = doc.addPage([120, 100]);
	p.drawImage(image, { x: 0, y: 0, width: 120, height: 100 });
	p.drawText("Hello", { x: 4, y: 5, size: 10 });
	doc.addPage([50, 50]).drawText("Keep", { x: 4, y: 5, size: 10 });
	return { doc, image, jpeg };
}

test("image removal erases image bytes, keeps text and neighboring pixels, and precedes redaction", async () => {
	const { doc, jpeg } = await logoDoc();
	const bytes = await doc.save();
	const inventory = await pageImages(bytes);
	expect(await pageImages(bytes)).toEqual(inventory);
	const image = inventory.pages[0]!.images[0]!;
	expect(image).toMatchObject({
		x: 0,
		y: 0,
		width: 120,
		height: 100,
		coversPage: true,
		deletable: true,
	});
	const deletion = remove(image);
	await expect(
		edit(bytes, { elements: [{ ...deletion, x: 4 }] }),
	).rejects.toMatchObject({ code: "IMAGE_NOT_FOUND" });
	const result = await edit(bytes, { elements: [deletion] });
	expect((await readPage(result)).text).toBe("Hello");
	expect(await readPage(result, 2)).toEqual(await readPage(bytes, 2));
	const saved = await PDFDocument.load(result);
	expect(
		saved.context
			.enumerateIndirectObjects()
			.some(
				([, o]) =>
					o instanceof PDFRawStream &&
					o.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"),
			),
	).toBe(false);
	expect(Buffer.from(result).includes(jpeg)).toBe(false);
	const redacted = await edit(bytes, {
		elements: [
			deletion,
			{
				id: "mask",
				kind: "redact",
				page: 0,
				x: 5,
				y: 6,
				width: 10,
				height: 10,
				color: "#000000",
			},
		],
	});
	const { pixels, text } = await readPage(redacted);
	expect(text).toBe("");
	expect(pixels[(10 * 120 + 10) * 4]).toBeLessThan(10);
	expect(pixels[(60 * 120 + 60) * 4]).toBeGreaterThan(245);
});

test("shared XObjects and reused nested forms cannot be removed", async () => {
	const { doc, image } = await logoDoc();
	doc.getPage(1).drawImage(image);
	const bytes = await doc.save();
	const shared = (await pageImages(bytes)).pages[0]!.images[0]!;
	expect(shared).toMatchObject({ deletable: false, reason: "shared" });
	await expect(
		edit(bytes, { elements: [remove(shared)] }),
	).rejects.toMatchObject({ code: "IMAGE_SHARED_CONTENT" });
});

async function nested(repeat: boolean) {
	const doc = await PDFDocument.create();
	const page = doc.addPage([200, 150]);
	page.setCropBox(10, 20, 150, 100);
	page.setRotation(degrees(90));
	const jpg = await createCanvas(1, 1).encode("jpeg", 85);
	const image = await doc.embedJpg(Uint8Array.from(jpg));
	const form = doc.context.flateStream("q 10 0 0 5 1 2 cm /Pic Do Q", {
		Type: "XObject",
		Subtype: "Form",
		BBox: [0, 0, 50, 50],
		Matrix: [2, 0, 0, 2, 3, 4],
		Resources: { XObject: { Pic: image.ref } },
	});
	page.node.set(
		PDFName.Resources,
		doc.context.obj({ XObject: { F: doc.context.register(form) } }),
	);
	page.node.set(
		PDFName.Contents,
		doc.context.obj(
			["q 1 0 0 1 10 20 cm", "/F Do Q" + (repeat ? " /F Do" : "")].map((s) =>
				doc.context.register(doc.context.flateStream(s)),
			),
		),
	);
	return doc.save();
}
test("nested transforms span content streams, rotate into crop coordinates and honor form reuse", async () => {
	const bytes = await nested(false);
	const image = (await pageImages(bytes)).pages[0]!.images[0]!;
	expect(image).toMatchObject({
		x: 8,
		y: 5,
		width: 10,
		height: 20,
		deletable: true,
		coversPage: false,
	});
	expect(
		(await pageImages(await edit(bytes, { elements: [remove(image)] })))
			.pages[0]!.images,
	).toEqual([]);
	const shared = await nested(true);
	const images = (await pageImages(shared)).pages[0]!.images;
	expect(images).toHaveLength(2);
	expect(images.every((i) => i.reason === "nested" && !i.deletable)).toBe(true);
	await expect(
		edit(shared, { elements: [remove(images[0]!)] }),
	).rejects.toMatchObject({ code: "IMAGE_SHARED_CONTENT" });
});

test("inline data containing EI, comments, escaped strings and compound operands are not operators", async () => {
	const doc = await PDFDocument.create();
	const page = doc.addPage([100, 100]);
	const content =
		"% BI ID xx EI\n/Tag << /Text (nested (q) \\) BI) /A [<4549> (/Pic Do)] >> BDC EMC\nq 20 0 0 10 2 4 cm BI /W 5 /H 1 /CS /G /BPC 8 ID  EI X EI Q\n";
	page.node.set(
		PDFName.Contents,
		doc.context.register(doc.context.flateStream(content)),
	);
	const bytes = await doc.save();
	const images = (await pageImages(bytes)).pages[0]!.images;
	expect(images).toHaveLength(1);
	expect(images[0]).toMatchObject({
		x: 2,
		y: 86,
		width: 20,
		height: 10,
		deletable: true,
	});
	const edited = await edit(bytes, { elements: [remove(images[0]!)] });
	expect((await pageImages(edited)).pages[0]!.images).toEqual([]);
});

test("filtered inline images are removed through their encoded end markers", async () => {
	const jpeg = await createCanvas(1, 1).encode("jpeg", 75);
	for (const [filter, encoded] of [
		["DCT", jpeg],
		["Fl", deflateSync(Buffer.from([42]))],
		["RL", Buffer.from([0, 42, 128])],
	] as const) {
		const doc = await PDFDocument.create(),
			page = doc.addPage([30, 30]);
		page.node.set(
			PDFName.Contents,
			doc.context.register(
				doc.context.flateStream(
					Buffer.concat([
						Buffer.from(
							"q 30 0 0 30 0 0 cm BI /W 1 /H 1 /CS /G /BPC 8 /F /" +
								filter +
								" ID ",
						),
						encoded,
						Buffer.from(" EI Q"),
					]),
				),
			),
		);
		const bytes = await doc.save(),
			image = (await pageImages(bytes)).pages[0]!.images[0]!;
		expect(image).toMatchObject({ coversPage: true, deletable: true });
		const edited = await edit(bytes, { elements: [remove(image)] });
		expect((await pageImages(edited)).pages[0]!.images).toEqual([]);
	}
});

async function acroForm() {
	const doc = await PDFDocument.create(),
		page = doc.addPage([380, 260]),
		form = doc.getForm();
	const text = form.createTextField("name");
	text.setMaxLength(6);
	text.enableRequired();
	text.addToPage(page, { x: 10, y: 215, width: 150, height: 30 });
	const check = form.createCheckBox("check");
	check.addToPage(page, { x: 10, y: 10 });
	const radio = form.createRadioGroup("radio");
	radio.addOptionToPage("A", page, { x: 40, y: 10 });
	radio.addOptionToPage("B", page, { x: 60, y: 10 });
	const dropdown = form.createDropdown("menu");
	dropdown.addOptions(["one", "two"]);
	dropdown.addToPage(page, { x: 10, y: 120, width: 90, height: 20 });
	const list = form.createOptionList("list");
	list.enableMultiselect();
	list.addOptions(["a", "b"]);
	list.addToPage(page, { x: 120, y: 70, width: 70, height: 40 });
	const readonly = form.createTextField("locked");
	readonly.enableReadOnly();
	return doc;
}

test("form values, widget locations and Chinese appearances survive filling and flattening", async () => {
	const bytes = await (await acroForm()).save();
	const query = await formFields(bytes);
	expect(query.supported).toBe(true);
	expect(
		query.fields.find((f) => f.type === "radio")?.widgets.map((w) => w.option),
	).toEqual(["A", "B"]);
	expect(query.fields.find((f) => f.name === "name")).toMatchObject({
		type: "text",
		required: true,
		maxLength: 6,
		widgets: [{ page: 0, x: 9.5, y: 14.5, width: 151, height: 31 }],
	});
	const formValues = {
		name: "中文",
		check: true,
		radio: "B",
		menu: "two",
		list: ["a", "b"],
	};
	const filled = await edit(bytes, { formValues });
	expect(
		Object.fromEntries(
			(await formFields(filled)).fields.map((f) => [f.name, f.value]),
		),
	).toMatchObject(formValues);
	const flattened = await edit(filled, { flattenForm: true });
	expect(await formFields(flattened)).toMatchObject({
		supported: false,
		reason: "none",
		fields: [],
	});
	expect((await readPage(flattened)).text).toContain("中文");
	const live = await readPage(filled),
		flat = await readPage(flattened);
	let ink = 0;
	for (let y = 17; y < 42; y++)
		for (let x = 12; x < 140; x++) {
			const i = (380 * y + x) * 4;
			if (live.pixels[i]! < 128 && flat.pixels[i]! < 128) ink++;
		}
	expect(ink).toBeGreaterThan(15);
});

test("form validation rejects wrong types, options, readonly, length, line breaks and XFA", async () => {
	const doc = await acroForm(),
		bytes = await doc.save();
	const invalidValues: NonNullable<PdfEditDocumentInput["formValues"]>[] = [
		{ name: "1234567" },
		{ name: "a\nb" },
		{ locked: "x" },
		{ check: "true" },
		{ radio: "other" },
		{ menu: ["one"] },
		{ list: ["invalid"] },
		{ missing: "x" },
	];
	for (const values of invalidValues) {
		await expect(edit(bytes, { formValues: values })).rejects.toMatchObject({
			code: "FORM_VALUE_INVALID",
		});
	}
	await expect(
		edit(bytes, { formValues: { name: "中文" } }, null),
	).rejects.toMatchObject({ code: "PDF_EDITING_UNAVAILABLE" });
	expect(
		(
			await formFields(
				await edit(bytes, { formValues: { name: "Latin" } }, null),
			)
		).fields.find((f) => f.name === "name")?.value,
	).toBe("Latin");
	doc.catalog
		.lookup(PDFName.of("AcroForm"), PDFDict)
		.set(PDFName.of("XFA"), doc.context.obj([]));
	const xfa = await doc.save({ updateFieldAppearances: false });
	expect(await formFields(xfa)).toEqual({
		supported: false,
		reason: "xfa",
		fields: [],
	});
	await expect(edit(xfa, { flattenForm: true })).rejects.toMatchObject({
		code: "FORM_UNSUPPORTED",
	});
});

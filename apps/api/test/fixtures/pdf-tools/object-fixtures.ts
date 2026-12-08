import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PDFDocument, PDFName, StandardFonts, degrees, rgb } from "pdf-lib";
import { embedTextFont } from "../../../src/pdf-tools/engine/font";

export const objectFont = () =>
	readFile(join(import.meta.dir, "NotoSansSC-test-subset.ttf"));
export async function scanFixture(
	rotations = [0, 0, 0],
	shared = false,
	fullPage = false,
) {
	const doc = await PDFDocument.create();
	const width = 1458,
		height = 2061,
		scan = Buffer.alloc(width * height, 236);
	for (const [y, w] of [
		[120, 800],
		[168, 960],
		[320, 670],
		[373, 770],
	] as const) {
		for (let row = y; row < y + 19; row++)
			for (let x = 110; x < 110 + w; x++)
				if (x % 29 < 23) scan[row * width + x] = 25;
	}
	if (fullPage) {
		for (let row = 1880; row < 1910; row++)
			scan.fill(128, row * width + 700, row * width + 1360);
	}
	const ad = Buffer.alloc(271 * 100, 185);
	for (let y = 22; y < 72; y++)
		for (let x = 34; x < 231; x++) ad[y * 271 + x] = x % 18 < 11 ? 100 : 185;
	const image = (data: Buffer, w: number, h: number) =>
		doc.context.register(
			doc.context.flateStream(data, {
				Type: "XObject",
				Subtype: "Image",
				Width: w,
				Height: h,
				ColorSpace: "DeviceGray",
				BitsPerComponent: 8,
			}),
		);
	const first = image(scan, width, height);
	for (const [i, rotation] of rotations.entries()) {
		const page = doc.addPage([595, 842]);
		page.setRotation(degrees(rotation));
		scan[0] = 235 - i;
		page.node.setXObject(
			PDFName.of("Scan"),
			shared || i === 0 ? first : image(scan, width, height),
		);
		page.node.setXObject(PDFName.of("Ad"), image(ad, 271, 100));
		page.node.addContentStream(
			doc.context.register(
				doc.context.flateStream(
					(fullPage ? "q 595 0 0 842 0 0" : "q 525 0 0 742 0 100") +
						" cm /Scan Do Q\nq 271 0 0 100 324 0 cm /Ad Do Q",
				),
			),
		);
	}
	return doc.save();
}
export async function textFixture(rotations = [0, 90, 180, 270]) {
	const doc = await PDFDocument.create(),
		china = (await embedTextFont(doc, await objectFont(), "中文测试")).font;
	const latin = await doc.embedFont(StandardFonts.Helvetica);
	for (const rotation of rotations) {
		const page = doc.addPage([420, 580]);
		page.setRotation(degrees(rotation));
		page.drawText("First paragraph", {
			x: 36,
			y: 480,
			size: 18,
			font: latin,
			color: rgb(0.2, 0.4, 0.6),
		});
		page.drawText("中文测试", { x: 36, y: 435, size: 16, font: china });
		page.drawText("Keep this paragraph", {
			x: 70,
			y: 315,
			size: 12,
			font: latin,
		});
	}
	return doc.save();
}

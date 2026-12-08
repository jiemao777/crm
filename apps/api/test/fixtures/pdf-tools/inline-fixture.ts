import { createCanvas } from "@napi-rs/canvas";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

export async function inlineFixture() {
	const doc = await PDFDocument.create();
	const font = await doc.embedFont(StandardFonts.Helvetica);
	const real = doc.addPage([540, 620]);
	real.drawText("Invoice reference number", {
		font,
		size: 22,
		x: 54,
		y: 480,
		color: rgb(0.1, 0.25, 0.48),
	});
	real.drawText("Keep this paragraph", { font, size: 14, x: 54, y: 416 });
	const scan = createCanvas(1080, 1240);
	const context = scan.getContext("2d");
	context.fillStyle = "#eeefed";
	context.fillRect(0, 0, 1080, 1240);
	context.font = "44px Arial";
	context.fillStyle = "#171717";
	context.fillText("INVOICE 12345", 108, 280);
	const image = await doc.embedPng(scan.toBuffer("image/png"));
	doc
		.addPage([540, 620])
		.drawImage(image, { x: 0, y: 0, width: 540, height: 620 });
	return doc.save();
}

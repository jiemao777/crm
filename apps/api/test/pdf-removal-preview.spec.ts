import { expect, test } from "bun:test";
import { PNG } from "pngjs";
import type { ObjectBox, PdfRemoval } from "@crm/db/pdf-tools-contracts";
import { pageImages, pageObjects } from "../src/pdf-tools/engine";
import {
	RemovalPreviews,
	renderRemovalPreview,
} from "../src/pdf-tools/removal-previews";
import { scanFixture, textFixture } from "./fixtures/pdf-tools/object-fixtures";

function png(url: string | null) {
	if (!url?.startsWith("data:image/png;base64,"))
		throw Error("Missing PNG preview");
	return PNG.sync.read(Buffer.from(url.split(",")[1]!, "base64"));
}

function pixel(image: PNG, x: number, y: number) {
	return image.data[(Math.floor(y * 2) * image.width + Math.floor(x * 2)) * 4]!;
}

function darkest(image: PNG, box: ObjectBox) {
	let value = 255;
	for (let y = box.y; y < box.y + box.height; y += 0.5)
		for (let x = box.x; x < box.x + box.width; x += 0.5)
			value = Math.min(value, pixel(image, x, y));
	return value;
}

test("all three previews reveal the grey scan and its stripe underneath the ad", async () => {
	const bytes = await scanFixture([0, 0, 0], false, true);
	const { pages } = await pageImages(bytes);
	for (const { page, images } of pages) {
		const ad = images[1]!;
		const preview = png(
			await renderRemovalPreview(bytes, page, [
				{ ...ad, id: "ad", kind: "removeImage", page },
			]),
		);
		expect(pixel(preview, 340, 750)).toBe(236);
		expect(pixel(preview, 400, 772)).toBe(128);
	}
}, 30_000);

test("scanned ink disappears while the ad or the underlying scan follows the pending set and restoring it", async () => {
	const bytes = await scanFixture([0], false, true);
	const objects = await pageObjects(bytes, 0);
	const line = objects.find((o) => o.kind === "scan" && o.y < 100);
	const ad = (await pageImages(bytes)).pages[0]!.images[1]!;
	if (line?.kind !== "scan") throw Error("Missing scan line");
	const remove: PdfRemoval = { ...ad, page: 0, kind: "removeImage", id: "ad" };
	const erase: PdfRemoval = { ...line, id: "line", kind: "eraseRegion" };
	const cache = new RemovalPreviews();
	const imageOnly = png(await cache.get("file", "hash", 0, [remove], bytes));
	expect(darkest(imageOnly, line)).toBeLessThan(100);
	const both = png(await cache.get("file", "hash", 0, [remove, erase], bytes));
	expect(darkest(both, line)).toBe(236);
	expect(pixel(both, 340, 750)).toBe(236);
	const restored = png(await cache.get("file", "hash", 0, [erase], bytes));
	expect(darkest(restored, line)).toBe(236);
	expect(pixel(restored, 340, 750)).toBe(185);
}, 30_000);

test("removing a text block leaves the other paragraph visible", async () => {
	const bytes = await textFixture([0]);
	const blocks = (await pageObjects(bytes, 0)).filter((o) => o.kind === "text");
	const first = blocks.find((b) => b.text === "First paragraph")!;
	const keep = blocks.find((b) => b.text === "Keep this paragraph")!;
	const image = png(
		await renderRemovalPreview(bytes, 0, [{ ...first, kind: "removeText" }]),
	);
	expect(darkest(image, first)).toBe(255);
	expect(darkest(image, keep)).toBeLessThan(128);
}, 15_000);

test("preview deadline and edit count limit return the fallback", async () => {
	const bytes = await scanFixture([0]);
	const ad = (await pageImages(bytes)).pages[0]!.images[1]!;
	const edit: PdfRemoval = { ...ad, id: "ad", kind: "removeImage", page: 0 };
	expect(await renderRemovalPreview(bytes, 0, [edit], 1)).toBeNull();
	expect(
		await new RemovalPreviews().get(
			"file",
			"hash",
			0,
			Array(101).fill(edit),
			bytes,
		),
	).toBeNull();
});

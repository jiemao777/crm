import { inflateSync } from "node:zlib";
import {
	PDF_OBJECT_MAX_PIXELS,
	type ObjectBox,
} from "@crm/db/pdf-tools-contracts";
import jpeg from "jpeg-js";
import {
	PDFName,
	PDFNumber,
	PDFDocument,
	PDFObjectCopier,
	type PDFRawStream,
} from "pdf-lib";
import { getRenderer, rendererOptions } from "./redact";
import { PdfToolError } from "./errors";
import { enclosingBox } from "./geometry";
import type { Drawing } from "./page-images";

import { scanLayout, type Raster } from "./scan-layout";

const name = PDFName.of;
export function rasterPixels(image?: PDFRawStream) {
	return image
		? Number(image.dict.get(name("Width"))) *
				Number(image.dict.get(name("Height")))
		: 0;
}
async function decodeImage(
	image: PDFRawStream,
	width: number,
	height: number,
): Promise<Raster | undefined> {
	const runtime = await getRenderer();
	if (!runtime) return;
	const copy = await PDFDocument.create(),
		page = copy.addPage([width, height]);
	const stream = PDFObjectCopier.for(image.dict.context, copy.context).copy(
		image,
	);
	page.node.setXObject(name("Scan"), copy.context.register(stream));
	page.node.addContentStream(
		copy.context.register(
			copy.context.flateStream(
				"q " + width + " 0 0 " + height + " 0 0 cm /Scan Do Q",
			),
		),
	);
	const task = runtime.pdfjs.getDocument(rendererOptions(await copy.save()));
	const canvas = runtime.createCanvas(width, height);
	try {
		const page = await (await task.promise).getPage(1);
		await page.render({
			canvas: canvas as unknown as HTMLCanvasElement,
			viewport: page.getViewport({ scale: 1 }),
		}).promise;
		const rgba = canvas.getContext("2d").getImageData(0, 0, width, height).data,
			data = new Uint8Array(width * height * 3);
		for (let i = 0, j = 0; i < rgba.length; i += 4) {
			data[j++] = rgba[i]!;
			data[j++] = rgba[i + 1]!;
			data[j++] = rgba[i + 2]!;
		}
		return { width, height, channels: 3, data };
	} finally {
		canvas.width = canvas.height = 1;
		await task.destroy();
	}
}
async function readRaster(image?: PDFRawStream): Promise<Raster | undefined> {
	if (!image) return;
	const dict = image.dict;
	const width = dict.lookupMaybe(name("Width"), PDFNumber)?.asNumber() ?? 0;
	const height = dict.lookupMaybe(name("Height"), PDFNumber)?.asNumber() ?? 0;
	if (
		!(width > 0 && height > 0 && Number.isSafeInteger(width * height)) ||
		width * height > PDF_OBJECT_MAX_PIXELS
	)
		return;
	if (
		[
			"SMaskInData",
			"SMask",
			"Mask",
			"ImageMask",
			"Alternates",
			"Metadata",
		].some((k) => dict.has(name(k)))
	)
		return;
	const color = String(dict.lookup(name("ColorSpace")));
	const channels = color === "/DeviceRGB" ? 3 : color === "/DeviceGray" ? 1 : 0;
	if (!channels && color.startsWith("/") && color !== "/DeviceCMYK") return;
	if (
		!channels ||
		String(dict.lookup(name("BitsPerComponent"))) !== "8" ||
		dict.has(name("Decode")) ||
		dict.has(name("DecodeParms"))
	)
		return decodeImage(image, width, height);
	const filter = String(dict.lookup(name("Filter")));
	if (filter === "/DCTDecode") {
		const decoded = jpeg.decode(image.contents, {
			useTArray: true,
			formatAsRGBA: false,
			maxResolutionInMP: PDF_OBJECT_MAX_PIXELS / 1e6,
			maxMemoryUsageInMB: 256,
		});
		if (decoded.width !== width || decoded.height !== height) return;
		return { width, height, channels: 3, data: decoded.data };
	}
	if (filter !== "/FlateDecode" && filter !== "undefined")
		return decodeImage(image, width, height);
	const length = width * height * channels;
	const data =
		filter === "/FlateDecode"
			? inflateSync(image.contents, { maxOutputLength: length })
			: Uint8Array.from(image.contents);
	if (data.length === length) return { width, height, channels, data };
}

type Component = {
	left: number;
	top: number;
	right: number;
	bottom: number;
	parent?: Component;
};
function root(node: Component) {
	while (node.parent) {
		if (node.parent.parent) node.parent = node.parent.parent;
		node = node.parent;
	}
	return node;
}
export function inkLines(image: Raster): ObjectBox[] {
	const step = Math.max(
		1,
		Math.ceil(Math.max(image.width, image.height) / 2000),
	);
	const w = Math.ceil(image.width / step),
		h = Math.ceil(image.height / step);
	const gray = new Uint8Array(w * h);
	const hist = new Uint32Array(256);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			const i = (y * step * image.width + x * step) * image.channels;
			const g =
				image.channels === 1
					? image.data[i]!
					: (77 * image.data[i]! +
							150 * image.data[i + 1]! +
							29 * image.data[i + 2]!) >>
						8;
			gray[y * w + x] = g;
			hist[g] = hist[g]! + 1;
		}
	let background = 255,
		count = 0;
	while (background > 0 && (count += hist[background]!) < gray.length / 4)
		background--;
	const threshold = background - 36;
	const gap = Math.max(3, Math.round(w / 90));
	type Run = { start: number; end: number; component: Component };
	let previous: Run[] = [];
	const lines: ObjectBox[] = [];
	for (let y = 0; y <= h; y++) {
		const runs: Run[] = [];
		let cursor = 0;
		for (let x = 0; y < h && x < w; ) {
			if (gray[y * w + x]! > threshold) {
				x++;
				continue;
			}
			const start = x;
			let end = x++;
			while (x < w && x - end <= gap) {
				if (gray[y * w + x]! <= threshold) end = x;
				x++;
			}
			let component: Component = { left: start, right: end, top: y, bottom: y };
			while (cursor < previous.length && previous[cursor]!.end + 1 < start)
				cursor++;
			for (
				let j = cursor;
				j < previous.length && previous[j]!.start <= end + 1;
				j++
			) {
				const adjacent = root(previous[j]!.component);
				if (adjacent === component) continue;
				component.left = Math.min(component.left, adjacent.left);
				component.right = Math.max(component.right, adjacent.right);
				component.top = Math.min(component.top, adjacent.top);
				adjacent.parent = component;
			}
			runs.push({ start, end, component });
		}
		for (const c of new Set(previous.map((r) => root(r.component)))) {
			if (
				c.bottom === y ||
				c.right - c.left < 4 ||
				c.bottom - c.top < 1 ||
				c.bottom - c.top > h / 5 ||
				c.right - c.left < (c.bottom - c.top) * 0.65
			)
				continue;
			const left = Math.max(0, (c.left - 1) * step),
				top = Math.max(0, (c.top - 1) * step);
			lines.push({
				x: left,
				y: top,
				width: Math.min(image.width, (c.right + 2) * step) - left,
				height: Math.min(image.height, (c.bottom + 2) * step) - top,
			});
			if (lines.length > 2000) throw new PdfToolError("OBJECT_LIMIT");
		}
		previous = runs;
	}
	return lines;
}

function axes(d: Drawing) {
	const [bottom, right, , top] = d.points;
	return {
		top: top!,
		ux: right!.x - bottom!.x,
		uy: right!.y - bottom!.y,
		vx: bottom!.x - top!.x,
		vy: bottom!.y - top!.y,
	};
}
function lineInk(image: Raster, box: ObjectBox) {
	const pixels: Array<{ light: number; rgb: number }> = [];
	const step = Math.max(
		1,
		Math.ceil(Math.sqrt((box.width * box.height) / 512)),
	);
	for (let y = box.y; y < box.y + box.height; y += step)
		for (let x = box.x; x < box.x + box.width; x += step) {
			const i = (y * image.width + x) * image.channels;
			const r = image.data[i]!,
				g = image.channels === 1 ? r : image.data[i + 1]!,
				b = image.channels === 1 ? r : image.data[i + 2]!;
			pixels.push({
				light: r * 77 + g * 150 + b * 29,
				rgb: (r << 16) | (g << 8) | b,
			});
		}
	pixels.sort((a, b) => a.light - b.light);
	return (
		"#" +
		(pixels[Math.floor(pixels.length * 0.08)]?.rgb ?? 0)
			.toString(16)
			.padStart(6, "0")
	);
}
export async function pixelRegions(
	d: Drawing,
	raster?: Raster,
	mode: "auto" | "fallback" | "legacy" = "auto",
) {
	const { ux, uy, vx, vy, top } = axes(d);
	if (
		Math.abs(ux * uy) > 1e-5 ||
		Math.abs(vx * vy) > 1e-5 ||
		Math.abs(ux * vy - uy * vx) < 1e-6
	)
		return [];
	const image = raster ?? (await readRaster(d.target));
	if (!image) return [];
	const regions =
		mode === "legacy"
			? inkLines(image).map((b) => ({ ...b, regionType: "line" as const }))
			: await scanLayout(
					image,
					mode === "fallback" ? async () => null : undefined,
				);
	return regions.map((r) => {
		const point = (x: number, y: number) => ({
			x: top.x + (ux * x) / image.width + (vx * y) / image.height,
			y: top.y + (uy * x) / image.width + (vy * y) / image.height,
		});
		return {
			pixels: r,
			color: r.regionType === "line" ? lineInk(image, r) : undefined,
			angle: (Math.atan2(uy, ux) * 180) / Math.PI,
			regionType: r.regionType,
			box: enclosingBox([
				point(r.x, r.y),
				point(r.x + r.width, r.y + r.height),
			]),
		};
	});
}

export async function scanLineCrop(drawing: Drawing, box: ObjectBox) {
	const raster = await readRaster(drawing.target);
	if (!raster) return null;
	const found = (await pixelRegions(drawing, raster)).find(
		(r) =>
			r.regionType === "line" &&
			(["x", "y", "width", "height"] as const).every(
				(k) => Math.abs(r.box[k] - box[k]) < 0.01,
			),
	);
	if (!found) return null;
	const rect = found.pixels;
	const scale = Math.min(
		1,
		4096 / rect.width,
		512 / rect.height,
		Math.sqrt(1_000_000 / (rect.width * rect.height)),
	);
	const width = Math.max(1, Math.floor(rect.width * scale)),
		height = Math.max(1, Math.floor(rect.height * scale));
	const gray = Buffer.alloc(width * height);
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			const sx = Math.min(
					raster.width - 1,
					Math.floor(rect.x + ((x + 0.5) * rect.width) / width),
				),
				sy = Math.min(
					raster.height - 1,
					Math.floor(rect.y + ((y + 0.5) * rect.height) / height),
				);
			const i = (sy * raster.width + sx) * raster.channels;
			gray[y * width + x] =
				raster.channels === 1
					? raster.data[i]!
					: (77 * raster.data[i]! +
							150 * raster.data[i + 1]! +
							29 * raster.data[i + 2]!) >>
						8;
		}
	return { gray, width, height };
}
export async function erasePixels(
	doc: PDFDocument,
	drawing: Drawing,
	boxes: ObjectBox[],
) {
	if (drawing.reason) throw new PdfToolError("IMAGE_SHARED_CONTENT");
	const target = drawing.target;
	const raster = await readRaster(target);
	const ref = target && doc.context.getObjectRef(target);
	if (!target || !ref || !raster) throw new PdfToolError("OBJECT_CHANGED");
	const regions = await pixelRegions(drawing, raster);
	let compatibility: typeof regions | undefined;
	const matches = (box: ObjectBox, b: ObjectBox) =>
		(["x", "y", "width", "height"] as const).every(
			(k) => Math.abs(box[k] - b[k]) < 0.01,
		);
	const verified = [];
	const { width, height, channels, data } = raster;
	for (const box of boxes) {
		let r = regions.find(({ box: b }) => matches(box, b))?.pixels;
		if (!r) {
			compatibility ??= [
				...(await pixelRegions(drawing, raster, "fallback")),
				...(await pixelRegions(drawing, raster, "legacy")),
			];
			r = compatibility.find(({ box: b }) => matches(box, b))?.pixels;
		}
		if (!r) throw new PdfToolError("OBJECT_CHANGED");
		verified.push(r);
	}
	for (const r of verified) {
		for (let c = 0; c < channels; c++) {
			const samples: number[] = [];
			const sample = (x: number, y: number) => {
				if (x >= 0 && x < width && y >= 0 && y < height)
					samples.push(data[(y * width + x) * channels + c]!);
			};
			for (let x = r.x; x < r.x + r.width; x++) {
				sample(x, r.y - 1);
				sample(x, r.y + r.height);
			}
			for (let y = r.y; y < r.y + r.height; y++) {
				sample(r.x - 1, y);
				sample(r.x + r.width, y);
			}
			samples.sort((a, b) => a - b);
			const fill = samples[Math.floor(samples.length / 2)] ?? 255;
			for (let y = r.y; y < r.y + r.height; y++)
				for (let x = r.x; x < r.x + r.width; x++)
					data[(y * width + x) * channels + c] = fill;
		}
	}
	const replacement = doc.context.flateStream(data);
	for (const [k, v] of target.dict.entries())
		if (
			![
				"/Filter",
				"/Length",
				"/DL",
				"/ColorSpace",
				"/Decode",
				"/DecodeParms",
				"/BitsPerComponent",
			].includes(k.toString())
		)
			replacement.dict.set(k, v);
	replacement.dict.set(name("BitsPerComponent"), PDFNumber.of(8));
	replacement.dict.set(
		name("ColorSpace"),
		name(channels === 1 ? "DeviceGray" : "DeviceRGB"),
	);
	doc.context.assign(ref, replacement);
}

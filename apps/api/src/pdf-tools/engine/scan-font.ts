import type { ObjectBox } from "@crm/db/pdf-tools-contracts";
import type { Raster } from "./scan-layout";

function quantile(hist: Uint32Array, fraction: number) {
	let target = Math.max(
		1,
		Math.ceil(hist.reduce((a, b) => a + b, 0) * fraction),
	);
	for (let i = 0; i < hist.length; i++) if ((target -= hist[i]!) <= 0) return i;
	return 0;
}

function strokeWidth(hist: Uint32Array) {
	const total = hist.reduce((a, b) => a + b, 0),
		start = total * 0.15,
		end = total * 0.5;
	let sum = 0,
		offset = 0;
	for (let i = 1; i < hist.length && offset < end; i++) {
		const next = offset + hist[i]!;
		sum += i * Math.max(0, Math.min(next, end) - Math.max(offset, start));
		offset = next;
	}
	return total ? sum / (end - start) : 0;
}

export function scanFont(image: Raster, box: ObjectBox, pixelScale: number) {
	const left = Math.max(0, Math.floor(box.x)),
		top = Math.max(0, Math.floor(box.y));
	const width = Math.min(2048, image.width - left, Math.ceil(box.width)),
		height = Math.min(512, image.height - top, Math.ceil(box.height));
	const gray = new Uint8Array(width * height),
		levels = new Uint32Array(256);
	const pixel = (x: number, y: number) =>
		((top + y) * image.width + left + x) * image.channels;
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			const i = pixel(x, y),
				r = image.data[i]!;
			const lum =
				image.channels === 1
					? r
					: (77 * r + 150 * image.data[i + 1]! + 29 * image.data[i + 2]!) >> 8;
			gray[y * width + x] = lum;
			levels[lum]!++;
		}
	const paper = quantile(levels, 0.85);
	const dark = levels.findIndex((count) => count > 0);
	const threshold = (dark + paper) / 2;
	const horizontal = new Uint32Array(width + 1),
		vertical = new Uint32Array(height + 1);
	const widths = new Uint32Array(width + 1),
		heights = new Uint32Array(height + 1);
	const columns = new Uint16Array(width);
	const colors = new Map<
		number,
		{ count: number; r: number; g: number; b: number }
	>();
	for (let y = 0; y < height; y++) {
		let run = 0;
		for (let x = 0; x <= width; x++) {
			if (x < width && gray[y * width + x]! < threshold) {
				run++;
				const i = pixel(x, y),
					r = image.data[i]!,
					g = image.channels === 1 ? r : image.data[i + 1]!,
					b = image.channels === 1 ? r : image.data[i + 2]!;
				const bucket = (r >> 4) * 256 + (g >> 4) * 16 + (b >> 4);
				const bin = colors.get(bucket) ?? { count: 0, r: 0, g: 0, b: 0 };
				bin.count++;
				bin.r += r;
				bin.g += g;
				bin.b += b;
				colors.set(bucket, bin);
			} else if (run) {
				horizontal[run]!++;
				run = 0;
			}
		}
	}
	let glyphWidth = 0,
		minY = height,
		maxY = -1;
	for (let x = 0; x <= width; x++) {
		let run = 0;
		for (let y = 0; x < width && y <= height; y++) {
			if (y < height && gray[y * width + x]! < threshold) {
				run++;
				columns[x]!++;
				minY = Math.min(minY, y);
				maxY = Math.max(maxY, y);
			} else if (run) {
				vertical[run]!++;
				run = 0;
			}
		}
		if (columns[x]) glyphWidth++;
		else if (glyphWidth) {
			widths[glyphWidth]!++;
			heights[maxY - minY + 1]!++;
			glyphWidth = 0;
			minY = height;
			maxY = -1;
		}
	}
	const inkHeight = quantile(heights, 0.8) || height;
	const latin = quantile(widths, 0.5) < inkHeight * 0.78;
	const stem = quantile(horizontal, 0.5);
	const serif = strokeWidth(vertical) < strokeWidth(horizontal) * 0.7;
	const size = inkHeight / (latin ? (serif ? 0.66 : 0.7) : 0.92);
	const main = [...colors.values()].sort((a, b) => b.count - a.count)[0];
	const color = main
		? "#" +
			[main.r, main.g, main.b]
				.map((channel) =>
					Math.round(channel / main.count)
						.toString(16)
						.padStart(2, "0"),
				)
				.join("")
		: "#000000";
	return {
		fontFamily: serif ? ("serif" as const) : ("sans" as const),
		bold: stem / size > (latin ? 0.103 : 0.091),
		fontSize: Math.max(4, Math.min(144, size * pixelScale)),
		color,
	};
}

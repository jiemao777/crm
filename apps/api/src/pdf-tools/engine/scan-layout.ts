import type { ObjectBox } from "@crm/db/pdf-tools-contracts";
import { PdfToolError } from "./errors";
import { layoutBoxes } from "../pdf-layout-bridge";

export type Raster = {
	width: number;
	height: number;
	channels: number;
	data: Uint8Array;
};
type Region = ObjectBox & { regionType: "line" | "stamp" | "graphic" };
type Divider = { x: number; top: number; bottom: number };
const right = (b: ObjectBox) => b.x + b.width;
const bottom = (b: ObjectBox) => b.y + b.height;
function union(a: ObjectBox, b: ObjectBox) {
	const x = Math.min(a.x, b.x),
		y = Math.min(a.y, b.y);
	return {
		x,
		y,
		width: Math.max(right(a), right(b)) - x,
		height: Math.max(bottom(a), bottom(b)) - y,
	};
}

function groupRegions(parts: Region[], gap: number) {
	const groups: Region[] = [];
	for (const part of parts) {
		let box = part;
		for (let i = groups.length - 1; i >= 0; i--) {
			const g = groups[i]!;
			if (
				box.x > right(g) + gap ||
				g.x > right(box) + gap ||
				box.y > bottom(g) + gap ||
				g.y > bottom(box) + gap
			)
				continue;
			box = { ...union(g, box), regionType: part.regionType };
			groups.splice(i, 1);
		}
		groups.push(box);
	}
	return groups;
}

function components(mask: Uint8Array, w: number, h: number, minimum: number) {
	const boxes: ObjectBox[] = [],
		queue = new Int32Array(mask.length);
	for (let i = 0; i < mask.length; i++) {
		if (!mask[i]) continue;
		let head = 0,
			tail = 1,
			left = w,
			top = h,
			lastX = 0,
			lastY = 0;
		queue[0] = i;
		mask[i] = 0;
		while (head < tail) {
			const pos = queue[head++]!,
				y = Math.floor(pos / w),
				x = pos - w * y;
			left = Math.min(left, x);
			top = Math.min(top, y);
			lastX = Math.max(lastX, x);
			lastY = Math.max(lastY, y);
			for (let yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++)
				for (let xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
					const j = yy * w + xx;
					if (mask[j]) {
						queue[tail++] = j;
						mask[j] = 0;
					}
				}
		}
		if (tail >= minimum)
			boxes.push({
				x: left,
				y: top,
				width: lastX - left + 1,
				height: lastY - top + 1,
			});
		if (boxes.length > 20000) throw new PdfToolError("OBJECT_LIMIT");
	}
	return boxes;
}

export function mergeLines(
	candidates: ObjectBox[],
	dividers: Divider[],
	gapFactor = 1.45,
) {
	const lines: ObjectBox[] = [];
	for (const box of [...candidates].sort((a, b) => a.x - b.x || a.y - b.y)) {
		let closest = -1,
			best = Infinity;
		for (let i = 0; i < lines.length; i++) {
			const line = lines[i]!,
				overlap = Math.min(bottom(box), bottom(line)) - Math.max(box.y, line.y);
			const height = Math.max(line.height, box.height),
				gap = box.x - right(line);
			if (
				overlap < Math.min(line.height, box.height) * 0.5 ||
				Math.abs(box.y + box.height / 2 - line.y - line.height / 2) >
					0.47 * height ||
				gap > height * gapFactor ||
				gap >= best
			)
				continue;
			const mid = Math.max(box.y, line.y) + overlap / 2;
			if (
				dividers.some(
					(d) =>
						d.top <= mid &&
						d.bottom >= mid &&
						d.x >= right(line) - 2 &&
						d.x <= box.x + 2,
				)
			)
				continue;
			closest = i;
			best = gap;
		}
		if (closest < 0) lines.push(box);
		else lines[closest] = union(lines[closest]!, box);
	}
	return lines.sort((a, b) => a.y - b.y || a.x - b.x);
}

function cleanRules(gray: Uint8Array, w: number, h: number, threshold: number) {
	const erased = new Uint8Array(gray.length),
		dividers: Divider[] = [];
	function scan(vertical: boolean) {
		const n = vertical ? h : w,
			lanes = vertical ? w : h,
			stride = vertical ? w : 1;
		const min = Math.max(20, Math.round((vertical ? h : w) * 0.035));
		for (let lane = 0; lane < lanes; lane++) {
			const base = vertical ? lane : lane * w;
			let start = -1,
				last = -1;
			for (let k = 0; k <= n + 2; k++) {
				if (k < n && gray[base + k * stride]! <= threshold) {
					if (start < 0) start = k;
					last = k;
				} else if (start >= 0 && k - last > 2) {
					const across = vertical ? 1 : w,
						margin = Math.max(2, Math.round(lanes / 320));
					const thin = (j: number) =>
						lane < margin ||
						lane + margin >= lanes ||
						gray[base + j * stride - margin * across]! > threshold ||
						gray[base + j * stride + margin * across]! > threshold;
					if (
						last - start + 1 >= min &&
						(thin(Math.floor((start + last) / 2)) ||
							thin(Math.floor((start * 3 + last) / 4)) ||
							thin(Math.floor((start + last * 3) / 4)))
					) {
						if (vertical) dividers.push({ x: lane, top: start, bottom: last });
						for (let j = start; j <= last; j++) erased[base + j * stride] = 1;
					}
					start = -1;
				}
			}
		}
	}
	scan(false);
	scan(true);
	for (let i = 0; i < gray.length; i++) if (erased[i]) gray[i] = 255;
	return dividers;
}

export function prepareScan(image: Raster) {
	const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
	const w = Math.max(1, Math.round(image.width * scale)),
		h = Math.max(1, Math.round(image.height * scale));
	const gray = new Uint8Array(w * h),
		hist = new Uint32Array(256);
	const tile = Math.max(4, Math.round(Math.min(w, h) / 100)),
		cols = Math.ceil(w / tile),
		rows = Math.ceil(h / tile);
	const colors = new Uint16Array(cols * rows),
		saturated = new Uint8Array(w * h);
	for (let y = 0; y < h; y++) {
		const row = Math.floor(((y + 0.5) * image.height) / h) * image.width;
		for (let x = 0; x < w; x++) {
			const i =
				(row + Math.floor(((x + 0.5) * image.width) / w)) * image.channels;
			const r = image.data[i]!,
				g = image.channels === 1 ? r : image.data[i + 1]!,
				b = image.channels === 1 ? r : image.data[i + 2]!;
			const color =
				(r > Math.max(b, g) + 65 && r > 130) ||
				(b > Math.max(r, g) + 75 && b > 160);
			const value = (77 * r + 150 * g + 29 * b) >> 8;
			gray[y * w + x] = value;
			hist[value] = (hist[value] ?? 0) + 1;
			if (color) {
				saturated[y * w + x] = 1;
				const cell = Math.floor(y / tile) * cols + Math.floor(x / tile);
				colors[cell] = colors[cell]! + 1;
			}
		}
	}
	const fragments = components(
		Uint8Array.from(colors, (n) =>
			Number(n >= Math.max(3, tile * tile * 0.043)),
		),
		cols,
		rows,
		3,
	)
		.map((b) => ({
			x: b.x * tile,
			y: b.y * tile,
			width: Math.min(w, right(b) * tile) - b.x * tile,
			height: Math.min(h, bottom(b) * tile) - b.y * tile,
			regionType: "stamp" as const,
		}))
		.filter((b) => Math.min(b.width, b.height) >= tile * 2);
	const stamps = groupRegions(fragments, tile * 2);
	for (const s of stamps)
		for (let y = s.y; y < bottom(s); y++)
			for (let x = s.x; x < right(s); x++) {
				const i = y * w + x;
				if (saturated[i]) gray[i] = 255;
			}
	let bg = 255,
		count = 0;
	while (bg > 0 && (count += hist[bg]!) < gray.length / 4) bg--;
	const threshold = Math.max(0, bg - 23);
	const graphics = graphicRegions(gray, w, h, threshold);
	const dividers = cleanRules(gray, w, h, Math.min(190, threshold));
	return { w, h, gray, threshold, dividers, stamps, graphics };
}

function inkComponents(
	gray: Uint8Array,
	w: number,
	h: number,
	threshold: number,
) {
	const mask = new Uint8Array(gray.length),
		gap = Math.max(2, Math.round(w / 260));
	for (let y = 0; y < h; y++) {
		let last = -gap - 2;
		for (let x = 0; x < w; x++) {
			const i = y * w + x;
			if (gray[i]! > threshold) continue;
			mask[i] = 1;
			if (x - last <= gap) mask.fill(1, y * w + last, i);
			last = x;
		}
	}
	return components(mask, w, h, 4).filter((b) => b.height >= 2 && b.width >= 2);
}

function separateFields(
	box: ObjectBox,
	gray: Uint8Array,
	w: number,
	h: number,
	threshold: number,
) {
	const left = Math.max(0, Math.floor(box.x)),
		top = Math.max(0, Math.floor(box.y));
	const end = Math.min(w, Math.ceil(right(box))),
		base = Math.min(h, Math.ceil(bottom(box)));
	const columns = new Uint16Array(end - left);
	let first = base,
		last = top;
	for (let y = top; y < base; y++)
		for (let x = left; x < end; x++) {
			if (gray[y * w + x]! > Math.min(192, threshold)) continue;
			columns[x - left] = columns[x - left]! + 1;
			first = Math.min(first, y);
			last = Math.max(last, y);
		}
	const minGap = Math.max(5, (last - first + 1) * 0.91);
	const spans: ObjectBox[] = [];
	let previous = -1,
		start = box.x;
	for (let x = left; x < end; x++) {
		if (columns[x - left]! < 2) continue;
		if (previous >= 0 && x - previous - 1 >= minGap && previous - start >= 3) {
			spans.push({ ...box, x: start, width: previous + 2 - start });
			start = x - 1;
		}
		previous = x;
	}
	spans.push({ ...box, x: start, width: right(box) - start });
	return spans;
}

function graphicRegions(
	gray: Uint8Array,
	w: number,
	h: number,
	threshold: number,
) {
	const tile = Math.max(2, Math.round(Math.min(w, h) / 300)),
		cols = Math.ceil(w / tile),
		rows = Math.ceil(h / tile);
	const occupied = new Uint8Array(cols * rows);
	for (let y = 0; y < h; y++)
		for (let x = 0; x < w; x++) {
			if (gray[y * w + x]! <= threshold)
				occupied[Math.floor(y / tile) * cols + Math.floor(x / tile)] = 1;
		}
	const candidates = components(occupied, cols, rows, 12).flatMap((b) => {
		const x = b.x * tile,
			y = b.y * tile,
			width = Math.min(w, right(b) * tile) - x,
			height = Math.min(h, bottom(b) * tile) - y;
		if (
			height < Math.max(20, h * 0.043) ||
			width < height * 0.53 ||
			width > height * 3.5
		)
			return [];
		let dark = 0;
		for (let j = y; j < y + height; j++)
			for (let i = x; i < x + width; i++)
				if (gray[j * w + i]! <= threshold) dark++;
		return dark >= width * height * 0.24
			? [{ x, y, width, height, regionType: "graphic" as const }]
			: [];
	});
	return groupRegions(candidates, tile * 2);
}

export async function scanLayout(image: Raster, detect = layoutBoxes) {
	const { w, h, gray, threshold, dividers, stamps, graphics } =
		prepareScan(image);
	const decorations = [...stamps, ...graphics];
	const overlapsGraphic = (b: ObjectBox) =>
		graphics.some(
			(g) =>
				Math.max(0, Math.min(right(g), right(b)) - Math.max(g.x, b.x)) *
					Math.max(0, Math.min(bottom(g), bottom(b)) - Math.max(g.y, b.y)) >
				b.width * b.height * 0.65,
		);
	const detected = await detect(gray, w, h);
	const candidates = (
		detected ??
		inkComponents(gray, w, h, threshold).filter(
			(b) => b.width >= 3 && b.height <= h / 9,
		)
	).filter((b) => !overlapsGraphic(b));
	if (candidates.length > 5000) throw new PdfToolError("OBJECT_LIMIT");
	const split = candidates.flatMap((b) => {
		const mid = b.y + b.height / 2;
		const borders = dividers
			.filter(
				(d) =>
					d.top <= mid &&
					mid <= d.bottom &&
					d.x > b.x + 2 &&
					d.x < right(b) - 2,
			)
			.map((d) => d.x)
			.sort((a, b) => a - b);
		const cells: ObjectBox[] = [];
		let left = b.x;
		for (const end of [...borders, right(b)]) {
			if (end - left >= 3) cells.push({ ...b, x: left, width: end - left });
			left = end + 1;
		}
		return cells;
	});
	const lines = mergeLines(
		detected
			? split.flatMap((b) => separateFields(b, gray, w, h, threshold))
			: split,
		dividers,
		detected ? 0.42 : 1.45,
	).map((b) => ({ ...b, regionType: "line" as const }));
	const regions: Region[] = [...lines, ...decorations];
	return regions.map((b) => {
		const x = Math.max(0, Math.floor((b.x * image.width) / w)),
			y = Math.max(0, Math.floor((b.y * image.height) / h));
		return {
			...b,
			x,
			y,
			width: Math.min(image.width, Math.ceil((right(b) * image.width) / w)) - x,
			height:
				Math.min(image.height, Math.ceil((bottom(b) * image.height) / h)) - y,
		};
	});
}

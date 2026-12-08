import { expect, test } from "bun:test";
import {
	mergeLines,
	prepareScan,
	scanLayout,
} from "../src/pdf-tools/engine/scan-layout";
import { layoutBoxes } from "../src/pdf-tools/pdf-layout-bridge";

const rect = (x: number, y: number, width: number, height: number) => ({
	x,
	y,
	width,
	height,
});
test("merge punctuation and spaces on a baseline but respect rows and cell dividers", () => {
	const boxes = [
		rect(10, 10, 16, 12),
		rect(33, 16, 3, 5),
		rect(40, 10, 15, 12),
		rect(60, 10, 10, 12),
		rect(10, 30, 14, 10),
	];
	expect(mergeLines(boxes, [{ x: 58, top: 0, bottom: 24 }])).toEqual([
		rect(10, 10, 45, 12),
		boxes[3]!,
		boxes[4]!,
	]);
});
test("light text on both sides of ruled cells survives, fragmented red ink is one stamp", async () => {
	const width = 420,
		height = 300,
		data = new Uint8Array(width * height * 3).fill(250);
	function paint(
		x: number,
		y: number,
		w: number,
		h: number,
		r: number,
		g = r,
		b = r,
	) {
		for (let j = y; j < y + h; j++)
			for (let i = x; i < x + w; i++) data.set([r, g, b], (j * width + i) * 3);
	}
	paint(10, 44, 180, 2, 35);
	paint(90, 16, 2, 76, 35);
	for (const x of [58, 70, 79, 96, 106, 118]) paint(x, 49, 5, 11, 200);
	for (let x = 230; x <= 265; x += 6) {
		paint(x, 110, 4, 4, 208, 40, 42);
		paint(x, 140, 4, 4, 208, 40, 42);
	}
	paint(230, 112, 3, 30, 208, 40, 42);
	paint(266, 112, 3, 30, 208, 40, 42);
	const source = { width, height, data, channels: 3 };
	const clean = prepareScan(source);
	expect(clean.gray[44 * width + 22]).toBe(255);
	expect(clean.gray[50 * width + 90]).toBe(255);
	const regions = await scanLayout(source, async () => null);
	expect(regions.filter((r) => r.regionType === "line")).toHaveLength(2);
	expect(regions.filter((r) => r.regionType === "stamp")).toHaveLength(1);
	expect(regions.some((r) => r.x < 90 && r.x + r.width > 92)).toBe(false);
});

test("a missing or unreachable agent falls back without a network exception", async () => {
	const secret = process.env.AGENT_BRIDGE_SECRET,
		url = process.env.AGENT_URL;
	try {
		delete process.env.AGENT_BRIDGE_SECRET;
		const blank = new Uint8Array(120 * 80).fill(255);
		expect(await layoutBoxes(blank, 120, 80)).toBeNull();
		process.env.AGENT_URL = "http://127.0.0.1:1";
		process.env.AGENT_BRIDGE_SECRET = "fixture";
		expect(
			await scanLayout({ width: 120, height: 80, channels: 1, data: blank }),
		).toEqual([]);
	} finally {
		if (secret === undefined) delete process.env.AGENT_BRIDGE_SECRET;
		else process.env.AGENT_BRIDGE_SECRET = secret;
		if (url === undefined) delete process.env.AGENT_URL;
		else process.env.AGENT_URL = url;
	}
});

test("a monochrome code with separate finder patterns remains a single graphic", async () => {
	const width = 400,
		height = 360,
		data = new Uint8Array(width * height).fill(255);
	const module = (x: number, y: number) => {
		for (let j = 0; j < 3; j++)
			data.fill(
				20,
				(34 + y * 3 + j) * width + 40 + x * 3,
				(34 + y * 3 + j) * width + 43 + x * 3,
			);
	};
	for (let y = 0; y < 21; y++)
		for (let x = 0; x < 21; x++) {
			const dx = x >= 14 ? x - 14 : x,
				dy = y >= 14 ? y - 14 : y;
			const finder = dx < 7 && dy < 7 && !(x >= 14 && y >= 14);
			if (
				finder
					? dx === 0 ||
						dy === 0 ||
						dx === 6 ||
						dy === 6 ||
						(dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4)
					: (x + y * 3) % 4 < 2
			)
				module(x, y);
		}
	const regions = await scanLayout(
		{ width, height, data, channels: 1 },
		async () => null,
	);
	expect(regions).toHaveLength(1);
	expect(regions[0]).toMatchObject({ regionType: "graphic", x: 40, y: 34 });
	expect(regions[0]!.width).toBeGreaterThanOrEqual(63);
});

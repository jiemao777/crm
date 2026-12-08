import type { PdfEditElement } from "@crm/db/pdf-tools-contracts";
import { PDFName, PDFNumber, type PDFPage } from "pdf-lib";

type Box = [number, number, number, number];
export type Matrix = [number, number, number, number, number, number];

function bounds({
	x,
	y,
	width,
	height,
}: ReturnType<PDFPage["getMediaBox"]>): Box {
	return [
		Math.min(x, x + width),
		Math.min(y, y + height),
		Math.max(x, x + width),
		Math.max(y, y + height),
	];
}

function displayToUserMatrix(
	[x0, y0, x1, y1]: Box,
	rotation: number,
	unit: number,
): Matrix {
	const scale = 1 / unit;
	switch (rotation) {
		case 90:
			return [0, scale, -scale, 0, x1, y0];
		case 180:
			return [-scale, 0, 0, -scale, x1, y1];
		case 270:
			return [0, -scale, scale, 0, x0, y1];
		default:
			return [scale, 0, 0, scale, x0, y0];
	}
}

export function pageGeometry(page: PDFPage) {
	const media = bounds(page.getMediaBox());
	const crop = bounds(page.getCropBox());
	const box: Box = [
		Math.max(media[0], crop[0]),
		Math.max(media[1], crop[1]),
		Math.min(media[2], crop[2]),
		Math.min(media[3], crop[3]),
	];
	const rotation =
		(((Math.round(page.getRotation().angle / 90) * 90) % 360) + 360) % 360;
	const userUnit =
		page.node.lookupMaybe(PDFName.of("UserUnit"), PDFNumber)?.asNumber() ?? 1;
	const unit = userUnit > 0 ? userUnit : 1;
	const w = (box[2] - box[0]) * unit;
	const h = (box[3] - box[1]) * unit;
	return {
		width: rotation % 180 ? h : w,
		height: rotation % 180 ? w : h,
		matrix: displayToUserMatrix(box, rotation, unit),
	};
}

export function intersectsPage(
	element: PdfEditElement,
	width: number,
	height: number,
) {
	if (width <= 0 || height <= 0) return false;
	if (element.kind === "seal" && element.rotation !== 0) {
		const angle = (element.rotation * Math.PI) / 180;
		const cos = Math.cos(angle),
			sin = Math.sin(angle);
		const dx = element.x + element.width / 2 - width / 2;
		const dy = element.y + element.height / 2 - height / 2;
		const axes = [
			[1, 0],
			[0, 1],
			[cos, sin],
			[-sin, cos],
		] as const;
		return axes.every(([ax, ay]) => {
			const centers = Math.abs(dx * ax + dy * ay);
			const pageRadius = (width * Math.abs(ax) + height * Math.abs(ay)) / 2;
			const sealRadius =
				(element.width * Math.abs(ax * cos + ay * sin) +
					element.height * Math.abs(-ax * sin + ay * cos)) /
				2;
			return centers < pageRadius + sealRadius;
		});
	}
	if (element.kind !== "line") {
		return (
			element.x < width &&
			element.y < height &&
			element.x + element.width > 0 &&
			element.y + element.height > 0
		);
	}
	let enter = 0;
	let leave = 1;
	for (const [start, end, limit] of [
		[element.x1, element.x2, width],
		[element.y1, element.y2, height],
	] as const) {
		const delta = end - start;
		if (delta === 0) {
			if (start < 0 || start > limit) return false;
		} else {
			const a = -start / delta;
			const b = (limit - start) / delta;
			enter = Math.max(enter, Math.min(a, b));
			leave = Math.min(leave, Math.max(a, b));
		}
	}
	return enter <= leave;
}
export function displayPoint(
	page: ReturnType<typeof pageGeometry>,
	x: number,
	y: number,
) {
	const [a, b, c, d, e, f] = page.matrix;
	const det = a * d - b * c;
	return {
		x: (d * (x - e) - c * (y - f)) / det,
		y: page.height - (a * (y - f) - b * (x - e)) / det,
	};
}

export function enclosingBox(points: { x: number; y: number }[]) {
	const xs = points.map((p) => p.x),
		ys = points.map((p) => p.y);
	const x = Math.min(...xs),
		y = Math.min(...ys);
	return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

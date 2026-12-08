import type { PdfEditElement } from "@crm/db/pdf-tools-contracts";

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Box = Point & Size;
export type Handle = "move" | "nw" | "ne" | "sw" | "se" | "start" | "end";

export function clamp(value: number, min: number, max: number) {
	return Math.max(min, Math.min(value, max));
}

export function screenToDisplay(
	client: Point,
	origin: Point,
	scale: number,
): Point {
	return { x: (client.x - origin.x) / scale, y: (client.y - origin.y) / scale };
}

export function screenSize(viewport: Size, scale: number): Size {
	return { width: viewport.width * scale, height: viewport.height * scale };
}

export function elementBox(element: PdfEditElement): Box {
	if (element.kind !== "line") return element;
	return {
		x: Math.min(element.x1, element.x2),
		y: Math.min(element.y1, element.y2),
		width: Math.abs(element.x2 - element.x1),
		height: Math.abs(element.y2 - element.y1),
	};
}

export function fitBox(origin: Point, size: Size, page: Size): Box {
	const width = Math.min(size.width, page.width);
	const height = Math.min(size.height, page.height);
	return {
		width,
		height,
		x: clamp(origin.x, 0, page.width - width),
		y: clamp(origin.y, 0, page.height - height),
	};
}

export function transformElement(
	element: PdfEditElement,
	handle: Handle,
	delta: Point,
	page: Size,
): PdfEditElement {
	const box = elementBox(element);
	if (handle === "move") {
		const position = fitBox(
			{ x: box.x + delta.x, y: box.y + delta.y },
			box,
			page,
		);
		if (element.kind !== "line") return { ...element, ...position };
		const dx = position.x - box.x;
		const dy = position.y - box.y;
		return {
			...element,
			x1: clamp(element.x1 + dx, 0, page.width),
			x2: clamp(element.x2 + dx, 0, page.width),
			y1: clamp(element.y1 + dy, 0, page.height),
			y2: clamp(element.y2 + dy, 0, page.height),
		};
	}
	if (element.kind === "line") {
		if (handle === "start")
			return {
				...element,
				x1: clamp(element.x1 + delta.x, 0, page.width),
				y1: clamp(element.y1 + delta.y, 0, page.height),
			};
		if (handle === "end")
			return {
				...element,
				x2: clamp(element.x2 + delta.x, 0, page.width),
				y2: clamp(element.y2 + delta.y, 0, page.height),
			};
		return element;
	}
	const right = box.x + box.width;
	const bottom = box.y + box.height;
	const minWidth = Math.min(1, box.width, page.width);
	const minHeight = Math.min(1, box.height, page.height);
	const west = handle.endsWith("w");
	const north = handle.startsWith("n");
	const x = west ? clamp(box.x + delta.x, 0, right - minWidth) : box.x;
	const y = north ? clamp(box.y + delta.y, 0, bottom - minHeight) : box.y;
	return {
		...element,
		x,
		y,
		width:
			(west ? right : clamp(right + delta.x, x + minWidth, page.width)) - x,
		height:
			(north ? bottom : clamp(bottom + delta.y, y + minHeight, page.height)) -
			y,
	};
}

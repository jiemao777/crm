import { expect, test } from "bun:test";
import {
	PDF_EDIT_MAX_ELEMENTS,
	PDF_EDIT_MAX_IMAGE_BYTES,
	PDF_TOOL_ERROR_CODES,
	pdfEditDocument,
	type PdfEditElement,
} from "@crm/db/pdf-tools-contracts";
import {
	createElement,
	dateText,
	editorReducer,
	editorState,
	imageBytes,
	serializeEdits,
	redactedPages,
	type Tool,
} from "../components/pdf-editor/editor-state";
import {
	screenSize,
	screenToDisplay,
	transformElement,
} from "../components/pdf-editor/geometry";
import {
	imageDimensions,
	inkBounds,
} from "../components/pdf-editor/image-asset";
import {
	pdfToolErrorMessage,
	sharedRedactionPages,
} from "../components/pdf-editor/pdf-tool-errors";

const size = { width: 300, height: 240 };
const origin = { x: 20, y: 40 };
const text: PdfEditElement = {
	...origin,
	id: "note",
	page: 0,
	kind: "text",
	width: 100,
	height: 48,
	text: "甲\r\n乙",
	fontSize: 16,
	lineHeight: 1.25,
	color: "#000000",
	align: "left",
};
const line: PdfEditElement = {
	id: "line",
	page: 1,
	kind: "line",
	x1: 280,
	y1: 10,
	x2: 10,
	y2: 200,
	color: "#000000",
	strokeWidth: 2,
};

test("fit and manual zoom use the pdf.js display viewport, including a nonzero screen origin", () => {
	for (const [width, height] of [
		[612, 792],
		[792, 612],
	] as const) {
		for (const scale of [0.5, 1, 1.75, 1024 / width]) {
			const screen = screenSize({ width, height }, scale);
			expect(screen.width).toBeCloseTo(width * scale);
			expect(screen.height).toBeCloseTo(height * scale);
			const point = screenToDisplay(
				{ x: screen.width + 12, y: screen.height - 37 },
				{ x: 12, y: -37 },
				scale,
			);
			expect(point.x).toBeCloseTo(width);
			expect(point.y).toBeCloseTo(height);
		}
	}
});

test("one gesture is one undo step and new edits discard the redo branch", () => {
	const base = editorState([line]);
	const added = editorReducer(base, { type: "add", element: text });
	const movedText = transformElement(text, "move", { x: 400, y: -100 }, size);
	expect(movedText).toMatchObject({ x: 200, y: 0, width: 100, height: 48 });
	const moved = editorReducer(added, { type: "replace", element: movedText });
	const resizedText = transformElement(
		movedText,
		"nw",
		{ x: -40, y: 100 },
		size,
	);
	expect(resizedText).toMatchObject({ x: 160, y: 47, width: 140, height: 1 });
	const resized = editorReducer(moved, {
		type: "replace",
		element: resizedText,
	});
	const removed = editorReducer(resized, { type: "remove", id: text.id });
	expect(removed.elements).toEqual([line]);
	let current = removed;
	for (const snapshot of [resized, moved, added, base]) {
		current = editorReducer(current, { type: "undo" });
		expect(current.elements).toBe(snapshot.elements);
	}
	for (const snapshot of [added, moved, resized, removed]) {
		current = editorReducer(current, { type: "redo" });
		expect(current.elements).toBe(snapshot.elements);
	}
	const fork = editorReducer(editorReducer(removed, { type: "undo" }), {
		type: "remove",
		id: line.id,
	});
	expect(editorReducer(fork, { type: "redo" })).toBe(fork);
	expect(text).toMatchObject(origin);
});

test("line moves preserve direction and length, endpoints clamp independently", () => {
	const moved = transformElement(line, "move", { x: 60, y: -60 }, size);
	expect(moved).toMatchObject({ x1: 300, x2: 30, y1: 0, y2: 190 });
	const start = transformElement(moved, "start", { x: -400, y: 400 }, size);
	expect(start).toMatchObject({ x1: 0, y1: 240, x2: 30, y2: 190 });
	expect(
		transformElement(start, "end", { x: 400, y: -400 }, size),
	).toMatchObject({ x1: 0, y1: 240, x2: 300, y2: 0 });
});

test("all insertion tools serialize in drawing order and dates use local calendar fields", () => {
	const tools: Exclude<Tool, "select">[] = [
		"text",
		"date",
		"check",
		"cross",
		"image",
		"signature",
		"whiteout",
		"redact",
		"highlight",
		"rectangle",
		"line",
	];
	const date = new Date(2026, 11, 7);
	expect(dateText(date, false)).toBe("2026年12月7日");
	expect(dateText(date, true)).toBe("2026-12-07");
	const asset = {
		width: 2000,
		height: 1000,
		dataUrl: "data:image/png;base64,AA==",
	};
	const elements = tools.map(
		(tool) =>
			createElement(
				tool,
				1,
				{ x: 400, y: 400 },
				size,
				dateText(date, false),
				asset,
			)!,
	);
	expect(elements[1]).toMatchObject({ kind: "text", text: "2026年12月7日" });
	expect(elements[5]).toMatchObject({
		kind: "image",
		role: "signature",
		width: 180,
		height: 90,
	});
	const edits = serializeEdits(elements);
	expect(pdfEditDocument.parse(JSON.parse(JSON.stringify(edits)))).toEqual({
		version: 1,
		flattenForm: false,
		elements,
	});
	expect(serializeEdits([])).toBeNull();
	expect(serializeEdits([{ ...text, text: "" }])).toBeNull();
	expect(
		serializeEdits(Array(PDF_EDIT_MAX_ELEMENTS + 1).fill(text)),
	).toBeNull();
});

test("image size calculation preserves aspect ratio and checks decoded byte limits", () => {
	expect(imageDimensions(4000, 1000)).toEqual({ width: 2000, height: 500 });
	expect(imageDimensions(1000, 4000)).toEqual({ width: 500, height: 2000 });
	expect(imageDimensions(1, 10000)).toEqual({ width: 1, height: 2000 });
	expect(imageDimensions(12, 30)).toEqual({ width: 12, height: 30 });
	expect(imageBytes("data:image/png;base64,AAA=")).toBe(2);
	const image = (bytes: number): PdfEditElement => ({
		...origin,
		...size,
		id: "pic",
		page: 0,
		kind: "image",
		role: "picture",
		dataUrl: "data:image/png;base64," + Buffer.alloc(bytes).toString("base64"),
	});
	const max = image(PDF_EDIT_MAX_IMAGE_BYTES);
	expect(serializeEdits([max])).not.toBeNull();
	expect(serializeEdits([image(PDF_EDIT_MAX_IMAGE_BYTES + 1)])).toBeNull();
	expect(serializeEdits([max, max, max, max, image(1)])).toBeNull();
});

test("signature crop includes faint edge pixels and rejects a blank drawing", () => {
	const pixels = new Uint8ClampedArray(8 * 4 * 4);
	expect(inkBounds(pixels, 8, 4)).toBeNull();
	pixels[(8 + 2) * 4 + 3] = 1;
	pixels[(16 + 6) * 4 + 3] = 255;
	expect(inkBounds(pixels, 8, 4)).toEqual({ x: 2, y: 1, width: 5, height: 2 });
});

test("涂抹确认只列出受影响的页码，按阅读顺序去重并从一开始", () => {
	const redact = (page: number) =>
		createElement("redact", page, origin, size, "")!;
	expect(redact(0)).toMatchObject({ kind: "redact", color: "#ffffff" });
	expect(redactedPages([text, line])).toEqual([]);
	expect(
		redactedPages([redact(10), text, redact(2), redact(0), redact(2)]),
	).toEqual([1, 3, 11]);
});

test("保存载荷保留涂抹的白色默认值以及用户选择的颜色", () => {
	const mask = createElement("redact", 0, origin, size, "")!;
	if (mask.kind !== "redact") throw new Error("expected redaction");
	const edits = serializeEdits([
		mask,
		{ ...mask, id: "custom", color: "#c5d8ee" },
	]);
	expect(edits?.elements).toMatchObject([
		{ kind: "redact", color: "#ffffff" },
		{ kind: "redact", color: "#c5d8ee" },
	]);
});

test("共用内容的提示只列出服务端提供的有效页码", () => {
	const error = new Error("REDACTION_SHARED_CONTENT");
	expect(sharedRedactionPages(error)).toEqual([]);
	expect(
		sharedRedactionPages(
			Object.assign(error, { data: { relatedPages: [2, 4, -1, "5"] } }),
		),
	).toEqual([2, 4]);
	expect(pdfToolErrorMessage("REDACTION_SHARED_CONTENT")).toContain(
		"请同时涂抹那些页面",
	);
});

test("every stable PDF tool error has a distinct Chinese message", () => {
	const messages = PDF_TOOL_ERROR_CODES.map((code) =>
		pdfToolErrorMessage(code),
	);
	expect(new Set(messages).size).toBe(PDF_TOOL_ERROR_CODES.length);
	for (const message of messages) expect(message).toMatch(/[\u3400-\u9fff]/);
});

test("seals retain only the library reference and placement when resized and serialized", () => {
	const page = { width: 180, height: 240 };
	const element = createElement(
		"seal",
		0,
		{ x: 30, y: 40 },
		page,
		"",
		undefined,
		{ id: "official", name: "合同章", width: 100, height: 50 },
	);
	expect(element).toMatchObject({
		kind: "seal",
		sealId: "official",
		width: 120,
		height: 60,
	});
	if (!element || element.kind !== "seal") throw new Error("印章创建失败");
	const resized = transformElement(
		{ ...element, rotation: 35, opacity: 0.5 },
		"se",
		{ x: 10, y: 10 },
		page,
	);
	const saved = serializeEdits([resized]);
	expect(saved?.elements[0]).toMatchObject({
		kind: "seal",
		sealId: "official",
		width: 130,
		height: 70,
		rotation: 35,
		opacity: 0.5,
	});
	expect(saved?.elements[0]).not.toHaveProperty("dataUrl");
});

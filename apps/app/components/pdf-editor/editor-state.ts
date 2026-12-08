import {
	PDF_EDIT_MAX_ELEMENTS,
	PDF_EDIT_MAX_IMAGE_BYTES,
	PDF_EDIT_MAX_TOTAL_IMAGE_BYTES,
	pdfEditDocument,
	type PdfEditElement,
	type PdfEditDocumentInput,
} from "@crm/db/pdf-tools-contracts";
import { fitBox, type Point, type Size } from "./geometry";

export type Tool =
	| Exclude<PdfEditElement["kind"], "eraseRegion" | "moveImage" | "removeText">
	| "select"
	| "date"
	| "signature";
export type SealAsset = Size & { id: string; name: string };
export type ImageAsset = Size & { dataUrl: string };
export type EditorAction =
	| { type: "add" | "replace"; element: PdfEditElement }
	| { type: "remove"; id: string }
	| { type: "restore"; elements: PdfEditElement[] }
	| { type: "undo" | "redo" };

export function editorState(elements: PdfEditElement[]) {
	return {
		elements,
		past: [] as PdfEditElement[][],
		future: [] as PdfEditElement[][],
	};
}

export function editorReducer(
	state: ReturnType<typeof editorState>,
	action: EditorAction,
): ReturnType<typeof editorState> {
	let elements: PdfEditElement[];
	switch (action.type) {
		case "undo": {
			const previous = state.past.at(-1);
			return previous
				? {
						elements: previous,
						past: state.past.slice(0, -1),
						future: [...state.future, state.elements],
					}
				: state;
		}
		case "redo": {
			const next = state.future.at(-1);
			return next
				? {
						elements: next,
						past: [...state.past, state.elements],
						future: state.future.slice(0, -1),
					}
				: state;
		}
		case "restore":
			elements = action.elements;
			break;
		case "add":
			if (state.elements.length >= PDF_EDIT_MAX_ELEMENTS) return state;
			elements = [...state.elements, action.element];
			break;
		case "replace":
			if (
				!state.elements.some(
					(item) => item.id === action.element.id && item !== action.element,
				)
			)
				return state;
			elements = state.elements.map((item) =>
				item.id === action.element.id ? action.element : item,
			);
			break;
		case "remove":
			elements = state.elements.filter((item) => item.id !== action.id);
			if (elements.length === state.elements.length) return state;
			break;
	}
	return {
		elements,
		past: [...state.past.slice(-99), state.elements],
		future: [],
	};
}

export function imageBytes(dataUrl: string) {
	const start = dataUrl.indexOf(",") + 1;
	const padding = dataUrl.endsWith("==") ? 2 : dataUrl.endsWith("=") ? 1 : 0;
	return ((dataUrl.length - start) * 3) / 4 - padding;
}

export function imagesFit(elements: PdfEditElement[]) {
	let total = 0;
	for (const element of elements) {
		if (element.kind !== "image") continue;
		const bytes = imageBytes(element.dataUrl);
		total += bytes;
		if (
			bytes > PDF_EDIT_MAX_IMAGE_BYTES ||
			total > PDF_EDIT_MAX_TOTAL_IMAGE_BYTES
		)
			return false;
	}
	return true;
}

export function serializeEdits(
	elements: PdfEditElement[],
	form: Pick<PdfEditDocumentInput, "formValues" | "flattenForm"> = {},
) {
	if (!imagesFit(elements)) return null;
	const result = pdfEditDocument.safeParse({ version: 1, elements, ...form });
	return result.success ? result.data : null;
}

export function redactedPages(elements: PdfEditElement[]) {
	return [
		...new Set(
			elements.filter((el) => el.kind === "redact").map((el) => el.page + 1),
		),
	].sort((a, b) => a - b);
}

export function dateText(date: Date, iso: boolean) {
	const year = date.getFullYear();
	const month = date.getMonth() + 1;
	const day = date.getDate();
	return iso
		? [year, String(month).padStart(2, "0"), String(day).padStart(2, "0")].join(
				"-",
			)
		: `${year}年${month}月${day}日`;
}

export function elementId() {
	return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
		byte.toString(16).padStart(2, "0"),
	).join("");
}

export function createElement(
	tool: Exclude<Tool, "select">,
	page: number,
	position: Point,
	size: Size,
	text: string,
	asset?: ImageAsset,
	seal?: SealAsset,
): PdfEditElement | null {
	const id = elementId();
	const color = "#171717";
	const stroke = { color, strokeWidth: 1.5 };
	const box = (width: number, height: number) => ({
		id,
		page,
		...fitBox(position, { width, height }, size),
	});
	switch (tool) {
		case "seal": {
			if (!seal) return null;
			const scale = Math.min(
				120 / Math.max(seal.width, seal.height),
				size.width / seal.width,
				size.height / seal.height,
			);
			return {
				...box(seal.width * scale, seal.height * scale),
				kind: "seal",
				sealId: seal.id,
				rotation: 0,
				opacity: 1,
			};
		}
		case "removeImage":
			return null;
		case "text":
		case "date":
			return {
				...box(160, 36),
				kind: "text",
				text,
				fontSize: 16,
				color,
				lineHeight: 1.25,
				align: "left",
			};
		case "check":
		case "cross":
			return { ...box(24, 24), kind: tool, ...stroke };
		case "line": {
			const b = box(96, 1);
			return {
				id,
				page,
				kind: tool,
				x1: b.x,
				y1: b.y,
				x2: b.x + b.width,
				y2: b.y,
				...stroke,
			};
		}
		case "image":
		case "signature": {
			if (!asset) return null;
			const scale = Math.min(
				1,
				180 / asset.width,
				size.width / asset.width,
				size.height / asset.height,
			);
			return {
				...box(asset.width * scale, asset.height * scale),
				kind: "image",
				role: tool === "signature" ? "signature" : "picture",
				dataUrl: asset.dataUrl,
			};
		}
		case "redact":
		case "whiteout":
			return { ...box(110, 24), kind: tool, color: "#ffffff" };
		case "highlight":
			return { ...box(110, 24), kind: tool, color: "#ffd400", opacity: 0.35 };
		case "rectangle":
			return { ...box(96, 48), kind: tool, ...stroke };
	}
}

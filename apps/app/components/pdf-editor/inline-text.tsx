import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type {
	ObjectBox,
	PdfEditElement,
	PdfSourceObject,
} from "@crm/db/pdf-tools-contracts";
import {
	PdfInlineBackground,
	PdfInlineInput,
	PdfInlineValue,
} from "@crm/ui/components/pdf-inline-text";
import { elementId } from "./editor-state";
import { clamp, type Size, type Point } from "./geometry";
import { defaultScanInk, deletion } from "./source-objects";

export type TextEdit = Extract<PdfEditElement, { kind: "text" }>;
type Editable = Extract<PdfSourceObject, { kind: "scan" | "text" }>;
export type InlineDraft = {
	element: TextEdit;
	removal: PdfEditElement;
	source?: Editable;
	seed?: string;
	click?: Point;
	existing?: boolean;
};
export type ReadLine = (
	object: Extract<Editable, { kind: "scan" }>,
	signal: AbortSignal,
) => Promise<string | null>;
export function editableLine(o: PdfSourceObject): o is Editable {
	return (
		o.deletable &&
		(o.kind === "text" ||
			(o.kind === "scan" && (!o.regionType || o.regionType === "line")))
	);
}
function axes(angle: number) {
	const rad = (angle * Math.PI) / 180;
	return { c: Math.cos(rad), s: Math.sin(rad) };
}
export function inlineWidth(e: ObjectBox, angle: number) {
	const { c, s } = axes(angle);
	return Math.max(1, Math.abs(c) * e.width + Math.abs(s) * e.height);
}
export function startInline(
	o: Editable,
	box: ObjectBox,
	seed?: string,
	click?: Point,
): InlineDraft {
	const removal = deletion(o);
	const angle = o.kind === "text" ? o.baseline.angle : (o.angle ?? 0);
	const { c, s } = axes(angle);
	const width = inlineWidth(box, angle),
		height = inlineWidth(box, angle + 90);
	const fontSize = clamp(
		o.kind === "text" ? o.fontSize : height * 0.92,
		4,
		144,
	);
	const baseline =
		o.kind === "text"
			? { x: o.baseline.x - o.x, y: o.baseline.y - o.y, angle }
			: {
					x: box.width / 2 - (c * width) / 2 - s * (height * 0.34),
					y: box.height / 2 - (s * width) / 2 + c * (height * 0.34),
					angle,
				};
	return {
		source: o,
		removal,
		seed,
		click,
		element: {
			kind: "text",
			id: elementId(),
			replaces: removal.id,
			page: o.page,
			x: box.x,
			y: box.y,
			width: box.width,
			height: box.height,
			baseline,
			fontSize,
			color: o.color ?? defaultScanInk,
			lineHeight: 1.22,
			align: "left",
			text: o.kind === "text" ? o.text : "",
		},
	};
}

export function finishInline(
	draft: InlineDraft,
	value: string,
	elements: PdfEditElement[],
): PdfEditElement[] {
	const replacement = value.trim() ? [{ ...draft.element, text: value }] : [];
	return draft.existing
		? elements.flatMap((element): PdfEditElement[] =>
				element.id === draft.element.id ? replacement : [element],
			)
		: [...elements, draft.removal, ...replacement];
}

export function wrapInline(
	value: string,
	width: number,
	measure: (s: string) => number,
) {
	const lines: string[] = [];
	for (const paragraph of value.split("\n")) {
		let line = "";
		for (const char of Array.from(paragraph)) {
			if (line && measure(line + char) > width + 0.01) {
				lines.push(line);
				line = "";
			}
			line += char;
		}
		lines.push(line);
	}
	return lines;
}

function metrics(e: TextEdit) {
	const ctx =
		typeof document !== "undefined" &&
		document.createElement("canvas").getContext("2d");
	if (ctx) {
		ctx.font = e.fontSize + "px PdfEditorCJK, sans-serif";
		ctx.fontKerning = "none";
	}
	const sample = ctx ? ctx.measureText("国Mg") : undefined;
	const ascent = sample?.fontBoundingBoxAscent ?? e.fontSize,
		descent = sample?.fontBoundingBoxDescent ?? e.fontSize * 0.2;
	return {
		measure: (s: string) =>
			ctx ? ctx.measureText(s).width : Array.from(s).length * e.fontSize,
		ink: (s: string) => (ctx ? ctx.measureText(s) : null),
		offset: (e.fontSize * e.lineHeight + ascent - descent) / 2,
	};
}
function layout(e: TextEdit, offset: number) {
	const b = e.baseline!;
	return {
		left: b.x,
		top: b.y,
		width: inlineWidth(e, b.angle),
		fontSize: e.fontSize,
		lineHeight: e.lineHeight,
		color: e.color,
		transform: `rotate(${b.angle}deg) translateY(-${offset}px)`,
	};
}
export function InlineValue({ element }: { element: TextEdit }) {
	return (
		<PdfInlineValue style={layout(element, metrics(element).offset)}>
			{element.text}
		</PdfInlineValue>
	);
}
export function InlineEditor({
	draft,
	size,
	ready,
	readLine,
	onFinish,
	onCancel,
	onNotice,
}: {
	draft: InlineDraft;
	size: Size;
	ready: boolean;
	readLine?: ReadLine;
	onFinish: (value: string) => void;
	onCancel: () => void;
	onNotice: (msg: string) => void;
}) {
	const e = draft.element,
		base = e.baseline!,
		ref = useRef<HTMLTextAreaElement>(null);
	const [value, setValue] = useState(draft.seed ?? e.text);
	const selectPrefill = useRef(false);
	const original = useRef(e.text),
		dirty = useRef(draft.seed !== undefined),
		closed = useRef(false);
	const [, setFontReady] = useState(false);
	const { measure, offset, ink } = metrics(e),
		width = inlineWidth(e, base.angle);
	const lines = wrapInline(value, width, measure);
	const { c, s } = axes(base.angle);
	const baseline = { x: e.x + base.x, y: e.y + base.y };
	function fits(rows: string[]) {
		return rows.every((line, i) => {
			const advance = measure(line);
			if (advance > width + 0.5) return false;
			const glyph = ink(line),
				row = i * e.fontSize * e.lineHeight;
			return [
				Math.min(0, -(glyph?.actualBoundingBoxLeft ?? 0)),
				Math.max(advance, glyph?.actualBoundingBoxRight ?? 0),
			].every((x) =>
				[
					row - (glyph?.actualBoundingBoxAscent ?? e.fontSize * 0.8),
					row + (glyph?.actualBoundingBoxDescent ?? e.fontSize * 0.16),
				].every((y) => {
					const px = baseline.x + c * x - s * y,
						py = baseline.y + s * x + c * y;
					return (
						px >= -1 &&
						py >= -1 &&
						px <= size.width + 1 &&
						py <= size.height + 1
					);
				}),
			);
		});
	}
	useLayoutEffect(() => {
		const node = ref.current;
		if (!node) return;
		node.focus({ preventScroll: true });
		if (draft.seed !== undefined)
			node.setSelectionRange(value.length, value.length);
		else if (draft.click) {
			const rect = node.getBoundingClientRect();
			const cross =
				Math.abs(c) > Math.abs(s)
					? (c > 0 ? draft.click.y - rect.top : rect.bottom - draft.click.y) /
						rect.height
					: (s < 0 ? draft.click.x - rect.left : rect.right - draft.click.x) /
						rect.width;
			const row = clamp(Math.floor(cross * lines.length), 0, lines.length - 1);
			const before = lines
				.slice(0, row)
				.reduce(
					(length, line) =>
						length +
						line.length +
						(value[length + line.length] === "\n" ? 1 : 0),
					0,
				);
			const fraction =
				Math.abs(c) > Math.abs(s)
					? (draft.click.x - rect.left) / rect.width
					: (draft.click.y - rect.top) / rect.height;
			const target = (Math.abs(c) > Math.abs(s) ? c < 0 : s < 0)
				? 1 - fraction
				: fraction;
			let pos = 0,
				previous = 0;
			for (const ch of Array.from(lines[row] ?? "")) {
				const next = measure(value.slice(before, before + pos + ch.length));
				if ((next + previous) / 2 > target * width) break;
				pos += ch.length;
				previous = next;
			}
			node.setSelectionRange(before + pos, before + pos);
		} else node.select();
	}, []);
	useEffect(() => {
		let active = true;
		void document.fonts.load("16px PdfEditorCJK").then(
			() => {
				if (active) setFontReady(true);
			},
			() => {
				if (active) onNotice("编辑字体加载失败，请重新打开文件");
			},
		);
		return () => {
			active = false;
		};
	}, []);
	useLayoutEffect(() => {
		if (
			selectPrefill.current &&
			!dirty.current &&
			document.activeElement === ref.current
		)
			ref.current?.select();
		selectPrefill.current = false;
	}, [value]);
	useEffect(() => {
		if (draft.source?.kind !== "scan" || draft.seed !== undefined) return;
		const controller = new AbortController();
		onNotice("正在本地识别这一行…");
		const signal = AbortSignal.any([
			controller.signal,
			AbortSignal.timeout(10_000),
		]);
		void (readLine?.(draft.source, signal) ?? Promise.resolve(null))
			.catch(() => null)
			.then((text) => {
				if (controller.signal.aborted || dirty.current || closed.current)
					return;
				selectPrefill.current = !!text;
				original.current = text ?? "";
				setValue(original.current);
				onNotice(text ? "" : "未识别到原文，请直接输入");
			});
		return () => controller.abort();
	}, []);
	function finish() {
		if (closed.current) return;
		closed.current = true;
		if (!dirty.current || value === original.current) onCancel();
		else onFinish(lines.join("\n"));
	}
	return (
		<>
			{!ready && (
				<PdfInlineBackground
					style={{ left: e.x, top: e.y, width: e.width, height: e.height }}
				/>
			)}
			<PdfInlineInput
				ref={ref}
				aria-label="就地编辑文字"
				pending={!ready}
				style={{
					...layout(e, offset),
					left: baseline.x,
					top: baseline.y,
					height: Math.max(1, lines.length) * e.fontSize * e.lineHeight + 1,
				}}
				value={value}
				maxLength={2000}
				spellCheck={false}
				onChange={(event) => {
					const next = event.currentTarget.value,
						rows = wrapInline(next, width, measure);
					if (rows.join("\n").length > 2000 || !fits(rows)) {
						onNotice("文字超出页面或原行宽度，请缩短文字");
						return;
					}
					dirty.current = true;
					setValue(next);
					onNotice(
						rows.length > next.split("\n").length ? "已按原字号换行" : "",
					);
				}}
				onBlur={finish}
				onKeyDown={(event) => {
					event.stopPropagation();
					if (event.nativeEvent.isComposing || event.keyCode === 229) return;
					if (event.key === "Escape") {
						event.preventDefault();
						closed.current = true;
						onCancel();
					}
					if (
						event.key === "Enter" &&
						!event.shiftKey &&
						(!original.current.includes("\n") || event.ctrlKey || event.metaKey)
					) {
						event.preventDefault();
						finish();
					}
				}}
				onClick={(e) => e.stopPropagation()}
				onDoubleClick={(e) => e.stopPropagation()}
				onPointerDown={(e) => e.stopPropagation()}
			/>
		</>
	);
}

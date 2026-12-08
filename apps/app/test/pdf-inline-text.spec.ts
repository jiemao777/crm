import { expect, test } from "bun:test";
import {
	inlineWidth,
	startInline,
	wrapInline,
	finishInline,
} from "../components/pdf-editor/inline-text";
import {
	editorReducer,
	editorState,
} from "../components/pdf-editor/editor-state";
import type { PdfSourceObject } from "@crm/db/pdf-tools-contracts";

for (const angle of [0, 90, 180, -90]) {
	test("inline baselines and line lengths at " + angle + " degrees", () => {
		const vertical = Math.abs(angle) === 90;
		const scan = {
			kind: "scan",
			id: "scan",
			page: 0,
			imageId: "im",
			deletable: true,
			regionType: "line",
			angle,
			x: 100,
			y: 200,
			width: vertical ? 18 : 140,
			height: vertical ? 140 : 18,
			color: "#273849",
		} as const;
		const { element, removal } = startInline(scan, scan);
		expect(removal.kind).toBe("eraseRegion");
		expect(element.color).toBe(scan.color);
		expect(inlineWidth(element, angle)).toBeCloseTo(140);
		const b = element.baseline!;
		const rad = (angle * Math.PI) / 180,
			x = b.x + Math.cos(rad) * 70 + Math.sin(rad) * 18 * 0.34,
			y = b.y + Math.sin(rad) * 70 - Math.cos(rad) * 18 * 0.34;
		expect(x).toBeCloseTo(scan.width / 2);
		expect(y).toBeCloseTo(scan.height / 2);
		const real: Extract<PdfSourceObject, { kind: "text" }> = {
			...scan,
			kind: "text",
			fontSize: 16,
			text: "原文",
			blockId: "block",
			baseline: { x: scan.x + b.x, y: scan.y + b.y, angle },
			fallback: false,
		};
		const draft = startInline(real, real);
		expect(draft.removal.kind).toBe("removeText");
		expect(draft.element.text).toBe("原文");
		expect(draft.element.baseline!.x).toBeCloseTo(b.x);
		expect(draft.element.baseline!.y).toBeCloseTo(b.y);
	});
}
test("wrapping uses glyph advances, preserves punctuation, Unicode characters and explicit line breaks", () => {
	const widths: Record<string, number> = { "，": 10, A: 6 };
	const measure = (s: string) =>
		[...s].reduce((n, c) => n + (widths[c] ?? 10), 0);
	expect(wrapInline("中，A文\n𠮷\n", 26, measure)).toEqual([
		"中，A",
		"文",
		"𠮷",
		"",
	]);
});
test("one undo reverts a linked replacement including its erase, and re-editing keeps the original link", () => {
	const o = {
		kind: "scan",
		regionType: "line",
		id: "line",
		imageId: "scan",
		page: 1,
		x: 14,
		y: 20,
		width: 100,
		height: 24,
		deletable: true,
	} as const;
	const draft = startInline(o, o),
		state = editorReducer(editorState([]), {
			type: "restore",
			elements: finishInline(draft, "初稿", []),
		});
	const changed = finishInline(
		{ ...draft, existing: true },
		"修改",
		state.elements,
	);
	expect(changed).toHaveLength(2);
	expect(changed[1]).toMatchObject({ text: "修改", replaces: changed[0]!.id });
	expect(editorReducer(state, { type: "undo" }).elements).toEqual([]);
	expect(finishInline({ ...draft, existing: true }, "", changed)).toEqual([
		draft.removal,
	]);
});

import { expect, test } from "bun:test";
import {
	pdfToolPagePlanInput,
	pdfToolSplitInput,
} from "@crm/db/pdf-tools-contracts";
import {
	initialPlan,
	planReducer,
	buildPlan,
	buildSplit,
	splitRanges,
} from "../components/pdf-organizer/page-plan";
import { translate } from "../lib/i18n-core";
import { pageCapabilities } from "../components/pdf-organizer/phase-two-client";

const files = [
	{ id: "a", name: "甲.pdf", sha256: "a".repeat(64), pageCount: 3 },
	{ id: "b", name: "乙.pdf", sha256: "b".repeat(64), pageCount: 1 },
];
const base = initialPlan(files);
const ids = new Set(["a:1", "a:2"]);
test("移动多个页面保持相对顺序，拖放、删除和撤销重做保留页面身份", () => {
	const up = planReducer(base, { type: "move", ids, direction: -1 });
	expect(up.plan.pages.map((p) => p.id)).toEqual(["a:1", "a:2", "a:0", "b:0"]);
	expect(planReducer(up, { type: "move", ids, direction: 1 }).plan).toEqual(
		base.plan,
	);
	const dropped = planReducer(up, { type: "drop", from: "b:0", to: "a:1" });
	expect(dropped.plan.pages.map((p) => p.id)).toEqual([
		"b:0",
		"a:1",
		"a:2",
		"a:0",
	]);
	const deleted = planReducer(dropped, { type: "delete", ids });
	expect(deleted.plan.pages.map((p) => p.id)).toEqual(["b:0", "a:0"]);
	const undo = planReducer(deleted, { type: "undo" });
	expect(undo.plan).toBe(dropped.plan);
	expect(planReducer(undo, { type: "redo" }).plan).toBe(deleted.plan);
	expect(
		planReducer(undo, { type: "rotate", ids, direction: 1 }).future,
	).toHaveLength(0);
});

test("旋转叠加，空白页跟随选中页，横竖方向可旋转", () => {
	let current = base;
	for (const rotate of [270, 180, 90, 0]) {
		current = planReducer(current, { type: "rotate", direction: -1, ids });
		expect(current.plan.pages[1]).toMatchObject({ rotate });
		expect(current.plan.pages[0]).toMatchObject({ rotate: 0 });
	}
	for (const landscape of [false, true]) {
		const blank = planReducer(current, {
			type: "blank",
			id: "blank",
			after: "a:1",
			landscape,
		});
		const width = landscape ? 841.89 : 595.28,
			height = landscape ? 595.28 : 841.89;
		expect(blank.plan.pages[2]).toEqual({
			type: "blank",
			id: "blank",
			width,
			height,
		});
		expect(
			planReducer(blank, {
				type: "rotate",
				ids: new Set(["blank"]),
				direction: 1,
			}).plan.pages[2],
		).toMatchObject({ width: height, height: width });
	}
});

test("整理请求携带来源摘要、水印和页码，去掉界面字段并拒绝越界页面", () => {
	const settings = {
		watermark: {
			text: "归档",
			color: "#101010",
			fontSize: 40,
			angle: 30,
			opacity: 0.4,
		},
		pageNumbers: {
			format: "n_of_total" as const,
			fontSize: 12,
			startAt: 3,
			position: "bottom-center" as const,
		},
	};
	const changed = planReducer(base, { type: "settings", settings });
	expect(planReducer(changed, { type: "undo" }).plan.settings).toEqual({});
	const input = buildPlan(files, changed.plan);
	expect(pdfToolPagePlanInput.parse(input)).toEqual(input);
	expect(input.sources).toEqual(
		files.map((f) => ({ fileId: f.id, sha256: f.sha256 })),
	);
	expect(input.pages.at(-1)).toEqual({
		type: "source",
		source: 1,
		page: 0,
		rotate: 0,
	});
	expect(input).toMatchObject(settings);
	expect(() => buildPlan(files.slice(0, 1), base.plan)).toThrow(
		"PAGE_PLAN_INVALID",
	);
	expect(() => buildPlan(files, { pages: [], settings: {} })).toThrow(
		"PAGE_PLAN_INVALID",
	);
	expect(() =>
		buildPlan([{ ...files[0]!, sha256: "bad" }, files[1]!], base.plan),
	).toThrow("PAGE_PLAN_INVALID");
});

test("拆分支持每 N 页、闭区间、单页及中文逗号，通过契约校验", () => {
	const ranges = [
		{ start: 0, end: 2 },
		{ start: 3, end: 5 },
	];
	expect(splitRanges("custom", "1-3, 4-6", 6)).toEqual({ ranges });
	expect(splitRanges("every", "3", 6)).toEqual({ ranges });
	expect(splitRanges("every", "4", 6)).toEqual({
		ranges: [
			{ start: 0, end: 3 },
			{ start: 4, end: 5 },
		],
	});
	expect(splitRanges("custom", "2， 4 - 6", 6)).toEqual({
		ranges: [
			{ start: 1, end: 1 },
			{ start: 3, end: 5 },
		],
	});
	const file = { ...files[0]!, pageCount: 6 };
	const input = buildSplit(file, ranges);
	expect(pdfToolSplitInput.parse(input)).toEqual({
		fileId: file.id,
		baseSha256: file.sha256,
		ranges,
	});
	expect(() => buildSplit(files[1]!, ranges)).toThrow("PAGE_PLAN_INVALID");
});

test("非法拆分参数提供对应的中文提示", () => {
	for (const [mode, value, count, reason] of [
		["every", "", 6, "invalidInterval"],
		["every", "0", 6, "invalidInterval"],
		["every", "2.5", 6, "invalidInterval"],
		["every", "1e2", 6, "invalidInterval"],
		["every", "1", 51, "tooMany"],
		["custom", Array(51).fill("1").join(","), 2, "tooMany"],
		["custom", "", 6, "invalidRange"],
		["custom", "1, ", 6, "invalidRange"],
		["custom", "2-", 6, "invalidRange"],
		["custom", "1.2", 6, "invalidRange"],
		["custom", "x", 6, "invalidRange"],
		["custom", "0", 6, "outOfBounds"],
		["custom", "7", 6, "outOfBounds"],
		["custom", "4-2", 6, "reversed"],
	] as const) {
		const { error } = splitRanges(mode, value, count);
		expect(error).toBe(`pdfPlan.${reason}`);
		expect(translate("zh", error!, { count: 50 })).toMatch(/[\u3400-\u9fff]/);
	}
});

test("能力仅在服务端明确启用时可用", () => {
	expect(pageCapabilities({})).toEqual({ organize: false, redaction: false });
	expect(pageCapabilities({ organize: true, redaction: false })).toEqual({
		organize: true,
		redaction: false,
	});
});

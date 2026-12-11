import { describe, expect, test } from "bun:test";
import {
	buildV5TabCounts,
	extractPinnedTipSummary,
	formatV5TabLabel,
	normalizeV5TabCount,
	PINNED_TIP_MAX_LENGTH,
	truncatePinnedTipText,
} from "@/lib/customer-detail-v5-tabs";

describe("V5 customer detail tab labels", () => {
	test("keeps the base label when no count is available", () => {
		expect(formatV5TabLabel("动态")).toBe("动态");
		expect(formatV5TabLabel("动态", null)).toBe("动态");
		expect(formatV5TabLabel("动态", undefined)).toBe("动态");
	});

	test("renders an explicit badge for zero and positive counts", () => {
		expect(formatV5TabLabel("动态", 0)).toBe("动态 (0)");
		expect(formatV5TabLabel("交易", 28)).toBe("交易 (28)");
		expect(formatV5TabLabel("样品", 4)).toBe("样品 (4)");
	});

	test("ignores invalid counts instead of showing a misleading badge", () => {
		expect(formatV5TabLabel("动态", Number.NaN)).toBe("动态");
		expect(formatV5TabLabel("动态", Number.POSITIVE_INFINITY)).toBe("动态");
		expect(formatV5TabLabel("动态", -1)).toBe("动态");
	});

	test("normalizes fractional counts and trims the base label", () => {
		expect(formatV5TabLabel("  动态  ", 3.9)).toBe("动态 (3)");
		expect(normalizeV5TabCount(7.2)).toBe(7);
		expect(normalizeV5TabCount(Number.NaN)).toBeNull();
	});
});

describe("V5 customer detail tab counts", () => {
	test("maps activity, deals, samples and contacts into stable counts", () => {
		expect(
			buildV5TabCounts({
				activityCount: 28,
				dealsCount: 3,
				samplesCount: 4,
				contactsCount: 2,
			}),
		).toEqual({ activity: 28, deals: 3, samples: 4, contacts: 2 });
	});

	test("preserves zero while leaving unknown counts empty", () => {
		expect(
			buildV5TabCounts({
				activityCount: 0,
				dealsCount: null,
				contactsCount: undefined,
			}),
		).toEqual({ activity: 0, deals: null, samples: null, contacts: null });
	});

	test("feeds formatted labels from the built counts", () => {
		const counts = buildV5TabCounts({ activityCount: 28, dealsCount: 3 });
		expect(formatV5TabLabel("动态", counts.activity)).toBe("动态 (28)");
		expect(formatV5TabLabel("交易", counts.deals)).toBe("交易 (3)");
		expect(formatV5TabLabel("样品", counts.samples)).toBe("样品");
	});
});

describe("pinned customer tip extraction", () => {
	test("takes the first non-empty tip and prefers the mail subject", () => {
		const rows = [
			{ id: "blank", message: { subject: "   " } },
			{
				id: "first",
				threadId: "thread-1",
				title: "标题",
				message: { subject: " 包装箱唛 \n 不可出现工厂名称 " },
			},
			{ id: "second", message: { subject: "第二条" } },
		];
		expect(extractPinnedTipSummary(rows)).toEqual({
			id: "thread-1",
			text: "包装箱唛 不可出现工厂名称",
		});
	});

	test("falls back to title, body and snippet when the subject is empty", () => {
		expect(
			extractPinnedTipSummary([
				{ id: "title", message: { subject: "" }, title: " 固定付款条款 " },
			]),
		).toEqual({ id: "title", text: "固定付款条款" });
		expect(
			extractPinnedTipSummary([
				{ id: "body", content: " 每票出货随附检测报告 " },
			]),
		).toEqual({ id: "body", text: "每票出货随附检测报告" });
		expect(
			extractPinnedTipSummary([
				{ id: "snippet", message: { snippet: " 见提单复印件付尾款 " } },
			]),
		).toEqual({ id: "snippet", text: "见提单复印件付尾款" });
	});

	test("uses a deterministic fallback id and returns null when nothing is usable", () => {
		expect(
			extractPinnedTipSummary([{ message: { subject: "无标识" } }]),
		).toEqual({ id: "tip:0", text: "无标识" });
		expect(extractPinnedTipSummary([])).toBeNull();
		expect(extractPinnedTipSummary(undefined)).toBeNull();
		expect(
			extractPinnedTipSummary([
				{ id: "a", message: { subject: "  " } },
				{ id: "b", title: "\n\t" },
			]),
		).toBeNull();
	});

	test("truncates a long pinned summary without cutting surrogate pairs", () => {
		const summary = extractPinnedTipSummary(
			[{ id: "long", message: { subject: `${"须".repeat(20)}AB😀CD` } }],
			10,
		);
		expect(summary).toEqual({ id: "long", text: "须须须须须须须须须…" });
		expect(
			extractPinnedTipSummary(
				[{ id: "emoji", message: { subject: "AB😀CD" } }],
				4,
			),
		).toEqual({ id: "emoji", text: "AB😀…" });
	});

	test("keeps the default summary within the display budget", () => {
		const summary = extractPinnedTipSummary([
			{ id: "long", message: { subject: "注".repeat(200) } },
		]);
		expect(summary).not.toBeNull();
		expect(Array.from(summary?.text ?? "")).toHaveLength(PINNED_TIP_MAX_LENGTH);
		expect(summary?.text.endsWith("…")).toBe(true);
	});
});

describe("pinned tip text truncation", () => {
	test("normalizes whitespace before measuring", () => {
		expect(truncatePinnedTipText("  包装箱唛\t不可\n出现   工厂名称  ")).toBe(
			"包装箱唛 不可 出现 工厂名称",
		);
		expect(truncatePinnedTipText("   ")).toBe("");
	});

	test("returns short text unchanged and handles non-positive budgets", () => {
		expect(truncatePinnedTipText("见提单复印件付尾款", 20)).toBe(
			"见提单复印件付尾款",
		);
		expect(truncatePinnedTipText("见提单复印件付尾款", 0)).toBe("");
		expect(truncatePinnedTipText("见提单复印件付尾款", -3)).toBe("");
	});

	test("applies the budget in code points rather than UTF-16 units", () => {
		expect(truncatePinnedTipText("AB😀CD", 4)).toBe("AB😀…");
		expect(Array.from(truncatePinnedTipText("😀😀😀", 2))).toEqual(["😀", "…"]);
	});
});

import { expect, test } from "bun:test";
import {
	activityMatches,
	activitySearchText,
	orderActivityRows,
	orderActivityYears,
} from "../lib/activity-search";

test("search text collects nested mail fields without touching ids", () => {
	const text = activitySearchText({
		subject: "报价单确认",
		body: { snippet: "Please confirm the quotation" },
		attachments: [{ name: "quote.pdf" }],
		occurredAt: "2026-10-01T00:00:00.000Z",
	});
	expect(text).toContain("报价单确认");
	expect(text).toContain("Please confirm the quotation");
	expect(text).toContain("quote.pdf");
	expect(activityMatches(text, "QUOTATION")).toBe(true);
	expect(activityMatches(text, "报价")).toBe(true);
	expect(activityMatches(text, "  ")).toBe(true);
	expect(activityMatches(text, "invoice")).toBe(false);
});

test("search text tolerates missing values and deep nesting", () => {
	expect(activitySearchText(null)).toBe("");
	expect(activitySearchText(undefined)).toBe("");
	expect(activitySearchText(42)).toBe("42");
	let deep: unknown = "bottom";
	for (let index = 0; index < 12; index++) deep = { level: deep };
	expect(activitySearchText(deep)).not.toContain("bottom");
});

test("newest and oldest ordering are exact opposites for one year", () => {
	const rows = [
		{ occurredAt: "2026-01-02T00:00:00.000Z", id: "b" },
		{ occurredAt: "2026-01-03T00:00:00.000Z", id: "c" },
		{ occurredAt: "2026-01-01T00:00:00.000Z", id: "a" },
	];
	expect(orderActivityRows(rows, "newest").map((row) => row.id)).toEqual([
		"c",
		"b",
		"a",
	]);
	expect(orderActivityRows(rows, "oldest").map((row) => row.id)).toEqual([
		"a",
		"b",
		"c",
	]);
});

test("year groups reverse together with the row order", () => {
	const groups = [
		{ year: "2026", entries: [1] },
		{ year: "2025", entries: [2] },
	];
	expect(
		orderActivityYears(groups, "newest").map((group) => group.year),
	).toEqual(["2026", "2025"]);
	expect(
		orderActivityYears(groups, "oldest").map((group) => group.year),
	).toEqual(["2025", "2026"]);
	expect(groups[0]?.year).toBe("2026");
});

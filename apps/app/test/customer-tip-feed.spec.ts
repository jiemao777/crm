import { expect, test } from "bun:test";
import { mergeCustomerTips } from "../lib/customer-tip-feed";

test("tips sort real event types together without replacing their identities", () => {
	const rows = mergeCustomerTips([
		[{ id: "reply:thread", at: "2026-10-07T00:00:00Z" }],
		[{ id: "unopened:thread", at: "2026-10-10T00:00:00Z" }],
		[{ id: "contact:event", at: "2026-10-08T00:00:00Z" }],
	]);
	expect(rows.map((row) => row.id)).toEqual([
		"unopened:thread",
		"contact:event",
		"reply:thread",
	]);
});

test("tips deduplicate overlapping pages and preserve fresh first-page records", () => {
	const first = { id: "reply:a", at: "2026-10-08", value: "fresh" };
	const groups = [
		[first],
		[
			{ ...first, value: "stale" },
			{ id: "reply:b", at: "2026-10-09", value: "next" },
		],
	];
	const rows = mergeCustomerTips(groups);
	expect(rows).toHaveLength(2);
	expect(rows[1]).toBe(first);
	expect(groups[0]).toEqual([first]);
});

test("missing and invalid dates go last deterministically", () => {
	expect(
		mergeCustomerTips([
			[
				{ id: "c", at: null },
				{ id: "b", at: "invalid" },
				{ id: "a", at: new Date("2026-10-08") },
			],
		]).map((row) => row.id),
	).toEqual(["a", "b", "c"]);
});

test("tips date ordering uses instants rather than local date strings", () => {
	expect(
		mergeCustomerTips([
			[
				{ id: "a", at: "2026-10-08T08:00:00+08:00" },
				{ id: "b", at: "2026-10-07T22:00:00-03:00" },
			],
		]).map((row) => row.id),
	).toEqual(["b", "a"]);
});

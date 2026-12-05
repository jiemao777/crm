import { expect, test } from "bun:test";
import { customerTimelineInput } from "../src/activities/activities.contracts";
import {
	type CustomerTimelineIndex,
	customerTimelinePage,
} from "../src/activities/customer-timeline-page";

const rows: CustomerTimelineIndex[] = Array.from({ length: 73 }, (_, i) => ({
	id: String(i),
	key: `activity:${String(i).padStart(3, "0")}`,
	kind: "activity",
	at: new Date(i < 40 ? "2025-12-31T12:00:00Z" : "2024-01-02T12:00:00Z"),
	year: i < 40 ? "2025" : "2024",
	month: i < 40 ? "12" : "01",
	type: i % 4 === 0 ? "TASK" : "NOTE",
	completed: i % 8 === 0,
}));

test("both directions traverse equal timestamps and multiple years without loss or duplicates", () => {
	for (const order of ["oldest", "newest"] as const) {
		let input = customerTimelineInput.parse({
			companyId: "fixture",
			limit: 7,
			order,
		});
		const found: string[] = [];
		do {
			const result = customerTimelinePage(rows, input);
			expect(result.total).toBe(73);
			expect(result.groups.reduce((sum, group) => sum + group.count, 0)).toBe(
				73,
			);
			found.push(...result.page.map((row) => row.key));
			if (!result.nextCursor) break;
			input = { ...input, cursor: result.nextCursor };
		} while (found.length <= rows.length);
		expect(found.length).toBe(73);
		expect(new Set(found).size).toBe(73);
		expect(found[0]).toBe(order === "newest" ? "activity:039" : "activity:040");
	}
});

test("cursor survives a removed row and counts reflect the current scope", () => {
	const input = customerTimelineInput.parse({ companyId: "fixture", limit: 7 });
	const first = customerTimelinePage(rows, input);
	const remaining = rows.filter(
		(row) => !first.page.some((item) => item.key === row.key),
	);
	const second = customerTimelinePage(remaining, {
		...input,
		cursor: first.nextCursor!,
	});
	expect(second.total).toBe(66);
	expect(second.page).toEqual(
		customerTimelinePage(rows, { ...input, cursor: first.nextCursor! }).page,
	);
});

test("mail counts messages while authored email remains a follow-up", () => {
	const input = customerTimelineInput.parse({
		companyId: "fixture",
		filter: "email",
	});
	const result = customerTimelinePage(
		[
			{ ...rows[0]!, type: "EMAIL" },
			{ ...rows[1]!, kind: "mail", key: "mail:1", type: "EMAIL" },
			{ ...rows[2]!, kind: "mail", key: "mail:2", type: "EMAIL" },
		],
		input,
	);
	expect(result.counts).toEqual({
		all: 3,
		notes: 1,
		email: 2,
		meetings: 0,
		upcoming: 0,
		done: 0,
	});
	expect(result.total).toBe(2);
});

test("invalid timezone and oversized search are rejected", () => {
	expect(
		customerTimelineInput.safeParse({
			companyId: "fixture",
			timeZone: "Invalid/Zone",
		}).success,
	).toBe(false);
	expect(
		customerTimelineInput.safeParse({
			companyId: "fixture",
			query: "x".repeat(201),
		}).success,
	).toBe(false);
});

test("the current month is recent, earlier months use month groups and previous years stay annual", () => {
	const input = customerTimelineInput.parse({ companyId: "fixture", limit: 2 });
	const dated = [
		{
			...rows[0]!,
			id: "oct",
			key: "activity:oct",
			at: new Date("2026-10-08T12:00:00Z"),
			year: "2026",
			month: "10",
		},
		{
			...rows[0]!,
			id: "sep",
			key: "activity:sep",
			at: new Date("2026-09-30T12:00:00Z"),
			year: "2026",
			month: "09",
		},
		{
			...rows[0]!,
			id: "old",
			key: "activity:old",
			at: new Date("2025-12-31T12:00:00Z"),
			year: "2025",
			month: "12",
		},
	];
	const result = customerTimelinePage(
		dated,
		input,
		new Date("2026-10-21T00:00:00Z"),
	);
	expect(result.groups).toEqual([
		{ key: "month:2026-10", label: "recent", count: 1 },
		{ key: "month:2026-09", label: "09", count: 1 },
		{ key: "year:2025", label: "2025", count: 1 },
	]);
	expect(result.page.map((row) => row.groupKey)).toEqual([
		"month:2026-10",
		"month:2026-09",
	]);
	const second = customerTimelinePage(
		dated,
		{ ...input, cursor: result.nextCursor! },
		new Date("2027-01-01T00:00:00Z"),
	);
	expect(second.groups).toEqual(result.groups);
	expect(second.page[0]?.groupKey).toBe("year:2025");
});

test("calendar boundaries follow the requested timezone and grouping remains stable across a month rollover", () => {
	const input = customerTimelineInput.parse({
		companyId: "fixture",
		limit: 1,
		timeZone: "Asia/Shanghai",
	});
	const entries = [
		{
			...rows[0]!,
			id: "jan2",
			key: "activity:jan2",
			at: new Date("2026-01-02T00:00:00Z"),
			year: "2026",
			month: "01",
		},
		{
			...rows[0]!,
			id: "jan1",
			key: "activity:jan1",
			at: new Date("2025-12-31T16:00:00Z"),
			year: "2026",
			month: "01",
		},
	];
	const first = customerTimelinePage(
		entries,
		input,
		new Date("2026-01-31T15:59:59Z"),
	);
	expect(first.groups).toEqual([
		{ key: "month:2026-01", label: "recent", count: 2 },
	]);
	const next = customerTimelinePage(
		entries,
		{ ...input, cursor: first.nextCursor! },
		new Date("2026-01-31T16:00:00Z"),
	);
	expect(next.groups).toEqual(first.groups);
	expect(next.page[0]?.groupKey).toBe("month:2026-01");
	expect(
		customerTimelinePage(
			entries,
			{ ...input, cursor: undefined },
			new Date("2026-01-31T16:00:00Z"),
		).groups,
	).toEqual([{ key: "month:2026-01", label: "01", count: 2 }]);
	expect(
		customerTimelineInput.safeParse({
			companyId: "fixture",
			cursor: { at: new Date().toISOString(), key: "k", groupingAt: "bad" },
		}).success,
	).toBe(false);
});

import { expect, test } from "bun:test";
import {
	customerTimelineBoundary,
	customerTimelineCursor,
	customerTimelinePage,
} from "../src/companies/customer-timeline";

test("timeline paging retains coincident events from different sources without duplication or gaps", () => {
	const date = new Date("2026-10-09T00:00:00Z");
	const customer = ["d", "b", "a"].map((id) => ({
		id,
		source: "CUSTOMER" as const,
		createdAt: date,
	}));
	const pool = ["c", "b", "a"].map((id) => ({
		id,
		source: "POOL" as const,
		createdAt: date,
	}));
	const first = customerTimelinePage([customer, pool], 2);
	expect(first.rows.map((row) => `${row.source}:${row.id}`)).toEqual([
		"POOL:c",
		"POOL:b",
	]);
	expect(first.nextCursor).toEqual({
		createdAt: date.toISOString(),
		source: "POOL",
		id: "b",
	});
	const second = customerTimelinePage(
		[customer, pool.filter((row) => row.id < "b")],
		2,
	);
	expect(second.rows.map((row) => `${row.source}:${row.id}`)).toEqual([
		"POOL:a",
		"CUSTOMER:d",
	]);
	const third = customerTimelinePage(
		[customer.filter((row) => row.id < "d"), []],
		2,
	);
	expect(third.rows.map((row) => `${row.source}:${row.id}`)).toEqual([
		"CUSTOMER:b",
		"CUSTOMER:a",
	]);
	expect(third.nextCursor).toBeNull();
	expect(customerTimelineBoundary("POOL", second.nextCursor)).toEqual({
		OR: [{ createdAt: { lt: date } }],
	});
	expect(customerTimelineBoundary("CUSTOMER", first.nextCursor)).toEqual({
		OR: [{ createdAt: { lt: date } }, { createdAt: date }],
	});
	expect(customerTimelineBoundary("POOL", first.nextCursor)).toEqual({
		OR: [{ createdAt: { lt: date } }, { createdAt: date, id: { lt: "b" } }],
	});
});

test("timeline prioritizes newer timestamps and rejects malformed cursors and page sizes", () => {
	const newer = {
		id: "a",
		source: "CUSTOMER" as const,
		createdAt: new Date("2026-10-09T00:00:01Z"),
	};
	const older = {
		id: "z",
		source: "POOL" as const,
		createdAt: new Date("2026-10-09T00:00:00Z"),
	};
	expect(customerTimelinePage([[older], [newer]], 1).rows).toEqual([newer]);
	expect(customerTimelinePage([[]], 20)).toEqual({
		rows: [],
		nextCursor: null,
	});
	expect(customerTimelineBoundary("POOL")).toEqual({});
	for (const size of [0, 201, 1.5])
		expect(() => customerTimelinePage([[]], size)).toThrow();
	expect(
		customerTimelineCursor.safeParse({
			createdAt: "not-a-date",
			source: "POOL",
			id: "a",
		}).success,
	).toBe(false);
	expect(
		customerTimelineCursor.safeParse({
			createdAt: newer.createdAt.toISOString(),
			source: "MAIL",
			id: "a",
		}).success,
	).toBe(false);
});

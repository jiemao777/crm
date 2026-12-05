import { describe, expect, it } from "bun:test";
import { customerScheduleOccurrencePage as page } from "../src/companies/customer-schedule-occurrence-page";

const schedule = {
	startsAt: new Date("2000-01-01T00:00:00Z"),
	endsAt: new Date("2000-01-02T00:00:00Z"),
	isAllDay: true,
	timezone: "Asia/Shanghai",
	recurrence: { unit: "DAY" as const, interval: 1, until: null },
};
const range = {
	from: new Date("2030-01-01T00:00:00Z"),
	to: new Date("2030-01-05T00:00:00Z"),
	limit: 2,
};

describe("bounded occurrence paging", () => {
	it("retains an ongoing final instance after the recurrence end date", () => {
		const final = {
			...schedule,
			startsAt: new Date("2030-03-09T07:00:00Z"),
			endsAt: new Date("2030-03-10T11:00:00Z"),
			isAllDay: false,
			timezone: "America/Los_Angeles",
			recurrence: { unit: "DAY" as const, interval: 1, until: "2030-03-09" },
		};
		const window = {
			from: new Date("2030-03-10T10:00:00Z"),
			to: new Date("2030-03-10T12:00:00Z"),
			limit: 10,
			includeOngoing: true,
		};
		const result = page(final, window);
		expect(result.items.map((row) => row.index)).toEqual([0, 1]);
		expect(result.nextCursor).toBeNull();
		expect(page(final, { ...window, includeOngoing: false }).items).toEqual([]);
	});
	it("includes ongoing multi-day instances with exclusive end boundaries", () => {
		const multiDay = { ...schedule, endsAt: new Date("2000-01-04T00:00:00Z") };
		const window = {
			...range,
			to: new Date("2030-01-02T00:00:00Z"),
			includeOngoing: true,
		};
		const first = page(multiDay, window);
		expect(
			first.items.map((row) => row.startsAt.toISOString().slice(0, 10)),
		).toEqual(["2029-12-30", "2029-12-31"]);
		const second = page(multiDay, { ...window, cursor: first.nextCursor });
		expect(
			second.items.map((row) => row.startsAt.toISOString().slice(0, 10)),
		).toEqual(["2030-01-01"]);
		expect(second.nextCursor).toBeNull();
		expect(
			page(multiDay, { ...window, includeOngoing: false }).items.map((row) =>
				row.startsAt.toISOString().slice(0, 10),
			),
		).toEqual(["2030-01-01"]);
	});

	it("jumps to distant ranges and traverses pages without duplicate dates", () => {
		const first = page(schedule, range);
		expect(
			first.items.map((row) => row.startsAt.toISOString().slice(0, 10)),
		).toEqual(["2030-01-01", "2030-01-02"]);
		expect(first.nextCursor).not.toBeNull();
		const second = page(schedule, { ...range, cursor: first.nextCursor });
		expect(
			second.items.map((row) => row.startsAt.toISOString().slice(0, 10)),
		).toEqual(["2030-01-03", "2030-01-04"]);
		expect(second.nextCursor).toBeNull();
	});
	it("skips missing monthly dates while preserving page cursors", () => {
		const monthly = {
			...schedule,
			startsAt: new Date("2030-01-31T00:00:00Z"),
			endsAt: new Date("2030-02-01T00:00:00Z"),
			recurrence: { unit: "MONTH" as const, interval: 1, until: "2030-05-31" },
		};
		const window = {
			from: new Date("2030-01-01T00:00:00Z"),
			to: new Date("2030-07-01T00:00:00Z"),
			limit: 2,
		};
		const first = page(monthly, window);
		expect(first.items.map((row) => row.index)).toEqual([0, 2]);
		expect(first.nextCursor).toBe(2);
		const second = page(monthly, { ...window, cursor: first.nextCursor });
		expect(second.items.map((row) => row.index)).toEqual([4]);
		expect(second.nextCursor).toBeNull();
	});
	it("returns empty pages for exhausted series and validates range bounds", () => {
		expect(
			page(
				{
					...schedule,
					recurrence: { ...schedule.recurrence, until: "2000-01-03" },
				},
				range,
			).items,
		).toEqual([]);
		for (const limit of [0, 101, 1.5])
			expect(() => page(schedule, { ...range, limit })).toThrow(RangeError);
		expect(() => page(schedule, { ...range, to: range.from })).toThrow(
			RangeError,
		);
		expect(() => page(schedule, { ...range, cursor: -1 })).toThrow(RangeError);
	});
});

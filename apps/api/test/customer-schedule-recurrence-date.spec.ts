import { describe, expect, it } from "bun:test";
import { customerScheduleRecurrenceDate as date } from "../src/companies/customer-schedule-recurrence-date";

describe("anchored recurrence dates", () => {
	it("keeps daily and weekly intervals anchored across year and leap boundaries", () => {
		expect(
			date("2028-02-28", { unit: "DAY", interval: 1, until: null }, 1),
		).toBe("2028-02-29");
		expect(
			date("2028-02-28", { unit: "DAY", interval: 1, until: null }, 2),
		).toBe("2028-03-01");
		expect(
			date("2029-12-25", { unit: "WEEK", interval: 2, until: null }, 1),
		).toBe("2030-01-08");
	});
	it("skips nonexistent monthly dates without moving later occurrences", () => {
		const rule = { unit: "MONTH" as const, interval: 1, until: null };
		expect(date("2030-01-31", rule, 1)).toBeNull();
		expect(date("2030-01-31", rule, 2)).toBe("2030-03-31");
		expect(date("2030-01-31", rule, 3)).toBeNull();
		expect(date("2030-01-31", rule, 4)).toBe("2030-05-31");
		expect(date("2028-02-29", { ...rule, interval: 12 }, 1)).toBeNull();
		expect(date("2028-02-29", { ...rule, interval: 12 }, 4)).toBe("2032-02-29");
	});
	it("includes the final date and rejects unsupported dates and indices", () => {
		const rule = { unit: "DAY" as const, interval: 1, until: "2030-01-02" };
		expect(date("2030-01-01", rule, 0)).toBe("2030-01-01");
		expect(date("2030-01-01", rule, 1)).toBe("2030-01-02");
		expect(date("2030-01-01", rule, 2)).toBeNull();
		for (const index of [-1, 0.5, Infinity, Number.MAX_SAFE_INTEGER])
			expect(() => date("2030-01-01", rule, index)).toThrow(RangeError);
		expect(() => date("2030-02-30", rule, 0)).toThrow(RangeError);
		expect(() => date("9999-12-31", rule, 1)).toThrow(RangeError);
	});
});

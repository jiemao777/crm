import { expect, test } from "bun:test";
import { customerHistoryTime } from "./customer-history-time";

test("history time uses local calendar fields with a year only across years", () => {
	const now = new Date(2026, 9, 21);
	expect(customerHistoryTime(new Date(2026, 0, 2, 3, 4), now)).toBe(
		"01-02 03:04",
	);
	expect(customerHistoryTime(new Date(2025, 11, 31, 23, 59), now)).toBe(
		"2025-12-31 23:59",
	);
	expect(customerHistoryTime(new Date(2026, 0, 1, 0, 0), now)).toBe(
		"01-01 00:00",
	);
	expect(customerHistoryTime("invalid", now)).toBe("—");
});

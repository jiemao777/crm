import { expect, test } from "bun:test";
import {
	customerSalesPeriods,
	customerSalesZeroPeriods,
} from "../lib/customer-sales-periods";

test("monthly ranges include partial periods and exclude the exact until boundary in the selected timezone", () => {
	expect(
		customerSalesPeriods(
			"2026-01-15T00:00:00Z",
			"2026-03-31T16:00:00Z",
			"Asia/Shanghai",
			"MONTH",
			1,
		),
	).toEqual(["2026-01-01", "2026-02-01", "2026-03-01"]);
});

test("weekly labels use local calendar days through DST and the explicit first weekday", () => {
	expect(
		customerSalesPeriods(
			"2026-03-08T05:00:00Z",
			"2026-03-16T04:00:00Z",
			"America/New_York",
			"WEEK",
			0,
		),
	).toEqual(["2026-03-08", "2026-03-15"]);
	expect(
		customerSalesPeriods(
			"2026-03-08T05:00:00Z",
			"2026-03-16T04:00:00Z",
			"America/New_York",
			"WEEK",
			1,
		),
	).toEqual(["2026-03-02", "2026-03-09"]);
});

test("quarter and year labels cross calendar years without shifting years below 100", () => {
	expect(
		customerSalesPeriods(
			"2025-12-31T00:00:00Z",
			"2026-04-01T00:00:00Z",
			"UTC",
			"QUARTER",
			1,
		),
	).toEqual(["2025-10-01", "2026-01-01"]);
	expect(
		customerSalesPeriods(
			"0065-12-31T00:00:00Z",
			"0067-01-01T00:00:00Z",
			"UTC",
			"YEAR",
			1,
		),
	).toEqual(["0065-01-01", "0066-01-01"]);
});

test("zero periods preserve exact recorded amounts and signal large chart ranges without returning truncated data", () => {
	const periods = ["2026-01-01", "2026-02-01", "2026-03-01"];
	expect(
		customerSalesZeroPeriods(periods, [
			{ period: "2026-02-01", amount: "1000000000000000.01", orderCount: "2" },
		]),
	).toEqual([
		{ period: "2026-01-01", amount: "0.00", orderCount: "0" },
		{ period: "2026-02-01", amount: "1000000000000000.01", orderCount: "2" },
		{ period: "2026-03-01", amount: "0.00", orderCount: "0" },
	]);
	expect(
		customerSalesPeriods(
			"2026-01-01T00:00:00Z",
			"2026-04-01T00:00:00Z",
			"UTC",
			"MONTH",
			1,
			2,
		),
	).toBeNull();
});

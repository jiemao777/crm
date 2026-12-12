import { expect, test } from "bun:test";
import { mailSearchWhere } from "../../api/src/mail/mail-search";
import { emptyMailSearch, mailSearchFilterInput } from "../lib/mail-search";

function range(day: string, timeZone: string) {
	const input = mailSearchFilterInput(
		{ ...emptyMailSearch, after: day, before: day },
		timeZone,
	);
	const filters = mailSearchWhere(input);
	const start = filters.find(
		(filter) =>
			filter.sentAt &&
			typeof filter.sentAt === "object" &&
			"gte" in filter.sentAt,
	)?.sentAt;
	const end = filters.find(
		(filter) =>
			filter.sentAt &&
			typeof filter.sentAt === "object" &&
			"lt" in filter.sentAt,
	)?.sentAt;
	if (
		!start ||
		typeof start !== "object" ||
		!("gte" in start) ||
		!(start.gte instanceof Date) ||
		!end ||
		typeof end !== "object" ||
		!("lt" in end) ||
		!(end.lt instanceof Date)
	)
		throw new Error("Expected real date bounds from API filter builder");
	const lower = start.gte;
	const upper = end.lt;
	return {
		input,
		lower,
		upper,
		includes: (value: string) => {
			const at = new Date(value);
			return at >= lower && at < upper;
		},
	};
}

test("Shanghai day survives client-to-API conversion with inclusive midnight and exclusive next midnight", () => {
	const value = range("2026-10-06", "Asia/Shanghai");
	expect(value.input.after).toBe("2026-10-05T16:00:00.000Z");
	expect(value.input.before).toBe("2026-10-06T16:00:00.000Z");
	expect(value.includes("2026-10-05T23:59:59.999+08:00")).toBe(false);
	expect(value.includes("2026-10-06T00:00:00.000+08:00")).toBe(true);
	expect(value.includes("2026-10-06T00:01:05+08:00")).toBe(true);
	expect(value.includes("2026-10-06T23:59:59.999+08:00")).toBe(true);
	expect(value.includes("2026-10-07T00:00:00.000+08:00")).toBe(false);
});

test("late-night source-style sample is assigned to its selected local calendar day", () => {
	expect(
		range("2026-10-04", "Asia/Shanghai").includes("2026-10-04T23:55:31+08:00"),
	).toBe(true);
	expect(
		range("2026-10-05", "Asia/Shanghai").includes("2026-10-04T23:55:31+08:00"),
	).toBe(false);
	expect(
		range("2026-10-05", "Asia/Shanghai").includes("2026-10-06T00:01:05+08:00"),
	).toBe(false);
	expect(range("2026-10-05", "UTC").includes("2026-10-06T00:01:05+08:00")).toBe(
		true,
	);
});

test("Los Angeles daylight-saving days use calendar boundaries instead of fixed 24-hour ranges", () => {
	const spring = range("2026-03-08", "America/Los_Angeles");
	const fall = range("2026-11-01", "America/Los_Angeles");
	expect(spring.lower.toISOString()).toBe("2026-03-08T08:00:00.000Z");
	expect(spring.upper.toISOString()).toBe("2026-03-09T07:00:00.000Z");
	expect((spring.upper.getTime() - spring.lower.getTime()) / 3600000).toBe(23);
	expect(fall.lower.toISOString()).toBe("2026-11-01T07:00:00.000Z");
	expect(fall.upper.toISOString()).toBe("2026-11-02T08:00:00.000Z");
	expect((fall.upper.getTime() - fall.lower.getTime()) / 3600000).toBe(25);
});

test("the mail search ignores impossible calendar dates in the URL", () => {
	for (const invalid of ["2026-02-29", "2026-04-31", "2026-13-01"]) {
		const input = mailSearchFilterInput(
			{ ...emptyMailSearch, after: invalid, before: invalid },
			"Asia/Shanghai",
		);
		expect(input.after).toBeUndefined();
		expect(input.before).toBeUndefined();
	}
	expect(range("2024-02-29", "UTC").upper.toISOString()).toBe(
		"2024-03-01T00:00:00.000Z",
	);
});

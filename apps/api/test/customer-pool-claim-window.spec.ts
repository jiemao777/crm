import { expect, test } from "bun:test";
import { customerPoolClaimWindow } from "../src/companies/customer-pool-claim-window";

test("claim day windows follow timezone and DST instead of a rolling day", () => {
	for (const [date, hours] of [
		["2026-03-08T16:00:00Z", 23],
		["2026-11-01T16:00:00Z", 25],
	] as const) {
		const window = customerPoolClaimWindow(
			new Date(date),
			"America/New_York",
			"DAY",
			1,
		);
		expect((window.end.getTime() - window.start.getTime()) / 3600000).toBe(
			hours,
		);
	}
});

test("claim weeks require an explicit week start and month/year boundaries follow local calendar", () => {
	const now = new Date("2026-10-11T12:00:00Z");
	expect(
		customerPoolClaimWindow(
			now,
			"Asia/Shanghai",
			"WEEK",
			1,
		).start.toISOString(),
	).toBe("2026-10-04T16:00:00.000Z");
	expect(
		customerPoolClaimWindow(
			now,
			"Asia/Shanghai",
			"WEEK",
			0,
		).start.toISOString(),
	).toBe("2026-10-10T16:00:00.000Z");
	expect(
		customerPoolClaimWindow(
			now,
			"Asia/Shanghai",
			"MONTH",
			1,
		).start.toISOString(),
	).toBe("2026-09-30T16:00:00.000Z");
	expect(
		customerPoolClaimWindow(now, "Asia/Shanghai", "YEAR", 1).end.toISOString(),
	).toBe("2026-12-31T16:00:00.000Z");
});

test("claim week calculation preserves years below 100 instead of shifting them into the twentieth century", () => {
	const now = new Date("0065-10-11T12:00:00Z");
	for (const firstDay of [0, 1, 6]) {
		const window = customerPoolClaimWindow(now, "UTC", "WEEK", firstDay);
		expect(window.start.getUTCFullYear()).toBe(65);
		expect(window.start.getUTCDay()).toBe(firstDay);
		expect(window.start.getUTCHours()).toBe(0);
		expect(window.start.getTime()).toBeLessThanOrEqual(now.getTime());
		expect(window.end.getTime()).toBeGreaterThan(now.getTime());
		expect(window.end.getTime() - window.start.getTime()).toBe(7 * 86400000);
	}
});

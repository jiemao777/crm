import { expect, it } from "bun:test";
import { nextCustomerScheduleOccurrence as next } from "../src/companies/customer-schedule-occurrence-page";

const schedule = {
	startsAt: new Date("2028-02-29T00:00:00Z"),
	endsAt: new Date("2028-03-01T00:00:00Z"),
	isAllDay: true,
	timezone: "Asia/Shanghai",
	recurrence: { unit: "MONTH" as const, interval: 12, until: null },
};

it("finds distant leap-day occurrences and retains a still-ongoing instance", () => {
	expect(
		next(schedule, new Date("2029-01-01T00:00:00Z"))?.startsAt.toISOString(),
	).toBe("2032-02-29T00:00:00.000Z");
	expect(
		next(schedule, new Date("2032-02-29T12:00:00Z"))?.startsAt.toISOString(),
	).toBe("2032-02-29T00:00:00.000Z");
	expect(
		next(schedule, new Date("2032-03-01T00:00:00Z"))?.startsAt.toISOString(),
	).toBe("2036-02-29T00:00:00.000Z");
	expect(
		next(
			{
				...schedule,
				recurrence: { ...schedule.recurrence, until: "2032-02-29" },
			},
			new Date("2032-03-01T00:00:00Z"),
		),
	).toBeNull();
});

it("respects the final supported local date in positive and negative timezones", () => {
	for (const timezone of ["Pacific/Kiritimati", "America/Los_Angeles"]) {
		const recurring = {
			...schedule,
			isAllDay: false,
			timezone,
			recurrence: { unit: "DAY" as const, interval: 1, until: null },
		};
		const found = next(recurring, new Date("9999-12-30T00:00:00Z"));
		expect(found).not.toBeNull();
		expect(found && found.endsAt > new Date("9999-12-30T00:00:00Z")).toBe(true);
	}
});

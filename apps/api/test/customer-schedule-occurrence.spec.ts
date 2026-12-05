import { describe, expect, it } from "bun:test";
import { customerScheduleOccurrence as occurrence } from "../src/companies/customer-schedule-occurrence";

const schedule = {
	startsAt: new Date("2030-03-09T16:00:00Z"),
	endsAt: new Date("2030-03-09T18:00:00Z"),
	isAllDay: false,
	timezone: "America/Los_Angeles",
	recurrence: { unit: "DAY" as const, interval: 1, until: null },
};

describe("timezone-aware schedule occurrences", () => {
	it("keeps a positive duration when the next local interval crosses a missing time", () => {
		const short = occurrence(
			{
				...schedule,
				startsAt: new Date("2030-03-09T10:30:00Z"),
				endsAt: new Date("2030-03-09T11:00:00Z"),
			},
			1,
		);
		expect(short?.startsAt.toISOString()).toBe("2030-03-10T10:30:00.000Z");
		expect(short?.endsAt.toISOString()).toBe("2030-03-10T11:00:00.000Z");
	});
	it("resolves nonexistent and repeated local times with compatible disambiguation", () => {
		const gap = occurrence(
			{
				...schedule,
				startsAt: new Date("2030-03-09T10:30:00Z"),
				endsAt: new Date("2030-03-09T12:30:00Z"),
			},
			1,
		);
		expect(gap?.startsAt.toISOString()).toBe("2030-03-10T10:30:00.000Z");
		expect(gap?.endsAt.toISOString()).toBe("2030-03-10T12:30:00.000Z");
		const repeated = occurrence(
			{
				...schedule,
				startsAt: new Date("2030-11-02T08:30:00Z"),
				endsAt: new Date("2030-11-02T09:30:00Z"),
			},
			1,
		);
		expect(repeated?.startsAt.toISOString()).toBe("2030-11-03T08:30:00.000Z");
		expect(repeated?.endsAt.toISOString()).toBe("2030-11-03T09:30:00.000Z");
	});
	it("preserves local time across spring-forward and fall-back", () => {
		const spring = occurrence(schedule, 1);
		expect(spring?.startsAt.toISOString()).toBe("2030-03-10T15:00:00.000Z");
		expect(spring?.endsAt.toISOString()).toBe("2030-03-10T17:00:00.000Z");
		const fall = occurrence(
			{
				...schedule,
				startsAt: new Date("2030-11-02T15:00:00Z"),
				endsAt: new Date("2030-11-02T17:00:00Z"),
			},
			1,
		);
		expect(fall?.startsAt.toISOString()).toBe("2030-11-03T16:00:00.000Z");
		expect(fall?.endsAt.toISOString()).toBe("2030-11-03T18:00:00.000Z");
	});
	it("preserves all-day durations and midnight-crossing local end dates", () => {
		const allDay = occurrence(
			{
				...schedule,
				isAllDay: true,
				startsAt: new Date("2030-03-09T00:00:00Z"),
				endsAt: new Date("2030-03-11T00:00:00Z"),
			},
			1,
		);
		expect(allDay?.startsAt.toISOString()).toBe("2030-03-10T00:00:00.000Z");
		expect(allDay?.endsAt.toISOString()).toBe("2030-03-12T00:00:00.000Z");
		const overnight = occurrence(
			{
				...schedule,
				startsAt: new Date("2030-03-10T07:00:00Z"),
				endsAt: new Date("2030-03-10T10:00:00Z"),
			},
			1,
		);
		expect(overnight?.startsAt.toISOString()).toBe("2030-03-11T06:00:00.000Z");
		expect(overnight?.endsAt.toISOString()).toBe("2030-03-11T09:00:00.000Z");
	});
	it("retains the exact initial instant and honors the local final date", () => {
		const original = occurrence(schedule, 0);
		expect(original?.startsAt.getTime()).toBe(schedule.startsAt.getTime());
		expect(original?.startsAt).not.toBe(schedule.startsAt);
		expect(
			occurrence(
				{
					...schedule,
					recurrence: { ...schedule.recurrence, until: "2030-03-09" },
				},
				1,
			),
		).toBeNull();
	});
});

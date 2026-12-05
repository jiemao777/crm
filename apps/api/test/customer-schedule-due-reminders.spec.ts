import { describe, expect, it } from "bun:test";
import { customerScheduleDueReminders as due } from "../src/companies/customer-schedule-due-reminders";

const schedule = {
	startsAt: new Date("2030-03-09T00:00:00Z"),
	endsAt: new Date("2030-03-10T00:00:00Z"),
	isAllDay: true,
	timezone: "America/Los_Angeles",
	recurrence: { unit: "DAY" as const, interval: 1, until: null },
	reminders: [{ kind: "ALL_DAY" as const, daysBefore: 1, time: "09:00" }],
};

describe("due schedule reminder windows", () => {
	it("preserves schedule-level reminders when the first occurrence is canceled", () => {
		const window = [
			new Date("2030-03-08T16:59:00Z"),
			new Date("2030-03-08T17:01:00Z"),
		] as const;
		expect(due({ ...schedule, excludedOccurrences: [0] }, ...window)).toEqual(
			[],
		);
		const rows = due(
			{
				...schedule,
				excludedOccurrences: [0],
				reminders: [
					...schedule.reminders,
					{ kind: "ABSOLUTE", at: "2030-03-08T17:00:00Z" },
				],
			},
			...window,
		);
		expect(rows).toHaveLength(1);
		expect(rows[0]?.occurrenceStartsAt.toISOString()).toBe(
			schedule.startsAt.toISOString(),
		);
	});
	it("finds future occurrences whose previous-day reminder is due across daylight saving", () => {
		const rows = due(
			schedule,
			new Date("2030-03-10T15:59:00Z"),
			new Date("2030-03-10T16:01:00Z"),
		);
		expect(
			rows.map((row) => [
				row.occurrenceStartsAt.toISOString(),
				row.reminderAt.toISOString(),
			]),
		).toEqual([["2030-03-11T00:00:00.000Z", "2030-03-10T16:00:00.000Z"]]);
	});
	it("uses half-open windows so adjacent scans do not duplicate their boundary", () => {
		const before = due(
			schedule,
			new Date("2030-03-10T15:00:00Z"),
			new Date("2030-03-10T16:00:00Z"),
		);
		const after = due(
			schedule,
			new Date("2030-03-10T16:00:00Z"),
			new Date("2030-03-10T17:00:00Z"),
		);
		expect(before).toHaveLength(0);
		expect(after).toHaveLength(1);
	});
	it("finds timed reminders before the occurrence and respects recurrence end dates", () => {
		const timed = {
			...schedule,
			isAllDay: false,
			startsAt: new Date("2030-01-01T10:00:00Z"),
			endsAt: new Date("2030-01-01T11:00:00Z"),
			timezone: "UTC",
			reminders: [{ kind: "BEFORE_START" as const, minutes: 15 }],
		};
		expect(
			due(
				timed,
				new Date("2030-01-02T09:45:00Z"),
				new Date("2030-01-02T09:46:00Z"),
			)[0]?.occurrenceStartsAt.toISOString(),
		).toBe("2030-01-02T10:00:00.000Z");
		expect(
			due(
				{ ...timed, recurrence: { ...timed.recurrence, until: "2030-01-01" } },
				new Date("2030-01-02T09:45:00Z"),
				new Date("2030-01-02T09:46:00Z"),
			),
		).toEqual([]);
	});
	it("treats an absolute reminder as one schedule-level time and deduplicates coincident rules", () => {
		const rows = due(
			{
				...schedule,
				reminders: [
					...schedule.reminders,
					{ kind: "ABSOLUTE" as const, at: "2030-03-08T17:00:00Z" },
				],
			},
			new Date("2030-03-08T16:59:00Z"),
			new Date("2030-03-08T17:01:00Z"),
		);
		expect(rows).toHaveLength(1);
		expect(rows[0]?.occurrenceStartsAt.toISOString()).toBe(
			"2030-03-09T00:00:00.000Z",
		);
		expect(() =>
			due(schedule, new Date("2030-01-01"), new Date("2030-01-03")),
		).toThrow("one day");
	});
});

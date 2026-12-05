import { describe, expect, it } from "bun:test";
import { z } from "zod";
import { customerScheduleReminderTimes as reminderTimes } from "../src/companies/customer-schedule-reminder-times";
import {
	customerScheduleReminders,
	validateCustomerScheduleReminders,
} from "../src/companies/customer-schedule-reminders.contracts";

describe("customer schedule reminder timing", () => {
	it("resolves all-day reminders at 9am on the stored local calendar date", () => {
		const occurrence = {
			startsAt: new Date("2030-03-10T00:00:00Z"),
			isAllDay: true,
			timezone: "America/Los_Angeles",
		};
		expect(
			reminderTimes(occurrence, [
				{ kind: "ALL_DAY", daysBefore: 0 },
				{ kind: "ALL_DAY", daysBefore: 1 },
			]).map((date) => date.toISOString()),
		).toEqual(["2030-03-09T17:00:00.000Z", "2030-03-10T16:00:00.000Z"]);
		expect(
			reminderTimes({ ...occurrence, timezone: "Asia/Shanghai" }, [
				{ kind: "ALL_DAY", daysBefore: 0 },
			])[0]?.toISOString(),
		).toBe("2030-03-10T01:00:00.000Z");
	});
	it("subtracts elapsed minutes across a daylight-saving transition", () => {
		const dates = reminderTimes(
			{
				startsAt: new Date("2030-03-10T10:30:00Z"),
				isAllDay: false,
				timezone: "America/Los_Angeles",
			},
			[
				{ kind: "BEFORE_START", minutes: 60 },
				{ kind: "BEFORE_START", minutes: 0 },
			],
		);
		expect(dates.map((date) => date.toISOString())).toEqual([
			"2030-03-10T09:30:00.000Z",
			"2030-03-10T10:30:00.000Z",
		]);
	});
	it("deduplicates coincident absolute and relative delivery times", () => {
		const dates = reminderTimes(
			{
				startsAt: new Date("2030-01-01T00:00:00Z"),
				isAllDay: false,
				timezone: "Asia/Shanghai",
			},
			[
				{ kind: "ABSOLUTE", at: "2030-01-01T08:00:00+08:00" },
				{ kind: "BEFORE_START", minutes: 0 },
			],
		);
		expect(dates).toHaveLength(1);
		expect(dates[0]?.toISOString()).toBe("2030-01-01T00:00:00.000Z");
	});
	it("rejects duplicate normalized dates, invalid clocks and timing-kind mismatches", () => {
		expect(
			customerScheduleReminders.safeParse([
				{ kind: "ABSOLUTE", at: "2030-01-01T08:00:00+08:00" },
				{ kind: "ABSOLUTE", at: "2030-01-01T00:00:00Z" },
			]).success,
		).toBe(false);
		expect(
			customerScheduleReminders.safeParse([
				{ kind: "ALL_DAY", daysBefore: 0, time: "24:00" },
			]).success,
		).toBe(false);
		const timing = z
			.object({ isAllDay: z.boolean(), reminders: customerScheduleReminders })
			.superRefine((value, ctx) =>
				validateCustomerScheduleReminders(value.reminders, value.isAllDay, ctx),
			);
		expect(
			timing.safeParse({
				isAllDay: true,
				reminders: [{ kind: "BEFORE_START", minutes: 15 }],
			}).success,
		).toBe(false);
		expect(
			timing.safeParse({
				isAllDay: false,
				reminders: [{ kind: "ALL_DAY", daysBefore: 1 }],
			}).success,
		).toBe(false);
		expect(
			timing.safeParse({
				isAllDay: false,
				reminders: [{ kind: "BEFORE_START", minutes: 15 }],
			}).success,
		).toBe(true);
		expect(() =>
			reminderTimes(
				{
					startsAt: new Date("2030-01-01T01:00:00Z"),
					isAllDay: true,
					timezone: "Asia/Shanghai",
				},
				[{ kind: "ALL_DAY", daysBefore: 0 }],
			),
		).toThrow("UTC day boundaries");
	});
});

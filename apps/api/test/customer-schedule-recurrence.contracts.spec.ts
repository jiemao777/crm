import { describe, expect, it } from "bun:test";
import { z } from "zod";
import {
	customerScheduleRecurrence,
	customerScheduleRecurrenceTiming,
	validateCustomerScheduleRecurrence,
} from "../src/companies/customer-schedule-recurrence.contracts";

const input = z
	.object({
		recurrence: customerScheduleRecurrence.nullable(),
		startsAt: z.iso.datetime({ offset: true }),
		isAllDay: z.boolean(),
		timezone: z.enum(["UTC", "Asia/Shanghai", "America/Los_Angeles"]),
	})
	.superRefine((value, ctx) =>
		validateCustomerScheduleRecurrence(
			value.recurrence,
			value.startsAt,
			value.isAllDay,
			value.timezone,
			ctx,
		),
	);

describe("customer schedule recurrence validation", () => {
	it("reports malformed timing as validation errors without throwing", () => {
		const timing = {
			recurrence: { unit: "DAY", interval: 1, until: "2030-01-02" },
			startsAt: "2030-01-01T00:00:00Z",
			isAllDay: false,
			timezone: "UTC",
		};
		for (const invalid of [
			{ ...timing, startsAt: "invalid" },
			{ ...timing, startsAt: "invalid", isAllDay: true },
			{ ...timing, timezone: "Invalid/Timezone" },
		]) {
			const result = customerScheduleRecurrenceTiming.safeParse(invalid);
			expect(result.success).toBe(false);
		}
	});
	it("rejects invalid units, intervals and calendar dates", () => {
		for (const rule of [
			{ unit: "YEAR", interval: 1 },
			{ unit: "DAY", interval: 0 },
			{ unit: "DAY", interval: 1.5 },
			{ unit: "DAY", interval: 366 },
			{ unit: "DAY", interval: 1, until: "2030-02-30" },
			{ unit: "DAY", interval: 1, unsupported: true },
		])
			expect(customerScheduleRecurrence.safeParse(rule).success).toBe(false);
	});

	it("uses the stored timezone for timed first-occurrence boundaries", () => {
		const value = {
			recurrence: { unit: "WEEK", interval: 2, until: "2030-01-01" },
			startsAt: "2030-01-01T20:00:00Z",
			isAllDay: false,
			timezone: "Asia/Shanghai",
		};
		const rejected = input.safeParse(value);
		expect(rejected.success).toBe(false);
		if (!rejected.success)
			expect(rejected.error.issues[0]?.path).toEqual(["recurrence", "until"]);
		expect(
			input.safeParse({ ...value, timezone: "America/Los_Angeles" }).success,
		).toBe(true);
		expect(
			input.safeParse({
				...value,
				recurrence: { ...value.recurrence, until: "2030-01-02" },
			}).success,
		).toBe(true);
	});

	it("keeps all-day dates independent of timezone and accepts no end date", () => {
		const value = {
			recurrence: { unit: "MONTH", interval: 1, until: "2030-01-01" },
			startsAt: "2030-01-01T00:00:00Z",
			isAllDay: true,
			timezone: "America/Los_Angeles",
		};
		expect(input.safeParse(value).success).toBe(true);
		expect(
			input.safeParse({
				...value,
				recurrence: { ...value.recurrence, until: "2029-12-31" },
			}).success,
		).toBe(false);
		expect(
			input.safeParse({ ...value, recurrence: { unit: "DAY", interval: 1 } })
				.success,
		).toBe(true);
		expect(input.safeParse({ ...value, recurrence: null }).success).toBe(true);
	});
});

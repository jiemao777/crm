import { Temporal } from "@js-temporal/polyfill";
import type { z } from "zod";
import { customerScheduleExclusions } from "./customer-schedule-exclusions.contracts";
import type { customerScheduleRecurrence } from "./customer-schedule-recurrence.contracts";
import { customerScheduleRecurrenceDate } from "./customer-schedule-recurrence-date";

export function customerScheduleOccurrence(
	schedule: {
		startsAt: Date;
		endsAt: Date;
		isAllDay: boolean;
		timezone: string;
		recurrence: z.infer<typeof customerScheduleRecurrence>;
		excludedOccurrences?: unknown;
	},
	index: number,
): { startsAt: Date; endsAt: Date } | null {
	const start = Temporal.Instant.from(schedule.startsAt.toISOString());
	const end = Temporal.Instant.from(schedule.endsAt.toISOString());
	if (Temporal.Instant.compare(end, start) <= 0)
		throw new RangeError("Occurrence end must follow start");
	const zone = schedule.isAllDay ? "UTC" : schedule.timezone;
	const localStart = start.toZonedDateTimeISO(zone);
	const date = customerScheduleRecurrenceDate(
		localStart.toPlainDate().toString(),
		schedule.recurrence,
		index,
	);
	if (!date) return null;
	if (
		customerScheduleExclusions
			.parse(schedule.excludedOccurrences ?? [])
			.includes(index)
	)
		return null;
	if (index === 0)
		return {
			startsAt: new Date(schedule.startsAt),
			endsAt: new Date(schedule.endsAt),
		};
	const target = Temporal.PlainDate.from(date);
	const nextStart = target
		.toPlainDateTime(localStart.toPlainTime())
		.toZonedDateTime(zone, { disambiguation: "compatible" })
		.toInstant();
	const nextEnd = Temporal.Instant.fromEpochNanoseconds(
		nextStart.epochNanoseconds + end.epochNanoseconds - start.epochNanoseconds,
	);
	return {
		startsAt: new Date(nextStart.epochMilliseconds),
		endsAt: new Date(nextEnd.epochMilliseconds),
	};
}

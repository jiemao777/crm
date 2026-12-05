import { Temporal } from "@js-temporal/polyfill";
import type { z } from "zod";
import { customerScheduleReminders } from "./customer-schedule-reminders.contracts";

export function customerScheduleReminderTimes(
	occurrence: { startsAt: Date; isAllDay: boolean; timezone: string },
	raw: z.input<typeof customerScheduleReminders>,
): Date[] {
	const rules = customerScheduleReminders.parse(raw);
	const start = Temporal.Instant.from(occurrence.startsAt.toISOString());
	const instants = new Map<string, Date>();
	for (const rule of rules) {
		let instant: Temporal.Instant;
		if (rule.kind === "ABSOLUTE") instant = Temporal.Instant.from(rule.at);
		else if (rule.kind === "BEFORE_START") {
			if (occurrence.isAllDay)
				throw new RangeError("All-day reminders require a local calendar date");
			instant = start.subtract({ minutes: rule.minutes });
		} else {
			if (!occurrence.isAllDay)
				throw new RangeError("Timed reminders require an elapsed offset");
			if (start.epochMilliseconds % 86400000 !== 0)
				throw new RangeError("All-day dates require UTC day boundaries");
			const date = start
				.toZonedDateTimeISO("UTC")
				.toPlainDate()
				.subtract({ days: rule.daysBefore });
			instant = date
				.toPlainDateTime(Temporal.PlainTime.from(rule.time))
				.toZonedDateTime(occurrence.timezone, { disambiguation: "compatible" })
				.toInstant();
		}
		const date = new Date(instant.epochMilliseconds);
		instants.set(date.toISOString(), date);
	}
	return [...instants.values()].sort(
		(left, right) => left.getTime() - right.getTime(),
	);
}

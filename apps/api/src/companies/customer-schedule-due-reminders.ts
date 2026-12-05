import { Temporal } from "@js-temporal/polyfill";
import type { z } from "zod";
import { customerScheduleOccurrencePage } from "./customer-schedule-occurrence-page";
import type { customerScheduleRecurrence } from "./customer-schedule-recurrence.contracts";
import { customerScheduleReminderTimes } from "./customer-schedule-reminder-times";
import { customerScheduleReminderTiming } from "./customer-schedule-reminders.contracts";

export function customerScheduleDueReminders(
	schedule: {
		startsAt: Date;
		endsAt: Date;
		isAllDay: boolean;
		timezone: string;
		recurrence: z.infer<typeof customerScheduleRecurrence> | null;
		excludedOccurrences?: unknown;
		reminders: z.input<typeof customerScheduleReminderTiming>["reminders"];
	},
	from: Date,
	to: Date,
) {
	if (
		!Number.isFinite(from.getTime()) ||
		!Number.isFinite(to.getTime()) ||
		to <= from ||
		to.getTime() - from.getTime() > 86400000
	)
		throw new RangeError(
			"Reminder scan requires a positive window of at most one day",
		);
	const { reminders } = customerScheduleReminderTiming.parse(schedule);
	const due = new Map<string, { occurrenceStartsAt: Date; reminderAt: Date }>();
	for (const rule of reminders) {
		let startFrom: Date;
		let startTo: Date;
		if (rule.kind === "BEFORE_START") {
			startFrom = new Date(from.getTime() + rule.minutes * 60000);
			startTo = new Date(to.getTime() + rule.minutes * 60000);
		} else if (rule.kind === "ALL_DAY") {
			const first = Temporal.Instant.from(from.toISOString())
				.toZonedDateTimeISO(schedule.timezone)
				.toPlainDate()
				.add({ days: rule.daysBefore - 1 });
			const last = Temporal.Instant.from(to.toISOString())
				.toZonedDateTimeISO(schedule.timezone)
				.toPlainDate()
				.add({ days: rule.daysBefore + 2 });
			startFrom = new Date(
				first.toPlainDateTime("00:00").toZonedDateTime("UTC").epochMilliseconds,
			);
			startTo = new Date(
				last.toPlainDateTime("00:00").toZonedDateTime("UTC").epochMilliseconds,
			);
		} else {
			const reminderAt = new Date(rule.at);
			if (reminderAt >= from && reminderAt < to)
				due.set(
					`${schedule.startsAt.toISOString()}:${reminderAt.toISOString()}`,
					{ occurrenceStartsAt: schedule.startsAt, reminderAt },
				);
			continue;
		}
		const items = schedule.recurrence
			? customerScheduleOccurrencePage(
					{ ...schedule, recurrence: schedule.recurrence },
					{ from: startFrom, to: startTo, limit: 10, cursor: null },
				).items
			: [{ startsAt: schedule.startsAt }];
		for (const occurrence of items) {
			for (const reminderAt of customerScheduleReminderTimes(
				{ ...schedule, startsAt: occurrence.startsAt },
				[rule],
			)) {
				if (reminderAt >= from && reminderAt < to)
					due.set(
						`${occurrence.startsAt.toISOString()}:${reminderAt.toISOString()}`,
						{ occurrenceStartsAt: occurrence.startsAt, reminderAt },
					);
			}
		}
	}
	return [...due.values()].sort(
		(left, right) =>
			left.reminderAt.getTime() - right.reminderAt.getTime() ||
			left.occurrenceStartsAt.getTime() - right.occurrenceStartsAt.getTime(),
	);
}

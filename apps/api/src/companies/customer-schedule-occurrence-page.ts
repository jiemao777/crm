import { Temporal } from "@js-temporal/polyfill";
import { customerScheduleOccurrence } from "./customer-schedule-occurrence";
import { customerScheduleRecurrence } from "./customer-schedule-recurrence.contracts";

export function nextCustomerScheduleOccurrence(
	schedule: Parameters<typeof customerScheduleOccurrence>[0],
	from: Date,
) {
	const zone = schedule.isAllDay ? "UTC" : schedule.timezone;
	const final = Temporal.ZonedDateTime.from({
		timeZone: zone,
		year: 9999,
		month: 12,
		day: 31,
		hour: 23,
		minute: 59,
		second: 59,
		millisecond: 999,
	});
	const to = new Date(final.epochMilliseconds);
	if (from >= to) return null;
	return (
		customerScheduleOccurrencePage(schedule, {
			from,
			to,
			limit: 1,
			includeOngoing: true,
		}).items[0] ?? null
	);
}

export function customerScheduleOccurrencePage(
	schedule: Parameters<typeof customerScheduleOccurrence>[0],
	input: {
		from: Date;
		to: Date;
		limit: number;
		cursor?: number | null;
		includeOngoing?: boolean;
	},
) {
	if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100)
		throw new RangeError("Occurrence page size must be between 1 and 100");
	if (
		input.cursor != null &&
		(!Number.isSafeInteger(input.cursor) || input.cursor < 0)
	)
		throw new RangeError("Invalid occurrence cursor");
	const from = Temporal.Instant.from(input.from.toISOString());
	const to = Temporal.Instant.from(input.to.toISOString());
	if (Temporal.Instant.compare(to, from) <= 0)
		throw new RangeError("Occurrence range must have positive duration");
	const rule = customerScheduleRecurrence.parse(schedule.recurrence);
	const zone = schedule.isAllDay ? "UTC" : schedule.timezone;
	const first = Temporal.Instant.from(schedule.startsAt.toISOString())
		.toZonedDateTimeISO(zone)
		.toPlainDate();
	const firstIndexAt = (day: Temporal.PlainDate) => {
		const distance =
			rule.unit === "MONTH"
				? (day.year - first.year) * 12 + day.month - first.month
				: first.until(day).days;
		return Math.floor(
			distance / (rule.interval * (rule.unit === "WEEK" ? 7 : 1)),
		);
	};
	let lastIndex = firstIndexAt(to.toZonedDateTimeISO(zone).toPlainDate());
	if (rule.until) {
		const final = Temporal.PlainDate.from(rule.until);
		const distance =
			rule.unit === "MONTH"
				? (final.year - first.year) * 12 + final.month - first.month
				: first.until(final).days;
		lastIndex = Math.min(
			lastIndex,
			Math.floor(distance / (rule.interval * (rule.unit === "WEEK" ? 7 : 1))),
		);
	}
	const items: Array<{ index: number; startsAt: Date; endsAt: Date }> = [];
	const localFrom = from.toZonedDateTimeISO(zone).toPlainDate();
	const durationDays = first.until(
		Temporal.Instant.from(schedule.endsAt.toISOString())
			.toZonedDateTimeISO(zone)
			.toPlainDate(),
	).days;
	const earliest = input.includeOngoing
		? localFrom.subtract({ days: Math.max(0, durationDays) + 1 })
		: localFrom;
	const firstIndex = Math.max(
		0,
		firstIndexAt(earliest) - 1,
		(input.cursor ?? -1) + 1,
	);
	for (let index = firstIndex; index <= lastIndex; index++) {
		const occurrence = customerScheduleOccurrence(schedule, index);
		if (!occurrence) continue;
		if (occurrence.startsAt >= input.to) break;
		if (
			input.includeOngoing
				? occurrence.endsAt <= input.from
				: occurrence.startsAt < input.from
		)
			continue;
		items.push({ index, ...occurrence });
		if (items.length > input.limit) break;
	}
	return {
		items: items.slice(0, input.limit),
		nextCursor:
			items.length > input.limit
				? (items[input.limit - 1]?.index ?? null)
				: null,
	};
}

import { zonedDateFormat } from "@crm/db/zoned-date-format";

export type ScheduleRange = {
	startsAt: string | Date;
	endsAt: string | Date;
	isAllDay: boolean;
};

export type ScheduleRangeOptions = {
	locale: string;
	language: "zh" | "zh-Hant" | "en";
	now: Date;
	timeZone?: string;
};

export function scheduleRangeLabel(
	range: ScheduleRange,
	{ locale, language, now, timeZone }: ScheduleRangeOptions,
): string {
	const zh = language !== "en";
	const start = new Date(range.startsAt);
	const rawEnd = new Date(range.endsAt);
	const end = new Date(
		range.isAllDay ? rawEnd.getTime() - 1 : rawEnd.getTime(),
	);
	const zone = range.isAllDay
		? "UTC"
		: (timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone);
	const year = zonedDateFormat("en", { year: "numeric", timeZone: zone });
	const thisYear = year.format(now);
	const withYear =
		year.format(start) !== thisYear || year.format(end) !== thisYear;
	const day = zonedDateFormat(locale, {
		...(withYear ? { year: "numeric" } : {}),
		month: "short",
		day: "numeric",
		timeZone: zone,
	});
	const first = day.format(start);
	const last = day.format(end);
	if (range.isAllDay) {
		const allDay = zh ? "全天" : "All day";
		return first === last
			? `${first} · ${allDay}`
			: `${first} – ${last} · ${allDay}`;
	}
	const time = zonedDateFormat(locale, {
		hour: "2-digit",
		minute: "2-digit",
		timeZone: zone,
	});
	return first === last
		? `${first} ${time.format(start)}–${time.format(end)}`
		: `${first} ${time.format(start)} – ${last} ${time.format(end)}`;
}

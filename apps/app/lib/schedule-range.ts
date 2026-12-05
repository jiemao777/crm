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

function sameDay(a: Date, b: Date, zone: { timeZone?: string }): boolean {
	const format = new Intl.DateTimeFormat("en-CA", {
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		...zone,
	});
	return format.format(a) === format.format(b);
}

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
		? ({ timeZone: "UTC" } as const)
		: timeZone
			? ({ timeZone } as const)
			: {};
	const withYear =
		new Intl.DateTimeFormat("en", { year: "numeric", ...zone }).format(
			start,
		) !==
		new Intl.DateTimeFormat("en", { year: "numeric", ...zone }).format(now);
	const day = new Intl.DateTimeFormat(locale, {
		...(withYear ? { year: "numeric" } : {}),
		month: "short",
		day: "numeric",
		...zone,
	});
	const time = new Intl.DateTimeFormat(locale, {
		hour: "2-digit",
		minute: "2-digit",
		...zone,
	});
	const allDay = zh ? "全天" : "All day";
	if (range.isAllDay)
		return sameDay(start, end, zone)
			? `${day.format(start)} · ${allDay}`
			: `${day.format(start)} – ${day.format(end)} · ${allDay}`;
	if (sameDay(start, end, zone))
		return `${day.format(start)} ${time.format(start)}–${time.format(end)}`;
	return `${day.format(start)} ${time.format(start)} – ${day.format(end)} ${time.format(end)}`;
}

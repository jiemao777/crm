const DAY = 24 * 60 * 60 * 1000;

export function allDayLocalDate(iso: string): Date {
	const date = new Date(iso);
	return new Date(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export function formatMeetingRange(
	startsAt: string,
	endsAt: string,
	isAllDay: boolean,
	locale: string,
	allDay: string,
): string {
	const start = new Date(startsAt);
	const end = new Date(endsAt);

	if (isAllDay) {
		const day = new Intl.DateTimeFormat(locale, {
			month: "short",
			day: "numeric",
			timeZone: "UTC",
		});
		const last = new Date(Math.max(start.getTime(), end.getTime() - DAY));
		return last.getTime() > start.getTime()
			? `${day.format(start)} – ${day.format(last)} · ${allDay}`
			: `${day.format(start)} · ${allDay}`;
	}

	const range = new Intl.DateTimeFormat(locale, {
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
	});
	const time = new Intl.DateTimeFormat(locale, {
		hour: "numeric",
		minute: "2-digit",
	});
	return start.toDateString() === end.toDateString()
		? `${range.format(start)} – ${time.format(end)}`
		: `${range.format(start)} – ${range.format(end)}`;
}

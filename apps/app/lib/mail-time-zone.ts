import { zonedDateFormat } from "@crm/db/zoned-date-format";

function calendarKey(value: Date, timeZone: string) {
	const format = zonedDateFormat("en-CA", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	});
	const key = format.format(value);
	if (/^\d{4}-\d{2}-\d{2}$/.test(key)) return key;
	const parts = Object.fromEntries(
		format.formatToParts(value).map(({ type, value }) => [type, value]),
	);
	return `${parts.year?.padStart(4, "0")}-${parts.month}-${parts.day}`;
}

export function mailCalendarDay(value: Date, timeZone: string) {
	const key = calendarKey(value, timeZone);
	const [year = 0, month = 1, day = 1] = key.split("-").map(Number);
	return { year, month, day, key };
}

export function shiftMailCalendarDay(key: string, days: number) {
	const date = new Date(`${key}T00:00:00Z`);
	date.setUTCDate(date.getUTCDate() + days);
	return date.toISOString().slice(0, 10);
}

function offset(at: number, timeZone: string) {
	const parts = Object.fromEntries(
		zonedDateFormat("en-US", {
			timeZone,
			hourCycle: "h23",
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
			hour: "2-digit",
			minute: "2-digit",
			second: "2-digit",
		})
			.formatToParts(new Date(at))
			.map((part) => [part.type, Number(part.value)]),
	);
	return (
		Date.UTC(
			parts.year ?? 0,
			(parts.month ?? 1) - 1,
			parts.day ?? 1,
			parts.hour ?? 0,
			parts.minute ?? 0,
			parts.second ?? 0,
		) -
		at +
		(at % 1000)
	);
}

export function mailDayStart(key: string, timeZone: string) {
	const wall = Date.parse(`${key}T00:00:00Z`);
	if (!Number.isFinite(wall)) return new Date(Number.NaN);
	const at = wall - offset(wall, timeZone);
	if (
		calendarKey(new Date(at), timeZone) === key &&
		calendarKey(new Date(at - 1), timeZone) < key
	)
		return new Date(at);

	let low = wall - 86400000;
	let high = wall + 86400000;
	while (high - low > 1) {
		const mid = Math.floor((high + low) / 2);
		if (calendarKey(new Date(mid), timeZone) < key) low = mid;
		else high = mid;
	}
	return new Date(high);
}

export function browserTimeZone() {
	return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function mailTimeZoneLabel(timeZone: string, now = new Date()) {
	const offset = zonedDateFormat("en-US", {
		timeZone,
		timeZoneName: "shortOffset",
	})
		.formatToParts(now)
		.find((part) => part.type === "timeZoneName")?.value;
	return offset ? `${timeZone} (${offset})` : timeZone;
}

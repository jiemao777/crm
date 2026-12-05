const dayFormats = new Map<string, Intl.DateTimeFormat>();

function dayFormat(timeZone: string) {
	let format = dayFormats.get(timeZone);
	if (!format) {
		format = new Intl.DateTimeFormat("en-CA", {
			timeZone,
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
		});
		dayFormats.set(timeZone, format);
	}
	return format;
}

export function mailCalendarDay(value: Date, timeZone: string) {
	const [year = 0, month = 1, day = 1] = dayFormat(timeZone)
		.format(value)
		.split("-")
		.map(Number);
	return { year, month, day, key: dayFormat(timeZone).format(value) };
}

export function shiftMailCalendarDay(key: string, days: number) {
	const [year = 0, month = 1, day = 1] = key.split("-").map(Number);
	return new Date(Date.UTC(year, month - 1, day + days))
		.toISOString()
		.slice(0, 10);
}

function offset(at: number, timeZone: string) {
	const parts = Object.fromEntries(
		new Intl.DateTimeFormat("en-US", {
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
	const [year = 0, month = 1, day = 1] = key.split("-").map(Number);
	const wall = Date.UTC(year, month - 1, day);
	let at = wall - offset(wall, timeZone);
	at = wall - offset(at, timeZone);
	return new Date(at);
}

export function browserTimeZone() {
	return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

export function mailTimeZoneLabel(timeZone: string, now = new Date()) {
	const offset = new Intl.DateTimeFormat("en-US", {
		timeZone,
		timeZoneName: "shortOffset",
	})
		.formatToParts(now)
		.find((part) => part.type === "timeZoneName")?.value;
	return offset ? `${timeZone} (${offset})` : timeZone;
}

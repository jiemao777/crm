const formats = new Map<string, Intl.DateTimeFormat>();
const MAX_FORMATS = 128;

export function zonedDateFormat(
	locale: string,
	options: Intl.DateTimeFormatOptions & { timeZone: string },
) {
	const key = JSON.stringify([locale, options]);
	const existing = formats.get(key);
	if (existing) return existing;
	const format = new Intl.DateTimeFormat(locale, options);
	if (formats.size >= MAX_FORMATS) {
		const oldest = formats.keys().next().value;
		if (oldest !== undefined) formats.delete(oldest);
	}
	formats.set(key, format);
	return format;
}

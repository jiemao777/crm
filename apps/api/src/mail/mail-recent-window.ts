const HOUR_MS = 60 * 60 * 1000;

export function recentMailSince(
	days: number,
	timeZone = "UTC",
	now = new Date(),
): Date {
	const formatter = new Intl.DateTimeFormat("en-CA", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	});
	const [year, month, day] = formatter.format(now).split("-").map(Number);
	const midnight = Date.UTC(
		year ?? 0,
		(month ?? 1) - 1,
		(day ?? 1) - (days - 1),
	);
	const target = new Date(midnight).toISOString().slice(0, 10);
	let low = midnight - 15 * HOUR_MS;
	let high = midnight + 15 * HOUR_MS;
	while (high - low > 1) {
		const middle = Math.floor((low + high) / 2);
		if (formatter.format(new Date(middle)) < target) low = middle;
		else high = middle;
	}
	return new Date(high);
}

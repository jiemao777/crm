export function customerPoolClaimWindow(
	now: Date,
	timezone: string,
	period: "DAY" | "WEEK" | "MONTH" | "YEAR",
	weekStartsOn: number,
) {
	if (
		!Number.isFinite(now.getTime()) ||
		!Number.isInteger(weekStartsOn) ||
		weekStartsOn < 0 ||
		weekStartsOn > 6
	)
		throw new Error("Invalid claim window input");
	const formatter = new Intl.DateTimeFormat("en-CA", {
		timeZone: timezone,
		calendar: "gregory",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	});
	function key(timestamp: number) {
		const parts = formatter.formatToParts(new Date(timestamp));
		const part = (name: string) =>
			Number(parts.find((item) => item.type === name)?.value);
		const year = part("year"),
			month = part("month"),
			day = part("day");
		const localDate = new Date(0);
		localDate.setUTCFullYear(year, month - 1, day);
		const ordinal = localDate.getTime() / 86400000;
		switch (period) {
			case "DAY":
				return ordinal;
			case "WEEK":
				return Math.floor((ordinal + 4 - weekStartsOn) / 7);
			case "MONTH":
				return year * 12 + month - 1;
			case "YEAR":
				return year;
		}
	}
	const current = key(now.getTime());
	const span = 400 * 86400000;
	function boundary(
		lower: number,
		upper: number,
		before: (value: number) => boolean,
	) {
		while (upper - lower > 1) {
			const middle = Math.floor((lower + upper) / 2);
			if (before(key(middle))) lower = middle;
			else upper = middle;
		}
		return new Date(upper);
	}
	return {
		start: boundary(
			now.getTime() - span,
			now.getTime(),
			(value) => value < current,
		),
		end: boundary(
			now.getTime(),
			now.getTime() + span,
			(value) => value === current,
		),
	};
}

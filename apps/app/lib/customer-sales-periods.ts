type Period = "WEEK" | "MONTH" | "QUARTER" | "YEAR";

export function customerSalesPeriods(
	from: string,
	until: string,
	timezone: string,
	period: Period,
	weekStartsOn: number,
	maximum = 500,
): string[] | null {
	const startTime = new Date(from).getTime(),
		endTime = new Date(until).getTime();
	if (
		!Number.isFinite(startTime) ||
		!Number.isFinite(endTime) ||
		startTime >= endTime ||
		!Number.isInteger(weekStartsOn) ||
		weekStartsOn < 0 ||
		weekStartsOn > 6 ||
		!Number.isInteger(maximum) ||
		maximum < 1
	)
		throw new Error("Invalid sales period input");
	const formatter = new Intl.DateTimeFormat("en", {
		timeZone: timezone,
		calendar: "gregory",
		numberingSystem: "latn",
		year: "numeric",
		month: "numeric",
		day: "numeric",
	});
	const localDate = (timestamp: number) => {
		const parts = formatter.formatToParts(new Date(timestamp));
		const part = (name: string) =>
			Number(parts.find((item) => item.type === name)?.value);
		const result = new Date(0);
		result.setUTCFullYear(part("year"), part("month") - 1, part("day"));
		return result;
	};
	const current = localDate(startTime),
		last = localDate(endTime - 1);
	if (period === "WEEK")
		current.setUTCDate(
			current.getUTCDate() - ((current.getUTCDay() - weekStartsOn + 7) % 7),
		);
	else {
		current.setUTCDate(1);
		if (period === "QUARTER")
			current.setUTCMonth(Math.floor(current.getUTCMonth() / 3) * 3);
		if (period === "YEAR") current.setUTCMonth(0);
	}
	const rows: string[] = [];
	while (current <= last) {
		if (rows.length >= maximum) return null;
		rows.push(
			`${String(current.getUTCFullYear()).padStart(4, "0")}-${String(current.getUTCMonth() + 1).padStart(2, "0")}-${String(current.getUTCDate()).padStart(2, "0")}`,
		);
		if (period === "WEEK") current.setUTCDate(current.getUTCDate() + 7);
		else if (period === "YEAR")
			current.setUTCFullYear(current.getUTCFullYear() + 1);
		else
			current.setUTCMonth(
				current.getUTCMonth() + (period === "QUARTER" ? 3 : 1),
			);
	}
	return rows;
}

export function customerSalesZeroPeriods(
	periods: readonly string[],
	rows: readonly { period: string; amount: string; orderCount: string }[],
) {
	const values = new Map(rows.map((row) => [row.period, row]));
	return periods.map(
		(period) =>
			values.get(period) ?? { period, amount: "0.00", orderCount: "0" },
	);
}

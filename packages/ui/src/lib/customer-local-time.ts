export function customerLocalTime(
	timeZone: string | null | undefined,
	now = new Date(),
): string | null {
	if (!timeZone) return null;
	try {
		const parts = new Intl.DateTimeFormat("en-GB", {
			timeZone,
			hour: "2-digit",
			minute: "2-digit",
			hourCycle: "h23",
			timeZoneName: "shortOffset",
		}).formatToParts(now);
		const part = (type: Intl.DateTimeFormatPartTypes) =>
			parts.find((value) => value.type === type)?.value;
		const offset = part("timeZoneName")?.replace("GMT", "UTC");
		return offset
			? `${part("hour")}:${part("minute")} ${offset === "UTC" ? "UTC+0" : offset}`
			: null;
	} catch {
		return null;
	}
}

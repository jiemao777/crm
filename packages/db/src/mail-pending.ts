import { zonedDateFormat } from "./zoned-date-format";

export function mailWallTime(at: Date, timeZone: string) {
	const parts = zonedDateFormat("en-CA", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
	}).formatToParts(at);
	const part = (name: Intl.DateTimeFormatPartTypes) =>
		parts.find((row) => row.type === name)?.value ?? "";
	return {
		date: `${part("year")}-${part("month")}-${part("day")}`,
		time: `${part("hour")}:${part("minute")}`,
	};
}

export function mailPendingInstant(
	date: string,
	time: string,
	timeZone: string,
) {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time))
		throw new Error("请选择有效的日期和时间。");
	const wall = Date.parse(`${date}T${time}:00Z`);
	if (!Number.isFinite(wall)) throw new Error("请选择有效的日期和时间。");
	if (new Date(wall).toISOString().slice(0, 16) !== `${date}T${time}`)
		throw new Error("请选择有效的日期和时间。");
	let instant = wall;
	for (let attempt = 0; attempt < 4; attempt++) {
		const observed = mailWallTime(new Date(instant), timeZone);
		const difference =
			wall - Date.parse(`${observed.date}T${observed.time}:00Z`);
		if (!difference) return new Date(instant);
		instant += difference;
	}
	throw new Error("该时间在所选时区不存在，请重新选择。");
}

export function mailPendingPresets(now: Date, timeZone: string) {
	const today = mailWallTime(now, timeZone).date;
	const calendar = new Date(`${today}T12:00:00Z`);
	const weekday = (calendar.getUTCDay() + 6) % 7;
	return [
		{
			key: "today",
			label: "今天稍晚",
			english: "Later today",
			days: 0,
			time: "16:00",
		},
		{
			key: "tomorrow",
			label: "明天",
			english: "Tomorrow",
			days: 1,
			time: "08:00",
		},
		{
			key: "week",
			label: "本周稍晚",
			english: "Later this week",
			days: 4 - weekday,
			time: "08:00",
		},
		{
			key: "weekend",
			label: "本周末",
			english: "This weekend",
			days: 5 - weekday,
			time: "08:00",
		},
		{
			key: "next-week",
			label: "下周",
			english: "Next week",
			days: 7 - weekday,
			time: "08:00",
		},
	].map((preset) => {
		const date = new Date(calendar);
		date.setUTCDate(date.getUTCDate() + preset.days);
		const at = mailPendingInstant(
			date.toISOString().slice(0, 10),
			preset.time,
			timeZone,
		);
		return { ...preset, at, disabled: at <= now };
	});
}

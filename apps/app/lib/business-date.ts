export const SHANGHAI_TIME_ZONE = "Asia/Shanghai";

const shanghaiCalendar = new Intl.DateTimeFormat("en-CA", {
	timeZone: SHANGHAI_TIME_ZONE,
	year: "numeric",
	month: "2-digit",
	day: "2-digit",
});

export function shanghaiDate(now = new Date()): string {
	return shanghaiCalendar.format(now);
}

const calendarMonthDay = new Intl.DateTimeFormat("zh-CN", {
	timeZone: "UTC",
	month: "2-digit",
	day: "2-digit",
});

export function formatBusinessCalendarDay(iso: string): string {
	return calendarMonthDay.format(new Date(iso));
}

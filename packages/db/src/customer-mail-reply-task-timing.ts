import { customerMailReplyTaskEffectiveTime } from "./customer-mail-reply-task.contracts";
import { zonedDateFormat } from "./zoned-date-format";

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function customerMailReplyTiming(input: {
	receivedAt: Date | null;
	effectiveTime: unknown;
	deadlineMinutes: number;
	reminderMinutes: number;
}) {
	if (!input.receivedAt || !Number.isFinite(input.receivedAt.getTime()))
		return {
			eligible: false as const,
			reason: "RECEIVED_TIME_UNKNOWN" as const,
		};
	const parsed = customerMailReplyTaskEffectiveTime.safeParse(
		input.effectiveTime,
	);
	if (
		!parsed.success ||
		!Number.isInteger(input.deadlineMinutes) ||
		input.deadlineMinutes <= 0 ||
		input.deadlineMinutes > 2147483647 ||
		!Number.isInteger(input.reminderMinutes) ||
		input.reminderMinutes < 0 ||
		input.reminderMinutes > 2147483647
	)
		return { eligible: false as const, reason: "TIMING_INVALID" as const };
	const schedule = parsed.data;
	const parts = zonedDateFormat("en-US", {
		timeZone: schedule.timeZone,
		weekday: "short",
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
	}).formatToParts(input.receivedAt);
	const part = (name: Intl.DateTimeFormatPartTypes) =>
		parts.find((entry) => entry.type === name)?.value ?? "";
	const day = weekdays.indexOf(part("weekday")) + 1;
	const minute = Number(part("hour")) * 60 + Number(part("minute"));
	const clock = (value: string) =>
		Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
	const start = clock(schedule.start);
	const end = clock(schedule.end);
	const crossesMidnight = start > end;
	const effectiveDay =
		crossesMidnight && minute <= end ? (day === 1 ? 7 : day - 1) : day;
	if (
		!schedule.weekdays.includes(effectiveDay) ||
		(crossesMidnight
			? minute < start && minute > end
			: minute < start || minute > end)
	)
		return {
			eligible: false as const,
			reason: "OUTSIDE_EFFECTIVE_TIME" as const,
		};
	const dueAt = new Date(
		input.receivedAt.getTime() + input.deadlineMinutes * 60000,
	);
	const reminderAt = new Date(dueAt.getTime() - input.reminderMinutes * 60000);
	if (
		!Number.isFinite(dueAt.getTime()) ||
		!Number.isFinite(reminderAt.getTime())
	)
		return { eligible: false as const, reason: "TIMING_INVALID" as const };
	return {
		eligible: true as const,
		receivedAt: new Date(input.receivedAt.getTime()),
		dueAt,
		reminderAt,
	};
}

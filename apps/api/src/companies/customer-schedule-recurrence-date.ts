import type { z } from "zod";
import { customerScheduleRecurrence } from "./customer-schedule-recurrence.contracts";

export function customerScheduleRecurrenceDate(
	firstDate: string,
	rule: z.infer<typeof customerScheduleRecurrence>,
	index: number,
): string | null {
	const recurrence = customerScheduleRecurrence.parse(rule);
	if (!Number.isSafeInteger(index) || index < 0)
		throw new RangeError("Recurrence index must be a nonnegative safe integer");
	const first = new Date(`${firstDate}T00:00:00.000Z`);
	if (
		!Number.isFinite(first.getTime()) ||
		first.toISOString().slice(0, 10) !== firstDate
	)
		throw new RangeError("Invalid first occurrence date");
	const amount = index * recurrence.interval;
	if (!Number.isSafeInteger(amount))
		throw new RangeError("Recurrence index exceeds supported range");
	const candidate = new Date(first);
	if (recurrence.unit === "MONTH") {
		candidate.setUTCDate(1);
		candidate.setUTCMonth(first.getUTCMonth() + amount);
		if (
			!Number.isFinite(candidate.getTime()) ||
			candidate.getUTCFullYear() > 9999
		)
			throw new RangeError("Occurrence date exceeds supported range");
		const month = candidate.getUTCMonth();
		candidate.setUTCDate(first.getUTCDate());
		if (candidate.getUTCMonth() !== month) return null;
	} else {
		candidate.setUTCDate(
			first.getUTCDate() + amount * (recurrence.unit === "WEEK" ? 7 : 1),
		);
	}
	if (
		!Number.isFinite(candidate.getTime()) ||
		candidate.getUTCFullYear() > 9999
	)
		throw new RangeError("Occurrence date exceeds supported range");
	const date = candidate.toISOString().slice(0, 10);
	return recurrence.until && date > recurrence.until ? null : date;
}

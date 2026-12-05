export type TimelinessTaskRow = {
	status: string;
	dueAt: Date;
	completedAt: Date | null;
};

export type TimelinessRates = {
	onTime: number;
	late: number;
	overdue: number;
	rate: number | null;
};

const COMPLETED = new Set(["DONE", "COMPLETED"]);

export function timelinessRates(
	rows: readonly TimelinessTaskRow[],
	windowStart: Date,
	now: Date,
): TimelinessRates {
	let onTime = 0;
	let late = 0;
	let overdue = 0;
	for (const row of rows) {
		if (row.status === "CANCELED") continue;
		if (row.dueAt < windowStart || row.dueAt > now) continue;
		if (row.completedAt) {
			if (row.completedAt.getTime() <= row.dueAt.getTime()) onTime += 1;
			else late += 1;
			continue;
		}
		if (row.dueAt < now && !COMPLETED.has(row.status)) overdue += 1;
	}
	const total = onTime + late + overdue;
	return { onTime, late, overdue, rate: total === 0 ? null : onTime / total };
}

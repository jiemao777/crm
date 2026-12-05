import { expect, test } from "bun:test";
import { timelinessRates } from "../src/dashboard/workbench-timeliness";

const now = new Date("2026-10-15T12:00:00Z");
const windowStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

test("timeliness counts on-time, late and overdue work over the window", () => {
	expect(timelinessRates([], windowStart, now)).toEqual({
		onTime: 0,
		late: 0,
		overdue: 0,
		rate: null,
	});

	const due = new Date("2026-10-10T09:00:00Z");
	expect(
		timelinessRates(
			[{ status: "COMPLETED", dueAt: due, completedAt: due }],
			windowStart,
			now,
		),
	).toEqual({ onTime: 1, late: 0, overdue: 0, rate: 1 });

	expect(
		timelinessRates(
			[
				{
					status: "COMPLETED",
					dueAt: due,
					completedAt: new Date("2026-10-11T09:00:00Z"),
				},
			],
			windowStart,
			now,
		),
	).toEqual({ onTime: 0, late: 1, overdue: 0, rate: 0 });

	expect(
		timelinessRates(
			[{ status: "PENDING", dueAt: due, completedAt: null }],
			windowStart,
			now,
		),
	).toEqual({ onTime: 0, late: 0, overdue: 1, rate: 0 });

	expect(
		timelinessRates(
			[
				{
					status: "PENDING",
					dueAt: new Date("2026-10-20T09:00:00Z"),
					completedAt: null,
				},
				{ status: "CANCELED", dueAt: due, completedAt: null },
				{
					status: "PENDING",
					dueAt: new Date("2026-09-01T09:00:00Z"),
					completedAt: null,
				},
			],
			windowStart,
			now,
		),
	).toEqual({ onTime: 0, late: 0, overdue: 0, rate: null });

	expect(
		timelinessRates(
			[
				{ status: "COMPLETED", dueAt: due, completedAt: due },
				{
					status: "COMPLETED",
					dueAt: due,
					completedAt: new Date("2026-10-12T09:00:00Z"),
				},
				{ status: "PENDING", dueAt: due, completedAt: null },
			],
			windowStart,
			now,
		),
	).toEqual({ onTime: 1, late: 1, overdue: 1, rate: 1 / 3 });
});

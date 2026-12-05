import { expect, it } from "bun:test";
import { customerScheduleOccurrencesInput } from "../src/companies/customer-schedules.contracts";

const input = {
	companyId: "company",
	scheduleId: "schedule",
	from: "2030-01-01T00:00:00Z",
	to: "2030-01-02T00:00:00Z",
};

it("limits recurrence queries to a bounded positive range and validated paging", () => {
	const parsed = customerScheduleOccurrencesInput.parse(input);
	expect(parsed.pageSize).toBe(10);
	expect(parsed.cursor).toBeNull();
	for (const invalid of [
		{ ...input, to: input.from },
		{ ...input, to: "2029-12-31T00:00:00Z" },
		{ ...input, to: "2032-01-01T00:00:00Z" },
		{ ...input, cursor: -1 },
		{ ...input, cursor: 0.5 },
		{ ...input, cursor: Number.MAX_SAFE_INTEGER },
		{ ...input, cursor: 0 },
		{ ...input, cursor: 0, expectedVersion: 0 },
		{ ...input, pageSize: 0 },
		{ ...input, pageSize: 101 },
		{ ...input, unknown: true },
	])
		expect(customerScheduleOccurrencesInput.safeParse(invalid).success).toBe(
			false,
		);
	expect(
		customerScheduleOccurrencesInput.safeParse({
			...input,
			pageSize: 100,
			cursor: 0,
			expectedVersion: 1,
		}).success,
	).toBe(true);
});

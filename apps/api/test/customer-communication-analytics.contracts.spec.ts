import { expect, test } from "bun:test";
import {
	customerCommunicationAnalyticsInput,
	customerCommunicationReportInput,
} from "../src/companies/customer-communication-analytics.contracts";

const input = {
	companyId: "company",
	from: "2026-01-01T00:00:00Z",
	until: "2026-02-01T00:00:00Z",
	period: "MONTH",
	timezone: "Asia/Shanghai",
	weekStartsOn: 1,
	activityTypes: ["CALL"],
};

test("communication analytics requires explicit valid calendar and activity selections", () => {
	expect(customerCommunicationAnalyticsInput.safeParse(input).success).toBe(
		true,
	);
	for (const change of [
		{ activityTypes: [] },
		{ activityTypes: ["CALL", "CALL"] },
		{ activityTypes: ["UNKNOWN"] },
		{ timezone: "invalid/timezone" },
		{ until: input.from },
		{ weekStartsOn: 7 },
		{ statuses: ["CONFIRMED"] },
	]) {
		expect(
			customerCommunicationAnalyticsInput.safeParse({ ...input, ...change })
				.success,
		).toBe(false);
	}
});

test("communication report enforces an explicit customer selection without allowing mixed scopes", () => {
	expect(
		customerCommunicationReportInput.safeParse({
			...input,
			scope: "ALL",
			companyId: undefined,
		}).success,
	).toBe(true);
	expect(
		customerCommunicationReportInput.safeParse({ ...input, scope: "ALL" })
			.success,
	).toBe(false);
	expect(
		customerCommunicationReportInput.safeParse({
			...input,
			companyId: undefined,
		}).success,
	).toBe(false);
	expect(
		customerCommunicationReportInput.safeParse({
			...input,
			scope: "ALL",
			companyId: undefined,
			until: input.from,
		}).success,
	).toBe(false);
});

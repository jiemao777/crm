import { expect, test } from "bun:test";
import { customerFollowTaskTarget } from "../src/companies/customer-follow-task.contracts";
import { customerFollowTaskTargetWhere } from "../src/companies/customer-follow-task-query";

test("explicit task empty checks use null predicates and reject hidden values", () => {
	for (const field of [
		"customerStageId",
		"customerLevel",
		"website",
		"country",
		"leadSource",
		"purchaseIntent",
		"annualPurchaseBand",
		"customerStarRating",
	] as const) {
		expect(
			customerFollowTaskTargetWhere({
				mode: "AND",
				conditions: [{ field, operator: "is_empty", value: null }],
			}),
		).toEqual({ AND: [{ [field]: null }] });
		expect(
			customerFollowTaskTargetWhere({
				mode: "AND",
				conditions: [{ field, operator: "is_not_empty", value: null }],
			}),
		).toEqual({ AND: [{ NOT: { [field]: null } }] });
		expect(
			customerFollowTaskTarget.safeParse({
				mode: "AND",
				conditions: [{ field, operator: "is_empty", value: "hidden" }],
			}).success,
		).toBe(false);
	}
});

test("rating comparisons reject invalid ratings and comparisons on text fields", () => {
	for (const value of ["0", "6", "3.5", "03", "NaN"])
		expect(
			customerFollowTaskTarget.safeParse({
				mode: "AND",
				conditions: [{ field: "customerStarRating", operator: "eq", value }],
			}).success,
		).toBe(false);
	for (const operator of ["gt", "gte", "lt", "lte"] as const) {
		expect(
			customerFollowTaskTarget.safeParse({
				mode: "AND",
				conditions: [{ field: "customerStarRating", operator, value: null }],
			}).success,
		).toBe(false);
		expect(
			customerFollowTaskTarget.safeParse({
				mode: "AND",
				conditions: [{ field: "customerLevel", operator, value: "3" }],
			}).success,
		).toBe(false);
	}
});

test("purchase task conditions accept only the stored enum choices", () => {
	for (const [field, values] of [
		["purchaseIntent", ["HIGH", "LOW"]],
		["annualPurchaseBand", ["NONE", "USD_1K_TO_5K"]],
	] as const) {
		for (const operator of ["in", "not_in"] as const) {
			expect(
				customerFollowTaskTarget.safeParse({
					mode: "AND",
					conditions: [{ field, operator, value: null, values }],
				}).success,
			).toBe(true);
			expect(
				customerFollowTaskTarget.safeParse({
					mode: "AND",
					conditions: [
						{ field, operator, value: null, values: [...values, "invalid"] },
					],
				}).success,
			).toBe(false);
		}
	}
	for (const field of ["purchaseIntent", "annualPurchaseBand"] as const)
		expect(
			customerFollowTaskTarget.safeParse({
				mode: "AND",
				conditions: [{ field, operator: "eq", value: "invalid" }],
			}).success,
		).toBe(false);
	for (const [field, value] of [
		["purchaseIntent", "HIGH"],
		["annualPurchaseBand", "USD_1K_TO_5K"],
		["annualPurchaseBand", "NONE"],
	] as const)
		expect(
			customerFollowTaskTarget.safeParse({
				mode: "AND",
				conditions: [{ field, operator: "eq", value }],
			}).success,
		).toBe(true);
});

test("website substring conditions reject absent values and unrelated fields", () => {
	for (const operator of ["contains", "not_contains"] as const) {
		for (const condition of [
			{ field: "website", operator, value: null },
			{ field: "country", operator, value: "example" },
		])
			expect(
				customerFollowTaskTarget.safeParse({
					mode: "AND",
					conditions: [condition],
				}).success,
			).toBe(false);
	}
});

test("collection conditions require separate unique values and supported fields", () => {
	for (const condition of [
		{ field: "country", operator: "in", value: null },
		{ field: "country", operator: "in", value: null, values: [] },
		{
			field: "country",
			operator: "in",
			value: null,
			values: ["China", "China"],
		},
		{ field: "country", operator: "in", value: "hidden", values: ["China"] },
		{ field: "website", operator: "in", value: null, values: ["example"] },
		{ field: "country", operator: "eq", value: "China", values: ["hidden"] },
	])
		expect(
			customerFollowTaskTarget.safeParse({
				mode: "AND",
				conditions: [condition],
			}).success,
		).toBe(false);
	for (const field of ["country", "leadSource"] as const)
		expect(
			customerFollowTaskTarget.safeParse({
				mode: "AND",
				conditions: [
					{ field, operator: "in", value: null, values: ["one", "two"] },
				],
			}).success,
		).toBe(true);
});

test("customer type conditions reject invalid enum values and missing equality values", () => {
	for (const condition of [
		{ field: "customerType", operator: "eq", value: "invalid" },
		{ field: "customerType", operator: "eq", value: null },
		{ field: "customerType", operator: "contains", value: "LEAD" },
	])
		expect(
			customerFollowTaskTarget.safeParse({
				mode: "AND",
				conditions: [condition],
			}).success,
		).toBe(false);
	for (const value of ["LEAD", "BUYER", "DISTRIBUTOR", "AGENT", "CUSTOMER"])
		expect(
			customerFollowTaskTarget.safeParse({
				mode: "AND",
				conditions: [{ field: "customerType", operator: "eq", value }],
			}).success,
		).toBe(true);
});

test("required customer types support collections and explicit empty predicates", () => {
	for (const operator of ["in", "not_in"] as const) {
		expect(
			customerFollowTaskTarget.safeParse({
				mode: "AND",
				conditions: [
					{
						field: "customerType",
						operator,
						value: null,
						values: ["LEAD", "CUSTOMER"],
					},
				],
			}).success,
		).toBe(true);
		expect(
			customerFollowTaskTarget.safeParse({
				mode: "AND",
				conditions: [
					{ field: "customerType", operator, value: null, values: ["invalid"] },
				],
			}).success,
		).toBe(false);
	}
	for (const operator of ["is_empty", "is_not_empty"] as const)
		expect(
			customerFollowTaskTarget.safeParse({
				mode: "AND",
				conditions: [{ field: "customerType", operator, value: null }],
			}).success,
		).toBe(true);
});

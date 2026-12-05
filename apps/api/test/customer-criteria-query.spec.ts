import { expect, test } from "bun:test";
import { customerCriteriaWhere } from "../src/companies/customer-criteria-query";

test("compiles explicit SQL null predicates without conflating empty text", () => {
	expect(
		customerCriteriaWhere({
			kind: "condition",
			field: "country",
			operator: "is_null",
		}),
	).toEqual({ country: null });
	expect(
		customerCriteriaWhere({
			kind: "condition",
			field: "leadSource",
			operator: "not_null",
		}),
	).toEqual({ leadSource: { not: null } });
});

test("keeps nested conjunctions and rejects unsupported fields anywhere in the tree", () => {
	const condition = {
		kind: "condition",
		field: "country",
		operator: "is_null",
	};
	expect(
		customerCriteriaWhere({
			kind: "group",
			conjunction: "or",
			children: [condition, { ...condition, operator: "not_null" }],
		}),
	).toEqual({ OR: [{ country: null }, { country: { not: null } }] });
	expect(() =>
		customerCriteriaWhere({
			kind: "group",
			conjunction: "or",
			children: [condition, { ...condition, field: "contacts" }],
		}),
	).toThrow("尚未支持");
});

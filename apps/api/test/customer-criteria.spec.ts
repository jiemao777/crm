import { expect, test } from "bun:test";
import {
	compileCustomerCriteria,
	customerCriteria,
} from "../src/companies/customer-criteria";

const condition = (field: string) => ({
	kind: "condition",
	field,
	operator: "not_null",
});

test("preserves mixed nested conjunctions without flattening their meaning", () => {
	const query = compileCustomerCriteria(
		{
			kind: "group",
			conjunction: "and",
			children: [
				condition("country"),
				{
					kind: "group",
					conjunction: "or",
					children: [condition("leadSource"), condition("industry")],
				},
			],
		},
		(leaf) => ({ field: leaf.field }),
	);
	expect(query).toEqual({
		AND: [
			{ field: "country" },
			{ OR: [{ field: "leadSource" }, { field: "industry" }] },
		],
	});
});

test("rejects empty groups, arbitrary query properties, cycles and excessive nesting before compiling", () => {
	let resolved = 0;
	const cyclic = {
		kind: "group",
		conjunction: "and",
		children: [] as unknown[],
	};
	cyclic.children.push(cyclic);
	let deep: unknown = condition("country");
	for (let depth = 0; depth < 10; depth++)
		deep = { kind: "group", conjunction: "and", children: [deep] };
	for (const input of [
		cyclic,
		deep,
		{ kind: "group", conjunction: "or", children: [] },
		{ ...condition("country"), OR: [] },
	])
		expect(() =>
			compileCustomerCriteria(input, () => {
				resolved++;
				return {};
			}),
		).toThrow();
	expect(resolved).toBe(0);
});

test("propagates unsupported field failures instead of silently widening matches", () => {
	expect(customerCriteria.safeParse(condition("custom-field")).success).toBe(
		true,
	);
	expect(() =>
		compileCustomerCriteria(condition("custom-field"), () => {
			throw new Error("Unsupported field");
		}),
	).toThrow("Unsupported field");
});

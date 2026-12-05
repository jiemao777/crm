import { expect, test } from "bun:test";
import { validateCustomFieldValues } from "../src/companies/customer-field-values";
import { customerFieldValuesInput } from "../src/companies/customer-fields.contracts";

const fields = [
	{ id: "source", name: "Source", type: "TEXT" as const, required: false },
];

test("imported long text survives the edit contract and normalization", () => {
	const text = "采购资料".repeat(353);
	const input = customerFieldValuesInput.parse({
		target: "COMPANY",
		id: "company",
		values: { source: text },
	});
	expect(validateCustomFieldValues(fields, input.values).source).toBe(text);
});

test("oversized custom text is rejected instead of silently truncated", () => {
	const text = "x".repeat(10001);
	expect(() =>
		customerFieldValuesInput.parse({
			target: "COMPANY",
			id: "company",
			values: { source: text },
		}),
	).toThrow();
	expect(() => validateCustomFieldValues(fields, { source: text })).toThrow();
});

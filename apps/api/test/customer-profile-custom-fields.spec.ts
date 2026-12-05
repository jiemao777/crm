import { expect, test } from "bun:test";
import { companyUpdateArgs } from "../src/companies/companies.contracts";
import {
	assertRequiredCustomFieldValues,
	type CustomerFieldDefinitionRow,
	CustomerFieldValueError,
	mergeCustomFieldValues,
	validateCustomFieldValues,
} from "../src/companies/customer-field-values";

const definitions: CustomerFieldDefinitionRow[] = [
	{ id: "f-text", name: "采购品类", type: "TEXT", required: true },
	{ id: "f-number", name: "年采购量", type: "NUMBER", required: false },
	{ id: "f-date", name: "验厂日期", type: "DATE", required: false },
];

test("the company update contract carries custom field values in the same payload", () => {
	const parsed = companyUpdateArgs.parse({
		id: "company",
		data: {
			name: "客户",
			ownerId: "user-1",
			customFields: {
				"f-text": "面料",
				"f-number": 1200,
				"f-date": null,
			},
		},
	});
	expect(parsed.data.customFields).toEqual({
		"f-text": "面料",
		"f-number": 1200,
		"f-date": null,
	});
	expect(
		companyUpdateArgs.parse({ id: "company", data: {} }).data.customFields,
	).toBeUndefined();
});

test("custom field values reject values that cannot be stored", () => {
	expect(
		companyUpdateArgs.safeParse({
			id: "company",
			data: { customFields: { "f-text": true } },
		}).success,
	).toBe(false);
	expect(
		companyUpdateArgs.safeParse({
			id: "company",
			data: { customFields: { "f-text": "x".repeat(10001) } },
		}).success,
	).toBe(false);
});

test("merging keeps stored values that the edit did not touch", () => {
	const merged = mergeCustomFieldValues(
		{ "f-text": "旧值", "f-date": "2026-01-31" },
		{ "f-text": "新值" },
	);
	expect(merged).toEqual({ "f-text": "新值", "f-date": "2026-01-31" });
	expect(mergeCustomFieldValues(null, { "f-text": "新值" })).toEqual({
		"f-text": "新值",
	});
});

test("validation normalises numbers, dates and blanks before the update", () => {
	expect(
		validateCustomFieldValues(definitions, {
			"f-text": "  面料 ",
			"f-number": "1500.5",
			"f-date": "",
		}),
	).toEqual({ "f-text": "面料", "f-number": 1500.5, "f-date": null });
	expect(() =>
		validateCustomFieldValues(definitions, { "f-number": "很多" }),
	).toThrow(CustomerFieldValueError);
	expect(() =>
		validateCustomFieldValues(definitions, { "f-unknown": "x" }),
	).toThrow("未知字段");
	expect(() =>
		validateCustomFieldValues(definitions, { "f-date": "2026-02-31" }),
	).toThrow(CustomerFieldValueError);
});

test("a merged record still has to satisfy required custom fields", () => {
	expect(() =>
		assertRequiredCustomFieldValues(definitions, { "f-text": "面料" }),
	).not.toThrow();
	expect(() => assertRequiredCustomFieldValues(definitions, {})).toThrow(
		"「采购品类」为必填",
	);
	const blanked = validateCustomFieldValues(definitions, { "f-text": "   " });
	expect(blanked["f-text"]).toBe("");
	expect(() => assertRequiredCustomFieldValues(definitions, blanked)).toThrow(
		"「采购品类」为必填",
	);
});

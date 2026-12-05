import { expect, test } from "bun:test";
import {
	assertRequiredCustomFieldValues,
	CustomerFieldValueError,
	validateCustomFieldValues,
} from "../src/companies/customer-field-values";

const definitions = [
	{ id: "tier", name: "Tier", type: "TEXT" as const, required: true },
	{ id: "seats", name: "Seats", type: "NUMBER" as const, required: false },
	{ id: "renewal", name: "Renewal", type: "DATE" as const, required: false },
];

test("custom field values follow their definition type and required flag", () => {
	expect(
		validateCustomFieldValues(definitions, {
			tier: " gold ",
			seats: "12",
			renewal: "2026-12-31",
		}),
	).toEqual({ tier: "gold", seats: 12, renewal: "2026-12-31" });
	expect(
		validateCustomFieldValues(definitions, { tier: "gold", seats: 12.5 }),
	).toEqual({ tier: "gold", seats: 12.5 });
	expect(validateCustomFieldValues(definitions, { tier: "gold" })).toEqual({
		tier: "gold",
	});
	expect(() =>
		validateCustomFieldValues(definitions, { tier: "gold", unknown: "x" }),
	).toThrow(CustomerFieldValueError);
	expect(validateCustomFieldValues(definitions, {})).toEqual({});
	expect(() => assertRequiredCustomFieldValues(definitions, {})).toThrow(
		"「Tier」为必填",
	);
	expect(() =>
		assertRequiredCustomFieldValues(definitions, { tier: null }),
	).toThrow("「Tier」为必填");
	assertRequiredCustomFieldValues(definitions, { tier: "gold" });
	expect(() =>
		validateCustomFieldValues(definitions, { tier: "gold", seats: "many" }),
	).toThrow("「Seats」需要一个数字");
	expect(() =>
		validateCustomFieldValues(definitions, {
			tier: "gold",
			renewal: "31/12/2026",
		}),
	).toThrow("「Renewal」需要一个日期");
	expect(
		validateCustomFieldValues(
			[{ id: "note", name: "Note", type: "TEXT" as const, required: false }],
			{ note: null },
		),
	).toEqual({ note: null });
});

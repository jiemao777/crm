import { expect, test } from "bun:test";
import {
	customerListPreferenceInput,
	customerListView,
} from "../src/companies/customer-list-preferences.contracts";

test("sidebar dimensions have shared preference keys with a bounded allowlist", () => {
	for (const dimension of [
		"group",
		"contactWindow",
		"customerStage",
		"continent",
	])
		expect(customerListView.parse(`dimension:${dimension}`)).toBe(
			`dimension:${dimension}`,
		);
	for (const value of [
		"dimension:country",
		"dimension:continent:Asia",
		"dimension:",
	])
		expect(customerListView.safeParse(value).success).toBe(false);
});

test("column preferences accommodate migrated fields and keep legacy views valid", () => {
	const columns = Array.from(
		{ length: 70 },
		(_, index) => `custom_field${index}`,
	);
	const input = {
		view: "scope:all",
		hiddenColumns: columns,
		columnOrder: ["name", ...columns],
		sort: null,
		dir: null,
		version: null,
	};
	expect(customerListPreferenceInput.parse(input).columnOrder).toHaveLength(71);
	expect(
		customerListPreferenceInput.safeParse({
			...input,
			hiddenColumns: ["bad;column"],
		}).success,
	).toBe(false);
});

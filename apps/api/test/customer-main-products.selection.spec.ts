import { expect, test } from "bun:test";
import { customerMainProductIndex } from "../src/companies/customer-main-products.catalog";
import observed from "./fixtures/okki-customer-product-selection.json";

test("customer product selection matches native OKKI parent compression, split, order and indeterminate observations", () => {
	const actions = [
		{ value: "1/100002874/112", selected: true },
		{ value: "1/100002874/110", selected: true },
		{ value: "1/100002874/110", selected: false },
		{ value: "32", selected: true },
		{ value: "1/100002874", selected: true },
		{ value: "1/100002874", selected: false },
	];
	let state = customerMainProductIndex.selectionState([]);
	for (const [index, step] of observed.steps.entries()) {
		const action = actions[index - 1];
		if (action)
			state = customerMainProductIndex.changeSelection(
				state.checkedValues,
				action.value,
				action.selected,
			);
		expect(
			customerMainProductIndex
				.resolveSelection(state.values)
				.map((item) => item.label),
		).toEqual(step.tags);
		for (const row of step.rows) {
			const actual = state.checked.get(row.value);
			if (actual === undefined)
				throw new Error("Observed category missing from selection state");
			expect(row.checked).toBe(actual);
		}
	}
	expect(state.values).toEqual(["32"]);
	state = customerMainProductIndex.changeSelection(
		state.checkedValues,
		"32",
		false,
	);
	expect(state.values).toEqual([]);
	expect([...state.checked.values()].every((value) => value === false)).toBe(
		true,
	);
});

import { expect, test } from "bun:test";
import { BadRequestException } from "@nestjs/common";
import {
	customerMainProductCatalog,
	customerMainProductIndex,
	requireCustomerMainProductSelection,
} from "../src/companies/customer-main-products.catalog";
import search from "./fixtures/okki-customer-main-product-search.json";

test("complete main-product catalog reproduces all nine native source search observations in order", () => {
	expect(customerMainProductCatalog.rootCount).toBe(55);
	expect(customerMainProductCatalog.nodeCount).toBe(11338);
	expect(customerMainProductCatalog.leafCount).toBe(10081);
	for (const query of search.queries) {
		const actual = query.query
			? customerMainProductIndex
					.searchLeaves(query.query)
					.map((item) => ({ value: item.value, label: item.path.join(" / ") }))
			: customerMainProductCatalog.nodes
					.filter((item) => item.parentId === null)
					.map((item) => ({ value: item.value, label: item.label }));
		expect(actual).toEqual(
			query.results.map((item) => ({
				value: item.sourcePathKey.split("__RC_CASCADER_SPLIT__").join("/"),
				label: item.label,
			})),
		);
	}
});

test("all observed node identities remain selectable without collapsing duplicate labels", () => {
	const values = customerMainProductCatalog.nodes.map((item) => item.value);
	expect(requireCustomerMainProductSelection(values)).toEqual(values);
	expect(
		requireCustomerMainProductSelection([
			"32",
			"2/190001525",
			"2/190001524",
			"1",
		]),
	).toEqual(["32", "2/190001525", "2/190001524", "1"]);
	expect(requireCustomerMainProductSelection([])).toEqual([]);
	for (const values of [
		["2/190001524", "2/190001524"],
		["豆制品"],
		["unknown"],
		["1__RC_CASCADER_SPLIT__101"],
	])
		expect(() => requireCustomerMainProductSelection(values)).toThrow(
			BadRequestException,
		);
});

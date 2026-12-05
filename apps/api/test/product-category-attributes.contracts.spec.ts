import { expect, test } from "bun:test";
import { productCategoryAttributes } from "../src/products/product-category-attributes.contracts";

test("category template fields preserve exact values and empty selections", () => {
	expect(
		productCategoryAttributes.parse([
			{ name: " Material ", value: " Nomex\n " },
			{ name: "Stock", value: "" },
		]),
	).toEqual([
		{ name: "Material", value: " Nomex\n " },
		{ name: "Stock", value: "" },
	]);
	expect(productCategoryAttributes.parse([])).toEqual([]);
});

test("category fields reject duplicate normalized names and unknown metadata", () => {
	for (const rows of [
		[
			{ name: "Material", value: "a" },
			{ name: " Material ", value: "b" },
		],
		[{ name: "", value: "a" }],
		[{ name: "Material", value: ["a"] }],
		[{ name: "Material", value: "a", templateId: "hidden" }],
	])
		expect(productCategoryAttributes.safeParse(rows).success).toBe(false);
});

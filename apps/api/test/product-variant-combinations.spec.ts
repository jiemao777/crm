import { expect, test } from "bun:test";
import { productVariantCombinations } from "../src/products/product-variant-combinations";

test("variant combinations preserve axis and value IDs and enforce observed SKU limit", () => {
	expect(productVariantCombinations([])).toEqual([]);
	expect(
		productVariantCombinations([
			{ specificationId: "color", valueIds: ["red", "blue"] },
			{ specificationId: "size", valueIds: ["small", "large"] },
		]),
	).toEqual([
		[
			{ specificationId: "color", valueId: "red" },
			{ specificationId: "size", valueId: "small" },
		],
		[
			{ specificationId: "color", valueId: "red" },
			{ specificationId: "size", valueId: "large" },
		],
		[
			{ specificationId: "color", valueId: "blue" },
			{ specificationId: "size", valueId: "small" },
		],
		[
			{ specificationId: "color", valueId: "blue" },
			{ specificationId: "size", valueId: "large" },
		],
	]);
	const ids = (count: number) =>
		Array.from({ length: count }, (_, index) => String(index));
	expect(
		productVariantCombinations([
			{ specificationId: "a", valueIds: ids(10) },
			{ specificationId: "b", valueIds: ids(100) },
		]),
	).toHaveLength(1000);
	expect(() =>
		productVariantCombinations([
			{ specificationId: "a", valueIds: ids(11) },
			{ specificationId: "b", valueIds: ids(100) },
		]),
	).toThrow("1000");
	expect(() =>
		productVariantCombinations([
			{ specificationId: "a", valueIds: ["red", "red"] },
		]),
	).toThrow("duplicate");
	expect(() =>
		productVariantCombinations([{ specificationId: "a", valueIds: [] }]),
	).toThrow("Empty");
	expect(() =>
		productVariantCombinations([
			{ specificationId: "a", valueIds: ["red"] },
			{ specificationId: "a", valueIds: ["blue"] },
		]),
	).toThrow("Duplicate");
});

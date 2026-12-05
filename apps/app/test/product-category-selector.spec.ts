import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	categoryPaths,
	ProductCategorySelector,
} from "../app/(app)/[slug]/products/product-category-selector";

test("category results distinguish identical names by full ancestry regardless of input order", () => {
	const paths = categoryPaths([
		{
			id: "wheat",
			name: "Wheat (小麦)",
			parentId: "grain",
			attributeNames: [],
		},
		{
			id: "grain",
			name: "Grain (谷物)",
			parentId: "agriculture",
			attributeNames: [],
		},
		{
			id: "agriculture",
			name: "Agriculture (农业)",
			parentId: null,
			attributeNames: [],
		},
		{ id: "other", name: "Wheat (小麦)", parentId: null, attributeNames: [] },
	]);
	expect(paths.get("wheat")).toBe(
		"Agriculture (农业) > Grain (谷物) > Wheat (小麦)",
	);
	expect(paths.get("other")).toBe("Wheat (小麦)");
	expect(paths.size).toBe(4);
});

test("invalid category ancestry fails instead of silently rendering a misleading path", () => {
	expect(() =>
		categoryPaths([
			{ id: "child", name: "Child", parentId: "missing", attributeNames: [] },
		]),
	).toThrow("分类父级不存在");
	expect(() =>
		categoryPaths([
			{ id: "cycle", name: "Cycle", parentId: "cycle", attributeNames: [] },
		]),
	).toThrow("分类层级存在循环");
	expect(categoryPaths([]).size).toBe(0);
});

test("read-only category shows its value without editable controls", () => {
	const html = renderToStaticMarkup(
		createElement(ProductCategorySelector, {
			nodes: Array.from({ length: 101 }, (_, index) => ({
				id: `category-${index}`,
				name: `Category ${index}`,
				parentId: null,
				attributeNames: [],
			})),
			value: "category-0",
			disabled: true,
			onChange: () => {},
		}),
	);
	expect(html).toContain("Category 0");
	expect(html).not.toContain('role="combobox"');
	expect(html).not.toContain("Category 100");
	const controls = html.match(/<(?:input|button)\b[^>]*>/g) ?? [];
	expect(controls).toHaveLength(0);
});

test("unavailable selection remains visible and can be explicitly cleared", () => {
	const html = renderToStaticMarkup(
		createElement(ProductCategorySelector, {
			nodes: [],
			value: "removed",
			disabled: false,
			onChange: () => {},
		}),
	);
	expect(html).toContain("分类已不可用");
	expect(html).toContain("原分类已不在目录中，请重新选择。");
	expect(html).toContain("清除分类");
	expect(html).toContain('role="combobox"');
});

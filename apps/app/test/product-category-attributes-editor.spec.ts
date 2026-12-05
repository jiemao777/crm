import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
	categoryAttributeDraft,
	ProductCategoryAttributesEditor,
} from "../app/(app)/[slug]/products/product-category-attributes-editor";

test("read-only configured choice keeps the saved value and disables selection and clearing", () => {
	const html = renderToStaticMarkup(
		createElement(ProductCategoryAttributesEditor, {
			rows: [{ name: "Cultivation Type", value: "Organic" }],
			choices: [
				{
					name: "Cultivation Type",
					options: ["Other", "Common", "GMO", "Organic"],
				},
			],
			disabled: true,
			onChange: () => {},
		}),
	);
	expect(html).toContain('role="combobox"');
	expect(html).toContain("Cultivation Type");
	expect(html).toContain("清除 Cultivation Type");
	const buttons = html.match(/<button\b[^>]*>/g) ?? [];
	expect(buttons).toHaveLength(2);
	expect(buttons.every((button) => button.includes("disabled="))).toBe(true);
});

test("changing a category keeps common values and removes obsolete template fields", () => {
	expect(
		categoryAttributeDraft(
			["Material", "Stock", "Material"],
			[
				{ name: "Material", value: " Nomex\n " },
				{ name: "Disinfecting Type", value: "old" },
			],
		),
	).toEqual([
		{ name: "Material", value: " Nomex\n " },
		{ name: "Stock", value: "" },
	]);
	expect(
		categoryAttributeDraft([], [{ name: "Material", value: "x" }]),
	).toEqual([]);
});

import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createCustomerProductCatalog } from "../../db/src/customer-product-catalog";
import source from "../../db/test/fixtures/customer-product-identity-source.json";
import {
	CustomerProductCascaderMenus,
	CustomerProductSearchResults,
} from "../src/components/customer-product-cascader-menus";

test("search results show full observed paths while retaining same-label controls and an empty status", () => {
	const catalog = createCustomerProductCatalog(source.nodes);
	const render = (query: string) =>
		renderToStaticMarkup(
			<CustomerProductSearchResults
				results={catalog.searchLeaves(query)}
				checked={
					new Map<string, boolean | "indeterminate">([["2/190001524", true]])
				}
				onCheckedChange={() => {}}
				menuLabel="搜索主营产品"
				emptyLabel="暂无数据"
			/>,
		);
	const html = render("豆制品");
	expect(html.match(/食品及饮料 \/ 豆制品/g)).toHaveLength(2);
	expect(html).toContain('data-category-id="2/190001524"');
	expect(html).toContain('data-category-id="2/190001525"');
	expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
	expect(html.match(/aria-checked="false"/g)).toHaveLength(1);
	expect(html).not.toContain("aria-expanded");
	const empty = render("nongye");
	expect(empty).toContain('role="status"');
	expect(empty).toContain("暂无数据");
	expect(empty).not.toContain('role="checkbox"');
});

function render(path: string[], disabled = false) {
	return renderToStaticMarkup(
		<CustomerProductCascaderMenus
			options={source.nodes}
			expandedPath={path}
			checked={
				new Map<string, boolean | "indeterminate">([
					["2/190001524", true],
					["2/190001525", false],
					["2", "indeterminate"],
				])
			}
			onExpandedPathChange={() => {}}
			onCheckedChange={() => {}}
			disabled={disabled}
			menuLabel="主营产品分类"
			expandLabel={(label) => `展开${label}`}
		/>,
	);
}

test("cascader keeps independent observed same-label controls and exposes their controlled states", () => {
	const html = render(["2"]);
	expect(html).toContain('data-category-id="2/190001524"');
	expect(html).toContain('data-category-id="2/190001525"');
	expect(html.match(/aria-checked="true"/g)).toHaveLength(1);
	expect(html.match(/aria-checked="mixed"/g)).toHaveLength(1);
	expect(html.match(/aria-checked="false"/g)).toHaveLength(2);
	expect(html).toContain('aria-expanded="true"');
	expect(html).not.toContain('aria-label="展开过剩库存"');
	const ids = [...html.matchAll(/role="checkbox"[^>]*id="([^"]+)"/g)].map(
		(match) => match[1],
	);
	expect(new Set(ids).size).toBe(4);
});

test("stale or non-descendant expansion cannot expose an unrelated column", () => {
	for (const path of [["missing"], ["32"], ["2/190001524"]]) {
		const html = render(path);
		expect(html.match(/data-category-id=/g)).toHaveLength(2);
		expect(html).not.toContain('data-category-id="2/190001524"');
	}
});

test("disabled cascader disables every visible selection and expansion control", () => {
	const html = render(["2"], true);
	const buttons = [...html.matchAll(/<button\b[^>]*>/g)].map(
		(match) => match[0],
	);
	expect(buttons).toHaveLength(5);
	for (const button of buttons) expect(button).toContain("disabled");
});

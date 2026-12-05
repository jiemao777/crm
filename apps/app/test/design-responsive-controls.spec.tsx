import { describe, expect, it } from "bun:test";
import {
	TopBarAction,
	TopBarPageActions,
} from "@crm/ui/components/app-top-bar";
import { CustomerListHeader } from "@crm/ui/components/customer-list-toolbar";
import {
	ListFilter,
	ListFooter,
	ListSearch,
	ListSummary,
} from "@crm/ui/components/list-workspace";
import { renderToStaticMarkup } from "react-dom/server";
import { localizeUiText } from "../lib/ui-text";

describe("design.md shared responsive controls", () => {
	it("localizes catalog and specification labels without converting business values", () => {
		for (const [source, expected] of [
			["暂无产品", "暫無產品"],
			["当前可见范围内还没有产品", "目前可見範圍內還沒有產品"],
			["产品规格设置", "產品規格設置"],
			["规格类型总数", "規格類型總數"],
			["搜索规格类型", "搜尋規格類型"],
			["暂无自定义规格分组", "暫無自訂規格分組"],
		] as const) {
			expect(localizeUiText("zh-Hant", source)).toBe(expected);
		}
		expect(
			localizeUiText("zh-Hant", { parts: ["", ""], values: ["业务产品原名"] }),
		).toBe("业务产品原名");
	});
	it("localizes mail search controls in traditional Chinese", () => {
		for (const [source, expected] of [
			["高级搜索", "進階搜尋"],
			["页码", "頁碼"],
			["邮件高级搜索", "郵件進階搜尋"],
			["显示设置", "顯示設置"],
			["关键字", "關鍵字"],
			["搜索更多", "搜尋更多"],
		] as const)
			expect(localizeUiText("zh-Hant", source)).toBe(expected);
		expect(
			localizeUiText("zh-Hant", { parts: ["关键字", ""], values: ["100431"] }),
		).toBe("關鍵字100431");
	});
	it("keeps page actions wrapping in a dedicated narrow-screen row", () => {
		const html = renderToStaticMarkup(
			<TopBarPageActions inline aria-label="Mail">
				<button type="button">Filters</button>
			</TopBarPageActions>,
		);
		expect(html).toContain('data-inline="true"');
		expect(html).toContain("flex-wrap");
		expect(html).not.toContain("overflow-x-auto");
	});
	it("uses the control radius for icon actions and pills for text actions", () => {
		const icon = renderToStaticMarkup(
			<TopBarAction variant="icon" aria-label="Appearance" />,
		);
		const pill = renderToStaticMarkup(
			<TopBarAction>New customer</TopBarAction>,
		);
		expect(icon).toContain("rounded-control");
		expect(icon).not.toContain("rounded-full");
		expect(pill).toContain("rounded-full");
	});

	it("bounds desktop search by the available container width", () => {
		const html = renderToStaticMarkup(<ListSearch aria-label="Search" />);
		expect(html).toContain("sm:w-80");
		expect(html).toContain("max-w-full");
	});

	it("allows filter controls to wrap without changing editing forms", () => {
		const html = renderToStaticMarkup(
			<ListFilter>
				<label htmlFor="category-filter">Product category</label>
				<button id="category-filter" type="button">
					All categories
				</button>
			</ListFilter>,
		);
		expect(html).toContain("flex-wrap");
		expect(html).toContain("max-w-full");
	});

	it("wraps long summaries while retaining horizontal pagination", () => {
		const summary = renderToStaticMarkup(
			<ListSummary>VeryLongBusinessNameWithoutSpaces</ListSummary>,
		);
		const footer = renderToStaticMarkup(
			<ListFooter summary="VeryLongBusinessNameWithoutSpaces">
				<button type="button" disabled>
					Previous
				</button>
				<button type="button">Next</button>
			</ListFooter>,
		);
		expect(summary).toContain("break-words");
		expect(footer).toContain("break-words");
		expect(footer).toContain("flex-wrap");
		expect(footer).not.toContain("flex-col");
		expect(footer).toContain('disabled=""');
	});

	it("keeps customer titles at the specified line height with long-text wrapping", () => {
		const html = renderToStaticMarkup(
			<CustomerListHeader
				title="Customer list"
				tabs={null}
				actions={<button type="button">New customer</button>}
			/>,
		);
		expect(html).toContain("leading-7");
		expect(html).toContain("break-words");
		expect(html).toContain("text-lg");
	});
});

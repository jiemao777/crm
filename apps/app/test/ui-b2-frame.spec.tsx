import { describe, expect, test } from "bun:test";
import { TopBarActionContent } from "@crm/ui/components/app-top-bar";
import { CustomerWorkspace } from "@crm/ui/components/customer-workspace";
import { renderToStaticMarkup } from "react-dom/server";
import {
	onQuickSearchRequest,
	type QuickSearchRequest,
	quickSearchKinds,
	requestQuickSearch,
} from "@/lib/quick-search";
import { localizeUiText } from "@/lib/ui-text";

describe("header search", () => {
	test("limits the quick switcher to the chosen category", () => {
		expect(quickSearchKinds(null)).toEqual([
			"company",
			"contact",
			"salesOrder",
			"supplier",
			"purchaseOrder",
			"shipment",
			"paymentRequest",
			"receipt",
		]);
		expect(quickSearchKinds("deal")).toEqual([]);
		expect(quickSearchKinds("contact")).toEqual(["contact"]);
	});

	test("hands the typed text and category to the quick switcher", () => {
		const target = globalThis as unknown as { window?: EventTarget };
		const previous = target.window;
		target.window = new EventTarget();
		try {
			const received: QuickSearchRequest[] = [];
			const stop = onQuickSearchRequest((request) => received.push(request));
			requestQuickSearch({ text: "验", kind: "company" });
			stop();
			requestQuickSearch({ text: "ignored", kind: null });
			expect(received).toEqual([{ text: "验", kind: "company" }]);
		} finally {
			target.window = previous;
		}
	});
});

describe("top bar badge", () => {
	const markup = (badge?: number) =>
		renderToStaticMarkup(
			<TopBarActionContent icon={<svg />} label="消息" badge={badge} />,
		);

	test("shows no count while loading, after a failure or at zero", () => {
		expect(markup(undefined)).not.toContain("rounded-full");
		expect(markup(0)).not.toContain("rounded-full");
	});

	test("shows the count and caps it at 99+", () => {
		expect(markup(7)).toContain(">7<");
		expect(markup(120)).toContain(">99+<");
	});
});

describe("customer workspace card", () => {
	const render = (value: string) =>
		renderToStaticMarkup(
			<CustomerWorkspace
				title="客户分组"
				allLabel="全部"
				collapseLabel="收起"
				expandLabel="展开"
				onSelect={() => {}}
				groups={[
					{
						id: "continent",
						label: "国家地区（洲）",
						value,
						options: [
							{ value: "ASIA", label: "亚洲", count: 2 },
							{ value: "EUROPE", label: "欧洲", count: 1 },
						],
					},
					{ id: "tag", label: "客户标签", value: "all", options: [] },
				]}
			>
				<p>表格</p>
			</CustomerWorkspace>,
		);

	test("keeps the segments, dimension rows and table in one card", () => {
		const html = render("all");
		expect(html.match(/data-slot="customer-workspace"/g)).toHaveLength(1);
		expect(html).toContain("<aside");
		expect(html).toContain("<p>表格</p>");
	});

	test("collapses unselected dimensions but keeps every dimension reachable", () => {
		const html = render("all");
		expect(html).toContain('aria-expanded="false"');
		expect(html).not.toContain("亚洲");
		expect(html).toContain("客户标签");
	});

	test("opens a selected dimension without a separate all option", () => {
		const html = render("ASIA");
		expect(html).toContain('aria-pressed="true"');
		expect(html.match(/aria-pressed=/g)).toHaveLength(2);
		expect(html).not.toContain(">全部</button>");
	});
});

describe("frame copy", () => {
	test("localizes the new header and list labels", () => {
		expect(localizeUiText("zh-Hant", "请输入搜索关键字")).toBe(
			"請輸入搜尋關鍵字",
		);
		expect(localizeUiText("zh-Hant", "公司名称/域名")).toBe("公司名稱/網域");
		expect(
			localizeUiText("zh-Hant", { parts: ["", " 个客户"], values: [42] }),
		).toBe("42 個客戶");
		expect(localizeUiText("en", "新建", "Create")).toBe("Create");
	});
});

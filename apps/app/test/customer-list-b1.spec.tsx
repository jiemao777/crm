import { describe, expect, test } from "bun:test";
import { CustomerSegmentList } from "@crm/ui/components/customer-segment-list";
import {
	paginationPages,
	TablePagination,
} from "@crm/ui/components/table-pagination";
import { renderToStaticMarkup } from "react-dom/server";
import { companiesSearchParams } from "@/app/(app)/[slug]/companies/companies-search-params";
import { customerNavigation } from "@/lib/customer-navigation";
import { localizeUiText } from "@/lib/ui-text";

describe("customer navigation", () => {
	test("retains the approved order for an administrator", () => {
		expect(customerNavigation(() => true).map((item) => item.zh)).toEqual([
			"客户列表",
			"公海客户",
			"建档建议",
			"客户查重",
			"客户设置",
		]);
	});
	test("drops follow-up tasks and export while keeping the permission filtering", () => {
		const paths = customerNavigation(() => true).map((item) => item.href);
		expect(paths).not.toContain("/companies/tasks");
		expect(paths).not.toContain("/companies/export");
		expect(
			customerNavigation(
				(resource, action) =>
					resource === "company" && action === "duplicate_search",
			).some((item) => item.href.endsWith("/duplicate-search")),
		).toBe(false);
		expect(
			customerNavigation(
				(resource, action) => resource === "company" && action === "read",
			).map((item) => item.zh),
		).toEqual(["客户列表", "公海客户", "建档建议", "客户设置"]);
		expect(
			customerNavigation(
				(resource, action) => resource === "settings" && action === "read",
			).map((item) => item.zh),
		).toEqual(["客户列表", "公海客户", "客户设置"]);
		expect(customerNavigation(() => false).map((item) => item.zh)).toEqual([
			"客户列表",
			"公海客户",
		]);
	});
});

test("segments retain literal business labels and expose selection and management", () => {
	const html = renderToStaticMarkup(
		<CustomerSegmentList
			title="客群列表"
			management={<button type="button">Manage</button>}
			items={[
				{ id: "all", label: "All", active: false },
				{ id: "s", label: "业务原名", active: true },
			]}
			onSelect={() => {}}
		/>,
	);
	expect(html).toContain('aria-pressed="true"');
	expect(html).toContain("业务原名");
	expect(html).toContain("Manage");
});

test("page-size parsing agrees between URL loader and list input", async () => {
	expect(
		companiesSearchParams.toInput(await companiesSearchParams.load({}))
			.pageSize,
	).toBe(50);
	expect(
		companiesSearchParams.toInput(
			await companiesSearchParams.load({ pageSize: "100", page: "2" }),
		),
	).toMatchObject({ pageSize: 100, page: 2 });
	for (const pageSize of ["0", "-1", "1000", "NaN"])
		expect(
			companiesSearchParams.toInput(
				await companiesSearchParams.load({ pageSize }),
			).pageSize,
		).toBe(50);
});

test("pagination keeps endpoints and the current page without duplicates", () => {
	for (let total = 1; total <= 40; total++)
		for (let page = 1; page <= total; page++) {
			const items = paginationPages(page, total);
			expect(items[0]).toBe(1);
			expect(items.at(-1)).toBe(total);
			expect(items).toContain(page);
			expect(new Set(items).size).toBe(items.length);
			expect(items.length).toBeLessThanOrEqual(7);
		}
});

test("numbered pagination remains available for empty and single-page lists", () => {
	const html = renderToStaticMarkup(
		<TablePagination
			variant="pages"
			page={1}
			totalPages={1}
			total={0}
			pageSize={20}
			onPageChange={() => {}}
		/>,
	);
	expect(html).toContain('aria-current="page"');
	expect(html).toContain('aria-label="Rows per page"');
	expect(html).toContain('aria-label="Go to page"');
});

test("pagination fixed labels use Traditional Chinese without converting business values", () => {
	expect(
		localizeUiText("zh-Hant", { parts: ["共 ", " 条"], values: [22] }),
	).toBe("共 22 條");
	expect(localizeUiText("zh-Hant", "每页条数")).toBe("每頁條數");
});

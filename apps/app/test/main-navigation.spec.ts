import { describe, expect, test } from "bun:test";
import { customerNavigation } from "@/lib/customer-navigation";
import {
	CUSTOMER_CONFIG_TABS,
	CUSTOMER_SETTINGS_TABS,
	customerSettingsRedirect,
	isAdministrationSettingsTab,
} from "@/lib/customer-settings-tabs";
import {
	activeRail,
	administrationEntryActive,
	administrationGroups,
	administrationNavigation,
	dealsNavigation,
	personalSettingsArea,
	personalSettingsHome,
	personalSettingsLinks,
	railItems,
	visibleRailItems,
	supplierNavigation,
	websiteInquiryNavigation,
} from "@/lib/main-navigation";
import ProfitPage from "../app/(app)/[slug]/finance/profit/page";

const url = (path: string) => `/ingcho${path === "/" ? "" : path}`;

describe("primary rail", () => {
	test("shows website inquiries under mail based on permission in a new workspace", () => {
		expect(websiteInquiryNavigation(false)).toBeUndefined();
		expect(websiteInquiryNavigation(true)?.map((row) => row.href)).toEqual([
			"/mail",
			"/mail/inquiries",
		]);
		expect(
			activeRail("/new-company/mail/inquiries", (path) =>
				path === "/" ? "/new-company" : `/new-company${path}`,
			),
		).toBe("nav.mailbox");
	});
	test("the former finance profit URL returns a 404", () => {
		expect(ProfitPage).toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
	});
	test("keeps the approved order and drops the modules without a menu", () => {
		expect(
			visibleRailItems(false).some((item) => item.href === "/pdf-tools"),
		).toBe(false);
		expect(visibleRailItems(true)).toEqual(railItems);
		expect(activeRail(url("/pdf-tools"), url)).toBe("nav.pdfTools");
		expect(railItems.map((item) => item.title)).toEqual([
			"nav.overview",
			"nav.mailbox",
			"nav.customers",
			"nav.deals",
			"nav.suppliers",
			"nav.pdfTools",
			"nav.administration",
		]);
		expect(railItems.map((item) => item.href)).toEqual([
			"/",
			"/mail",
			"/companies",
			"/orders",
			"/suppliers",
			"/pdf-tools",
			"/settings",
		]);
	});

	test("includes sales order settings in trade management and merges payment plans", () => {
		const entries = administrationNavigation(() => true, true);
		expect(entries).toContainEqual({
			title: "nav.orderSettings",
			group: "nav.tradeManagement",
			href: "/settings/orders",
		});
		expect(entries.some(({ href }) => href === "/settings/payment-plans")).toBe(
			false,
		);
	});

	test("lists the trade module in the archived source order", () => {
		expect(dealsNavigation()).toEqual([
			{ href: "/orders", title: "order.title" },
			{ href: "/quotations", title: "quotation.quote" },
			{ href: "/samples", title: "nav.samples" },
			{ href: "/products", title: "nav.products" },
		]);
	});

	test("supplier menu hides optional entries until an admin enables them", () => {
		expect(supplierNavigation()).toEqual([
			{ href: "/suppliers", title: "nav.supplierList" },
			{ href: "/logistics", title: "nav.logistics" },
			{ href: "/payment-requests", title: "nav.paymentRequests" },
		]);
		expect(supplierNavigation(["shipments"]).map(({ href }) => href)).toEqual([
			"/suppliers",
			"/shipments",
			"/logistics",
			"/payment-requests",
		]);
		expect(
			supplierNavigation(["payables", "purchaseOrders", "shipments"]).map(
				({ href }) => href,
			),
		).toEqual([
			"/suppliers",
			"/purchase-orders",
			"/shipments",
			"/logistics",
			"/payment-requests",
			"/finance/payables",
		]);
		for (const path of [
			"/suppliers",
			"/purchase-orders/po-fixture",
			"/shipments/create",
			"/logistics/logistics-1",
			"/payment-requests/pr-1",
			"/finance/payables",
		])
			expect(activeRail(url(path), url)).toBe("nav.suppliers");
	});

	test("keeps receipts and receivables under trade and hides profit", () => {
		expect(dealsNavigation(true, true).map(({ href }) => href)).toEqual([
			"/orders",
			"/quotations",
			"/samples",
			"/products",
			"/receipts",
			"/finance/receivables",
		]);
		expect(dealsNavigation(false, false, false, false)).toEqual([]);
		for (const path of [
			"/receipts/r-1",
			"/finance/receivables",
			"/samples/s-1",
		])
			expect(activeRail(url(path), url)).toBe("nav.deals");
	});

	test("groups all existing administration destinations without placeholder pages", () => {
		const entries = administrationNavigation(() => true, true);
		expect([...new Set(entries.map((entry) => entry.group))]).toEqual([
			...administrationGroups,
		]);
		expect(
			entries.filter((entry) => entry.title === "nav.membersDepartments"),
		).toHaveLength(1);
		expect(
			entries.some((entry) => entry.href === "/settings/access-hierarchy"),
		).toBe(false);
		for (const href of [
			"/settings",
			"/settings/sso",
			"/settings/mail-admin",
			"/settings/access-query",
			"/settings/sales-guide",
			"/settings/automation",
			"/settings/recycle",
			"/companies/export",
		])
			expect(entries.some((entry) => entry.href === href)).toBe(true);
	});

	test("keeps the four personal destinations reachable at their original URLs", () => {
		const paths = personalSettingsLinks.map((entry) => entry.href);
		expect(paths).toEqual([
			"/settings/mail",
			"/settings/mail-organization",
			"/settings/mail-accounts",
			"/settings/connections",
		]);
		for (const enabled of [true, false]) {
			const adminPaths = administrationNavigation(() => enabled, enabled).map(
				(entry) => entry.href,
			);
			for (const path of [personalSettingsHome, ...paths]) {
				expect(adminPaths).not.toContain(path);
			}
		}
		for (const path of ["/settings/mail", "/settings/mail-organization"]) {
			expect(personalSettingsArea(url(path), url)).toBe("mail");
			expect(activeRail(url(path), url)).toBe("nav.mailbox");
		}
		for (const path of [
			personalSettingsHome,
			"/settings/mail-accounts",
			"/settings/connections",
		]) {
			expect(personalSettingsArea(url(path), url)).toBe("account");
			expect(activeRail(url(path), url)).toBeNull();
		}
		for (const path of [
			"/settings",
			"/settings/mail-admin",
			"/settings/sales-guide",
		]) {
			expect(personalSettingsArea(url(path), url)).toBeUndefined();
			expect(activeRail(url(path), url)).toBe("nav.administration");
		}
	});
	test("preserves privileged menu guards and the existing member directory", () => {
		const entries = administrationNavigation(() => false, false);
		expect(
			entries.some((entry) => entry.title === "nav.membersDepartments"),
		).toBe(true);
		for (const title of [
			"nav.roles",
			"nav.mailAdmin",
			"nav.accessQuery",
			"nav.automation",
			"nav.customFields",
			"nav.sourceSettings",
			"nav.duplicateSettings",
			"nav.taskSettings",
			"nav.customerExport",
			"nav.recycleBin",
		])
			expect(entries.map((entry) => entry.title)).not.toContain(title);
		expect(
			administrationNavigation(
				(r, a) => r === "company" && a === "read",
				false,
			).some((entry) => entry.title === "nav.customerSettings"),
		).toBe(false);
		expect(
			customerNavigation((r, a) => r === "company" && a === "read").some(
				(entry) => entry.href === "/companies/config",
			),
		).toBe(true);
		expect(
			administrationNavigation(
				(r, a) => r === "settings" && a === "manage_recycle_bin",
				false,
			).some((entry) => entry.href === "/settings/recycle"),
		).toBe(true);
	});
	test("selects one settings destination, including the legacy department route", () => {
		const entries = administrationNavigation(() => true, true);
		expect(entries).toContainEqual({
			href: "/settings/automation",
			title: "nav.automation",
			group: "nav.processRules",
		});
		for (const [tab, route, title] of [
			["fields", "/settings/fields", "nav.customFields"],
			["sources", "/settings/sources", "nav.sourceSettings"],
			["duplicate", "/settings/duplicate", "nav.duplicateSettings"],
			["follow-task-rules", "/settings/tasks", "nav.taskSettings"],
		] as const) {
			const current = entries.filter((entry) =>
				administrationEntryActive(entry, route),
			);
			expect(current.map((entry) => entry.title)).toEqual([title]);
			expect(current[0]?.tab).toBeUndefined();
			expect(activeRail(url(route), url)).toBe("nav.administration");
			expect(
				entries.filter((entry) =>
					administrationEntryActive(entry, "/companies/settings", tab),
				),
			).toEqual(current);
		}
		for (const tab of [
			undefined,
			"fields",
			"sources",
			"duplicate",
			"follow-task-rules",
		])
			expect(
				entries.filter((entry) =>
					administrationEntryActive(entry, "/companies/settings", tab),
				),
			).toHaveLength(1);
		expect(
			entries
				.filter((entry) =>
					administrationEntryActive(entry, "/settings/access-hierarchy"),
				)
				.map((entry) => entry.title),
		).toEqual(["nav.membersDepartments"]);
	});

	test("assigns each path to a single rail entry", () => {
		expect(activeRail(url("/"), url)).toBe("nav.overview");
		expect(activeRail(url("/mail/inbox"), url)).toBe("nav.mailbox");
		expect(activeRail(url("/companies"), url)).toBe("nav.customers");
		expect(activeRail(url("/companies/123"), url)).toBe("nav.customers");
		expect(activeRail(url("/companies/settings"), url)).toBe(
			"nav.administration",
		);
		expect(activeRail(url("/companies/config"), url)).toBe("nav.customers");
		expect(activeRail(url("/companies/tasks"), url)).toBe("nav.customers");
		expect(activeRail(url("/companies/export"), url)).toBe(
			"nav.administration",
		);
		expect(activeRail(url("/settings/members"), url)).toBe(
			"nav.administration",
		);
		expect(activeRail(url("/products"), url)).toBe("nav.deals");
		expect(activeRail(url("/products/settings"), url)).toBe(
			"nav.administration",
		);
		expect(activeRail(url("/deals/abc"), url)).toBe("nav.deals");
		expect(activeRail(url("/orders"), url)).toBe("nav.deals");
		expect(activeRail(url("/contacts"), url)).toBeNull();
	});

	test("keeps customer and trade entries distinct so the rail cannot hide one", () => {
		const customerHrefs = customerNavigation(() => true).map(
			(entry) => entry.href,
		);
		const dealHrefs = dealsNavigation().map((entry) => entry.href);
		expect(customerHrefs).not.toContain("/deals");
		expect(dealHrefs).not.toContain("/companies/settings");
	});
});

describe("customer settings tabs", () => {
	test("only the four independent legacy tabs resolve to administration entries", () => {
		for (const tab of ["fields", "sources", "duplicate", "follow-task-rules"]) {
			expect(isAdministrationSettingsTab(tab)).toBe(true);
		}
		for (const tab of ["tags", "public-pool", "groups", null, undefined]) {
			expect(isAdministrationSettingsTab(tab)).toBe(false);
		}
	});
	test("redirects every relocated tab and preserves other query values", () => {
		for (const [tab, expected] of [
			["fields", "/settings/fields"],
			["sources", "/settings/sources"],
			["duplicate", "/settings/duplicate"],
			["follow-task-rules", "/settings/tasks"],
		] as const)
			expect(customerSettingsRedirect({ tab })).toBe(expected);
		for (const tab of CUSTOMER_CONFIG_TABS)
			expect(customerSettingsRedirect({ tab })).toBe(
				`/companies/config?tab=${tab}`,
			);
		expect(
			customerSettingsRedirect({
				tab: "pool-organizations",
				ref: ["中文", "a b"],
			}),
		).toBe(
			"/companies/settings?ref=%E4%B8%AD%E6%96%87&ref=a+b&tab=public-pool&section=organizations",
		);
	});
	test("leaves active tabs and unknown or ambiguous query values on the current page", () => {
		for (const tab of [
			...CUSTOMER_SETTINGS_TABS,
			"toString",
			"//example.test",
			undefined,
		])
			expect(customerSettingsRedirect({ tab })).toBeNull();
		expect(
			customerSettingsRedirect({ tab: ["fields", "duplicate"] }),
		).toBeNull();
	});
});

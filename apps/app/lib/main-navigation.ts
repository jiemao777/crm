import type { AccessAction, AccessResource } from "@crm/db/access-policy";
import {
	type CustomerSettingsTab,
	customerSettingsPath,
	customerSettingsRoutes,
	isAdministrationSettingsTab,
} from "./customer-settings-tabs";
import type { TranslationKey } from "./i18n-core";

export type RailItem = {
	title: TranslationKey;
	href: string;
	match: "exact" | "prefix";
};

export type RailMenuEntry = {
	href: string;
	title: TranslationKey;
	group?: TranslationKey;
	tab?: CustomerSettingsTab;
};

export const railItems: RailItem[] = [
	{ title: "nav.overview", href: "/", match: "exact" },
	{ title: "nav.mailbox", href: "/mail", match: "prefix" },
	{ title: "nav.customers", href: "/companies", match: "prefix" },
	{ title: "nav.deals", href: "/orders", match: "prefix" },
	{ title: "nav.suppliers", href: "/suppliers", match: "prefix" },
	{ title: "nav.administration", href: "/settings", match: "prefix" },
];

const ADMINISTRATION_EXACT = [
	customerSettingsPath,
	"/companies/export",
	"/products/settings",
];
const ADMINISTRATION_PREFIX = ["/settings"];

export const personalSettingsHome = "/settings/personal";

export const personalSettingsLinks = [
	{ href: "/settings/mail", title: "settings.mail", area: "mail" },
	{
		href: "/settings/mail-organization",
		title: "settings.mailOrganization",
		area: "mail",
	},
	{
		href: "/settings/mail-accounts",
		title: "settings.mailAccounts",
		area: "account",
	},
	{
		href: "/settings/connections",
		title: "settings.connections",
		area: "account",
	},
] as const satisfies ReadonlyArray<{
	href: string;
	title: TranslationKey;
	area: "mail" | "account";
}>;

function matches(pathname: string, href: string): boolean {
	return pathname === href || pathname.startsWith(`${href}/`);
}

export function personalSettingsArea(
	pathname: string,
	url: (path: string) => string,
) {
	if (matches(pathname, url(personalSettingsHome))) return "account";
	return personalSettingsLinks.find((entry) =>
		matches(pathname, url(entry.href)),
	)?.area;
}

const SUPPLIER_ROUTES = [
	"/suppliers",
	"/purchase-orders",
	"/shipments",
	"/payment-requests",
	"/finance/payables",
	"/logistics",
];
const DEAL_ROUTES = [
	"/deals",
	"/orders",
	"/quotations",
	"/samples",
	"/receipts",
	"/finance/receivables",
];

export function activeRail(
	pathname: string,
	url: (path: string) => string,
): TranslationKey | null {
	const area = personalSettingsArea(pathname, url);
	if (area) return area === "mail" ? "nav.mailbox" : null;
	if (
		ADMINISTRATION_EXACT.some((path) => pathname === url(path)) ||
		ADMINISTRATION_PREFIX.some((path) => matches(pathname, url(path)))
	) {
		return "nav.administration";
	}
	if (SUPPLIER_ROUTES.some((path) => matches(pathname, url(path))))
		return "nav.suppliers";
	if (
		pathname === url("/products") ||
		DEAL_ROUTES.some((path) => matches(pathname, url(path)))
	) {
		return "nav.deals";
	}
	if (matches(pathname, url("/companies"))) {
		return "nav.customers";
	}
	if (matches(pathname, url("/mail"))) {
		return "nav.mailbox";
	}
	if (pathname === url("/")) {
		return "nav.overview";
	}
	return null;
}

export function websiteInquiryNavigation(
	canRead: boolean,
): RailMenuEntry[] | undefined {
	if (!canRead) return undefined;
	return [
		{ href: "/mail", title: "nav.mailbox" },
		{ href: "/mail/inquiries", title: "websiteInquiry.title" },
	];
}

export function dealsNavigation(
	canReadReceipts = false,
	canReadFinance = false,
	canReadOrders = true,
	canReadProducts = true,
	canReadQuotations = canReadOrders,
	canReadSamples = canReadQuotations,
): RailMenuEntry[] {
	return [
		...(canReadOrders
			? [{ href: "/orders", title: "order.title" } as const]
			: []),
		...(canReadQuotations
			? [{ href: "/quotations", title: "quotation.quote" } as const]
			: []),
		...(canReadSamples
			? [{ href: "/samples", title: "nav.samples" } as const]
			: []),
		...(canReadProducts
			? [{ href: "/products", title: "nav.products" } as const]
			: []),
		...(canReadReceipts
			? [{ href: "/receipts", title: "nav.receipts" } as const]
			: []),
		...(canReadFinance
			? [{ href: "/finance/receivables", title: "nav.receivables" } as const]
			: []),
	];
}

export type SupplierNavigationAccess = {
	suppliers?: boolean;
	purchaseOrders?: boolean;
	shipments?: boolean;
	paymentRequests?: boolean;
	payables?: boolean;
	logistics?: boolean;
};

export function supplierNavigation(
	access: SupplierNavigationAccess = {},
): RailMenuEntry[] {
	const supplierList = {
		href: "/suppliers",
		title: "nav.supplierList",
	} as const;
	const entries: Array<RailMenuEntry & { visible?: boolean }> = [
		{
			...supplierList,
			visible: access.suppliers,
		},
		{
			href: "/purchase-orders",
			title: "nav.purchaseOrders",
			visible: access.purchaseOrders,
		},
		{ href: "/shipments", title: "nav.shipments", visible: access.shipments },
		{
			href: "/payment-requests",
			title: "nav.paymentRequests",
			visible: access.paymentRequests,
		},
		{
			href: "/finance/payables",
			title: "nav.payables",
			visible: access.payables,
		},
		{ href: "/logistics", title: "nav.logistics", visible: access.logistics },
	];
	const visibleEntries = entries
		.filter((entry) => entry.visible)
		.map(({ visible, ...entry }) => entry);
	return visibleEntries.length ? visibleEntries : [supplierList];
}

export const administrationGroups = [
	"nav.basicManagement",
	"nav.salesManagement",
	"nav.tradeManagement",
	"nav.communicationManagement",
	"nav.processRules",
	"nav.dataManagement",
] as const satisfies readonly TranslationKey[];

export function administrationNavigation(
	can: (resource: AccessResource, action: AccessAction) => boolean,
	isAdmin: boolean,
): RailMenuEntry[] {
	const read = can("company", "read");
	const settings = can("settings", "read");
	const entries: Array<RailMenuEntry & { visible: boolean }> = [
		{
			href: "/settings/access",
			title: "nav.roles",
			group: "nav.basicManagement",
			visible: isAdmin,
		},
		{
			href: "/settings/access-query",
			title: "nav.accessQuery",
			group: "nav.basicManagement",
			visible: isAdmin,
		},
		{
			href: "/settings/members",
			title: "nav.membersDepartments",
			group: "nav.basicManagement",
			visible: true,
		},
		{
			href: "/settings",
			title: "settings.general",
			group: "nav.basicManagement",
			visible: true,
		},
		{
			href: "/settings/sso",
			title: "settings.sso",
			group: "nav.basicManagement",
			visible: true,
		},
		{
			href: customerSettingsRoutes.fields,
			title: "nav.customFields",
			group: "nav.salesManagement",
			visible: settings,
		},
		{
			href: "/settings/field-display",
			title: "nav.fieldDisplay",
			group: "nav.salesManagement",
			visible: isAdmin,
		},
		{
			href: customerSettingsPath,
			title: "nav.customerSettings",
			group: "nav.salesManagement",
			visible: settings,
		},
		{
			href: customerSettingsRoutes.sources,
			title: "nav.sourceSettings",
			group: "nav.salesManagement",
			visible: settings,
		},
		{
			href: customerSettingsRoutes.duplicate,
			title: "nav.duplicateSettings",
			group: "nav.salesManagement",
			visible: settings,
		},
		{
			href: "/products/settings",
			title: "nav.productSettings",
			group: "nav.tradeManagement",
			visible: true,
		},
		{
			href: "/settings/orders",
			title: "nav.orderSettings",
			group: "nav.tradeManagement",
			visible: true,
		},
		{
			href: "/settings/exchange-rates",
			title: "nav.exchangeRates",
			group: "nav.tradeManagement",
			visible: settings,
		},
		{
			href: "/settings/fund-accounts",
			title: "nav.fundAccounts",
			group: "nav.tradeManagement",
			visible: true,
		},
		{
			href: "/settings/fees",
			title: "nav.orderFeeItems",
			group: "nav.tradeManagement",
			visible: true,
		},
		{
			href: "/settings/mail-admin",
			title: "nav.mailAdmin",
			group: "nav.communicationManagement",
			visible: isAdmin,
		},
		{
			href: "/settings/sales-guide",
			title: "nav.salesGuide",
			group: "nav.communicationManagement",
			visible: true,
		},
		{
			href: "/settings/automation",
			title: "nav.automation",
			group: "nav.processRules",
			visible: isAdmin,
		},
		{
			href: customerSettingsRoutes["follow-task-rules"],
			title: "nav.taskSettings",
			group: "nav.processRules",
			visible: settings,
		},
		{
			href: "/settings/workflow-rules",
			title: "nav.workflowRules",
			group: "nav.processRules",
			visible: isAdmin,
		},
		{
			href: "/settings/approver-restrictions",
			title: "nav.approverRestrictions",
			group: "nav.processRules",
			visible: isAdmin,
		},
		{
			href: "/companies/export",
			title: "nav.customerExport",
			group: "nav.dataManagement",
			visible: read && can("company", "export"),
		},
		{
			href: "/settings/recycle",
			title: "nav.recycleBin",
			group: "nav.dataManagement",
			visible: can("settings", "manage_recycle_bin"),
		},
	];
	return entries
		.filter((entry) => entry.visible)
		.map(({ visible, ...entry }) => entry);
}

export function administrationEntryActive(
	entry: { href: string; tab?: string },
	pathname: string,
	tab?: string | null,
): boolean {
	if (pathname === customerSettingsPath && isAdministrationSettingsTab(tab))
		return entry.href === customerSettingsRoutes[tab];
	if (
		entry.href === "/settings/members" &&
		pathname === "/settings/access-hierarchy"
	)
		return true;
	if (pathname !== entry.href) return false;
	if (entry.tab) return entry.tab === tab;
	return true;
}

export const CUSTOMER_SETTINGS_TABS = [
	"groups",
	"stages",
	"business-types",
	"public-pool",
	"follow-rules",
	"intake-blacklist",
	"capacity",
	"activity",
] as const;

export const CUSTOMER_CONFIG_TABS = ["tags", "matching", "import"] as const;

export const customerSettingsPath = "/companies/settings";
export const customerConfigPath = "/companies/config";

export const customerSettingsRoutes = {
	fields: "/settings/fields",
	sources: "/settings/sources",
	duplicate: "/settings/duplicate",
	"follow-task-rules": "/settings/tasks",
} as const;

export type CustomerSettingsTab =
	| (typeof CUSTOMER_SETTINGS_TABS)[number]
	| (typeof CUSTOMER_CONFIG_TABS)[number];

export function isCustomerSettingsTab(
	value: string | null | undefined,
): value is CustomerSettingsTab {
	return (
		typeof value === "string" &&
		[...CUSTOMER_SETTINGS_TABS, ...CUSTOMER_CONFIG_TABS].some(
			(tab) => tab === value,
		)
	);
}

export function isAdministrationSettingsTab(
	value: string | null | undefined,
): value is keyof typeof customerSettingsRoutes {
	return (
		typeof value === "string" && Object.hasOwn(customerSettingsRoutes, value)
	);
}

export function customerSettingsRedirect(
	params: Record<string, string | string[] | undefined>,
) {
	const tab = params.tab;
	if (typeof tab !== "string") return null;

	const query = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (key === "tab" || value === undefined) continue;
		for (const item of Array.isArray(value) ? value : [value])
			query.append(key, item);
	}

	let pathname: string;
	if (isAdministrationSettingsTab(tab)) {
		pathname = customerSettingsRoutes[tab];
	} else if (CUSTOMER_CONFIG_TABS.some((value) => value === tab)) {
		pathname = customerConfigPath;
		query.set("tab", tab);
	} else if (tab === "pool-organizations") {
		pathname = customerSettingsPath;
		query.set("tab", "public-pool");
		query.set("section", "organizations");
	} else {
		return null;
	}

	return pathname + (query.size ? `?${query}` : "");
}

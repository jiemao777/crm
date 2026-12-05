import type { AccessAction, AccessResource } from "@crm/db/access-policy";
import { customerConfigPath } from "./customer-settings-tabs";

export function customerNavigation(
	can: (resource: AccessResource, action: AccessAction) => boolean,
) {
	const read = can("company", "read");
	return [
		{ href: "/companies", zh: "客户列表", en: "Customer list", visible: true },
		{
			href: "/companies/public",
			zh: "公海客户",
			en: "Public pool",
			visible: true,
		},
		{
			href: "/companies/archive-advice",
			zh: "建档建议",
			en: "Filing suggestions",
			visible: read,
		},
		{
			href: "/companies/duplicate-search",
			zh: "客户查重",
			en: "Duplicate search",
			visible: read && can("company", "duplicate_search"),
		},
		{
			href: customerConfigPath,
			zh: "客户设置",
			en: "Customer settings",
			visible: read || can("company", "create") || can("settings", "read"),
		},
	].filter((item) => item.visible);
}

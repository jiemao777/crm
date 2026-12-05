"use client";
import ChartRelationship from "@carbon/icons-react/es/ChartRelationship";
import DataBase from "@carbon/icons-react/es/DataBase";
import Email from "@carbon/icons-react/es/Email";
import Settings from "@carbon/icons-react/es/Settings";
import ShoppingCart from "@carbon/icons-react/es/ShoppingCart";
import UserMultiple from "@carbon/icons-react/es/UserMultiple";
import {
	SettingsNavigation,
	SettingsNavigationLink,
} from "@crm/ui/components/settings-navigation";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { useLanguage } from "@/lib/i18n";
import {
	administrationEntryActive,
	administrationGroups,
	administrationNavigation,
} from "@/lib/main-navigation";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

const GROUP_ICONS: Record<(typeof administrationGroups)[number], ReactNode> = {
	"nav.basicManagement": <Settings />,
	"nav.salesManagement": <UserMultiple />,
	"nav.tradeManagement": <ShoppingCart />,
	"nav.communicationManagement": <Email />,
	"nav.processRules": <ChartRelationship />,
	"nav.dataManagement": <DataBase />,
};

export function SettingsSidebar() {
	const access = useAccess();
	const { t } = useLanguage();
	const pathname = usePathname();
	const params = useSearchParams();
	const url = useWorkspaceUrl();
	const isAdmin = ["owner", "admin"].includes(
		access.permission?.systemRole ?? "",
	);
	const items = administrationNavigation(access.can, isAdmin);
	const active = (item: (typeof items)[number]) =>
		administrationEntryActive(
			item,
			pathname.slice(url("/").length) || "/",
			params.get("tab"),
		);
	const current = items.find(active);
	return (
		<SettingsNavigation
			title={t("nav.administration")}
			current={t(current?.title ?? "settings.general")}
			searchLabel={t("nav.searchMenu")}
			emptyLabel={t("nav.noMenuMatch")}
			collapseLabel={t("nav.collapseMenu")}
			expandLabel={t("nav.expandMenu")}
			groups={administrationGroups.flatMap((group) => {
				const entries = items.filter((item) => item.group === group);
				return entries.length
					? [
							{
								id: group,
								label: t(group),
								icon: GROUP_ICONS[group],
								items: entries.map((item) => ({
									id: item.href + ":" + (item.tab ?? ""),
									label: t(item.title),
									node: (
										<SettingsNavigationLink active={active(item)}>
											<Link
												href={
													url(item.href) + (item.tab ? "?tab=" + item.tab : "")
												}
												transitionTypes={["nav-lateral"]}
											>
												{t(item.title)}
											</Link>
										</SettingsNavigationLink>
									),
								})),
							},
						]
					: [];
			})}
		/>
	);
}

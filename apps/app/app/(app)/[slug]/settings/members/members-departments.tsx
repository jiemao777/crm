"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { SettingsTabs } from "@crm/ui/components/settings-tabs";
import { Tabs, TabsContent, TabsTrigger } from "@crm/ui/components/tabs";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { AccessSettings } from "../access/access-settings";
import { AccessHierarchySettings } from "../access-hierarchy/access-hierarchy-settings";
import { MembersTable } from "./members-table";

export function MembersDepartments({
	initialTab = "members",
	ubuntuViewer,
}: {
	initialTab?: "members" | "departments";
	ubuntuViewer?: string;
}) {
	const { language, t } = useLanguage();
	const access = useAccess();
	const [tab, setTab] = useQueryState(
		"section",
		parseAsStringLiteral(["members", "departments"] as const).withDefault(
			initialTab,
		),
	);
	const isAdmin = ["owner", "admin"].includes(
		access.permission?.systemRole ?? "",
	);
	if (access.pending)
		return (
			<p role="status">{localizeUiText(language, "正在加载…", "Loading…")}</p>
		);
	if (!access.permission)
		return (
			<Alert variant="destructive">
				<AlertDescription>
					{localizeUiText(
						language,
						"权限读取失败，请刷新重试。",
						"Could not load access. Refresh to retry.",
					)}
				</AlertDescription>
			</Alert>
		);
	return (
		<Tabs
			value={isAdmin ? tab : "members"}
			onValueChange={(value) =>
				void setTab(value === "departments" ? "departments" : "members")
			}
		>
			<SettingsTabs
				aria-label={t("nav.membersDepartments")}
				previousLabel={localizeUiText(
					language,
					"向左滚动标签",
					"Scroll tabs left",
				)}
				nextLabel={localizeUiText(
					language,
					"向右滚动标签",
					"Scroll tabs right",
				)}
			>
				<TabsTrigger value="members">{t("settings.members")}</TabsTrigger>
				{isAdmin && (
					<TabsTrigger value="departments">
						{localizeUiText(language, "部门", "Departments")}
					</TabsTrigger>
				)}
			</SettingsTabs>
			<TabsContent value="members">
				<MembersTable ubuntuViewer={ubuntuViewer} />
				{isAdmin && <AccessSettings mode="members" />}
			</TabsContent>
			{isAdmin && (
				<TabsContent value="departments">
					<AccessHierarchySettings />
				</TabsContent>
			)}
		</Tabs>
	);
}

"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { SettingsNotice } from "@crm/ui/components/settings-page";
import { SettingsTabs } from "@crm/ui/components/settings-tabs";
import { SettingsSection } from "@crm/ui/components/settings-workspace";
import { Tabs, TabsContent, TabsTrigger } from "@crm/ui/components/tabs";
import { parseAsStringLiteral, useQueryState, useQueryStates } from "nuqs";
import type { ComponentType } from "react";
import { canImportPublicCustomers } from "@/lib/customer-import-access";
import {
	CUSTOMER_CONFIG_TABS,
	CUSTOMER_SETTINGS_TABS,
	type CustomerSettingsTab,
	isCustomerSettingsTab,
} from "@/lib/customer-settings-tabs";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { CustomerActivitySettings } from "./customer-activity-settings";
import { CustomerBusinessTypeSettings } from "./customer-business-type-settings";
import { CustomerCapacitySettings } from "./customer-capacity-settings";
import { CustomerFollowRuleSettings } from "./customer-follow-rule-settings";
import { CustomerGroupSettings } from "./customer-group-settings";
import { CustomerImportSettings } from "./customer-import-settings";
import { CustomerIntakeBlacklistSettings } from "./customer-intake-blacklist-settings";
import { CustomerMatchingSettings } from "./customer-matching-settings";
import { CustomerPoolOrganizations } from "./customer-pool-organizations";
import { CustomerPoolSettings } from "./customer-pool-settings";
import { CustomerStageSettings } from "./customer-stage-settings";
import { CustomerTagSettings } from "./customer-tag-settings";

const poolSectionParser = parseAsStringLiteral(["organizations"] as const);

function PublicPoolSettings() {
	const [section] = useQueryState("section", poolSectionParser);
	const rules = <CustomerPoolSettings key="rules" />;
	const organizations = (
		<SettingsSection key="organizations" id="pool-organizations">
			<CustomerPoolOrganizations />
		</SettingsSection>
	);
	return (
		<div className="grid min-w-0 gap-4">
			{section === "organizations"
				? [organizations, rules]
				: [rules, organizations]}
		</div>
	);
}

const tabs = {
	groups: {
		label: ["客户分组", "Customer groups"],
		description: [
			"按分组管理客户，方便团队分类查看。",
			"Organize customers into groups for your team.",
		],
		Content: CustomerGroupSettings,
	},
	stages: {
		label: ["客户阶段", "Customer stages"],
		description: [
			"配置客户资料可选的阶段。",
			"Configure the stages available on customer records.",
		],
		Content: CustomerStageSettings,
	},
	"business-types": {
		label: ["客户类型", "Business types"],
		description: [
			"配置客户资料可选的业务类型。",
			"Configure the business types available on customer records.",
		],
		Content: CustomerBusinessTypeSettings,
	},
	"public-pool": {
		label: ["公海管理", "Public pool"],
		description: [
			"管理客户移入公海的规则、公海分组和归属。",
			"Manage release rules, pool groups and ownership.",
		],
		Content: PublicPoolSettings,
	},
	"follow-rules": {
		label: ["客户跟进规则", "Follow-up rules"],
		description: [
			"配置客户跟进和协作规则。",
			"Configure customer follow-up and collaboration rules.",
		],
		Content: CustomerFollowRuleSettings,
	},
	"intake-blacklist": {
		label: ["建档黑名单", "Contact creation blacklist"],
		description: [
			"按邮箱地址或后缀限制联系人建档。",
			"Restrict contact filing by email address or suffix.",
		],
		Content: CustomerIntakeBlacklistSettings,
	},
	capacity: {
		label: ["客户上限", "Holding limits"],
		description: [
			"设置成员可持有的客户数量上限。",
			"Limit the number of customers that members can hold.",
		],
		Content: CustomerCapacitySettings,
	},
	activity: {
		label: ["动态设置", "Activity settings"],
		description: [
			"设置往来邮件在客户动态里的显示范围。",
			"Choose which email exchanges appear in customer activity.",
		],
		Content: CustomerActivitySettings,
	},
	tags: { label: ["标签管理", "Tags"], Content: CustomerTagSettings },
	matching: {
		label: ["匹配度设置", "Matching criteria"],
		Content: CustomerMatchingSettings,
	},
	import: {
		label: ["客户导入", "Import"],
		Content: CustomerImportSettings,
	},
} satisfies Record<
	CustomerSettingsTab,
	{
		label: [string, string];
		description?: [string, string];
		Content: ComponentType;
	}
>;

const tabParser = parseAsStringLiteral([
	...CUSTOMER_SETTINGS_TABS,
	...CUSTOMER_CONFIG_TABS,
]);

export function CustomerSettings({
	area = "administration",
}: {
	area?: "administration" | "customer";
}) {
	const { language } = useLanguage();
	const { can, pending, permission, reason, retry } = useAccess();
	const [{ tab }, setSelection] = useQueryStates(
		{ tab: tabParser, section: poolSectionParser },
		{ history: "push" },
	);
	const settingsRead = can("settings", "read");
	const visible =
		area === "administration"
			? settingsRead
				? CUSTOMER_SETTINGS_TABS
				: []
			: CUSTOMER_CONFIG_TABS.filter((item) => {
					if (item === "tags") return can("company", "read");
					if (item === "matching") return settingsRead;
					return (
						can("company", "create") || canImportPublicCustomers(permission)
					);
				});
	const t = (zh: string, en: string) => localizeUiText(language, zh, en);

	if (pending)
		return (
			<p role="status">
				{t("正在读取客户配置权限…", "Loading customer settings permissions…")}
			</p>
		);
	if (visible.length === 0)
		return (
			<Alert>
				<AlertDescription>{reason}</AlertDescription>
				{!permission && (
					<Button variant="outline" onClick={() => void retry()}>
						{t("重试", "Retry")}
					</Button>
				)}
			</Alert>
		);
	const selected = visible.find((item) => item === tab) ?? visible[0];
	const tabLabel = t("客户设置", "Customer settings");
	const tabItems = visible.map((id) => (
		<TabsTrigger key={id} value={id}>
			{t(...tabs[id].label)}
		</TabsTrigger>
	));

	return (
		<Tabs
			className="min-w-0 gap-4"
			value={selected}
			onValueChange={(value) => {
				if (isCustomerSettingsTab(value)) {
					void setSelection({ tab: value, section: null });
				}
			}}
		>
			<SettingsTabs
				aria-label={tabLabel}
				previousLabel={t("向左滚动标签", "Scroll tabs left")}
				nextLabel={t("向右滚动标签", "Scroll tabs right")}
			>
				{tabItems}
			</SettingsTabs>
			{visible.map((id) => {
				const item = tabs[id];
				return (
					<TabsContent key={id} value={id} className="min-w-0">
						<div className="grid min-w-0 gap-4">
							{"description" in item && (
								<SettingsNotice>{t(...item.description)}</SettingsNotice>
							)}
							<item.Content />
						</div>
					</TabsContent>
				);
			})}
		</Tabs>
	);
}

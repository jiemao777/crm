"use client";

import { SettingsTabs } from "@crm/ui/components/settings-tabs";
import { Tabs, TabsContent, TabsTrigger } from "@crm/ui/components/tabs";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";
import { TeamMailTemplates } from "../../mail/mail-library-dialog";
import { MailAccountSettings } from "../mail-accounts/mail-account-settings";
import { MailBindingDirectory } from "./mail-binding-directory";

const mailAdminTab = parseAsStringLiteral([
	"bindings",
	"accounts",
	"templates",
] as const)
	.withDefault("bindings")
	.withOptions({ history: "push" });

export function MailAdminSettings() {
	const { language, t } = useLanguage();
	const [tab, setTab] = useQueryState("tab", mailAdminTab);
	return (
		<Tabs
			className="min-w-0 gap-4"
			value={tab}
			onValueChange={(value) => void setTab(mailAdminTab.parse(value))}
		>
			<SettingsTabs
				aria-label={t("nav.mailAdmin")}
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
				<TabsTrigger value="bindings">{t("mailAdmin.bindings")}</TabsTrigger>
				<TabsTrigger value="accounts">{t("settings.mailAccounts")}</TabsTrigger>
				<TabsTrigger value="templates">{t("mailAdmin.templates")}</TabsTrigger>
			</SettingsTabs>
			<TabsContent value="bindings" className="min-w-0 text-sm">
				<MailBindingDirectory />
			</TabsContent>
			<TabsContent value="accounts" className="min-w-0 text-sm">
				<MailAccountSettings />
			</TabsContent>
			<TabsContent value="templates" className="min-w-0 text-sm">
				<TeamMailTemplates />
			</TabsContent>
		</Tabs>
	);
}

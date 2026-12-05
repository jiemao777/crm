"use client";

import { SettingsTabs } from "@crm/ui/components/settings-tabs";
import { Tabs, TabsContent, TabsTrigger } from "@crm/ui/components/tabs";
import { parseAsStringLiteral, useQueryState } from "nuqs";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";
import { MailSalesGuide } from "../../mail/mail-sales-guide";
import { SalesGuideFlows } from "../../mail/sales-guide/flows/sales-guide-flows";

const guideKinds = ["script", "document", "advice"] as const;
const guideTab = parseAsStringLiteral(["flows", ...guideKinds] as const)
	.withDefault("flows")
	.withOptions({ history: "push" });

export function SalesGuideSettings() {
	const { language, t } = useLanguage();
	const [tab, setTab] = useQueryState("tab", guideTab);
	return (
		<Tabs
			className="min-w-0 gap-4"
			value={tab}
			onValueChange={(value) => void setTab(guideTab.parse(value))}
		>
			<SettingsTabs
				aria-label={t("nav.salesGuide")}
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
				<TabsTrigger value="flows">{t("salesGuide.flows")}</TabsTrigger>
				{guideKinds.map((kind) => (
					<TabsTrigger value={kind} key={kind}>
						{t(`salesGuide.${kind}`)}
					</TabsTrigger>
				))}
			</SettingsTabs>
			<TabsContent value="flows" className="min-w-0 text-sm">
				<SalesGuideFlows />
			</TabsContent>
			{guideKinds.map((kind) => (
				<TabsContent value={kind} key={kind} className="min-w-0">
					<MailSalesGuide
						appearance="settings"
						management
						fixedKind={kind}
						canReply={false}
						onReply={async () => false}
					/>
				</TabsContent>
			))}
		</Tabs>
	);
}

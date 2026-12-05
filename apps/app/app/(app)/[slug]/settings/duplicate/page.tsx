import { Button } from "@crm/ui/components/button";
import { SettingsActionBar } from "@crm/ui/components/settings-page";
import { SettingsTabs } from "@crm/ui/components/settings-tabs";
import { Tabs, TabsContent, TabsTrigger } from "@crm/ui/components/tabs";
import type { Metadata } from "next";
import type { SearchParams } from "nuqs/server";
import { IntentLink } from "@/components/intent-link";
import { getRequestLanguage, getRequestTranslation } from "@/lib/i18n-server";
import { localizeUiText } from "@/lib/ui-text";
import { workspaceUrl } from "@/lib/workspace-url";
import { CustomerDuplicateRuleSettings } from "../../companies/settings/customer-duplicate-rule-settings";
import { EnterpriseSettingsPage } from "../enterprise-settings-page";

export async function generateMetadata(): Promise<Metadata> {
	return { title: await getRequestTranslation("nav.duplicateSettings") };
}

export default async function DuplicateSettingsPage({
	params,
	searchParams,
}: {
	params: Promise<{ slug: string }>;
	searchParams: Promise<SearchParams>;
}) {
	const [{ slug }, query, language] = await Promise.all([
		params,
		searchParams,
		getRequestLanguage(),
	]);
	const lead = query.scenario === "lead";
	const scenarioAction = (
		<Button asChild size="sm" variant="outline">
			<IntentLink
				href={workspaceUrl(
					slug,
					lead ? "/settings/duplicate" : "/settings/duplicate?scenario=lead",
				)}
			>
				{lead
					? localizeUiText(language, "客户建档判重", "Customer filing rules")
					: localizeUiText(language, "线索建档判重", "Lead filing rules")}
			</IntentLink>
		</Button>
	);
	return (
		<EnterpriseSettingsPage title="nav.duplicateSettings" variant="tabs">
			{lead ? (
				<>
					<SettingsActionBar actions={scenarioAction} />
					<CustomerDuplicateRuleSettings scenario="LEAD" />
				</>
			) : (
				<Tabs defaultValue="customer" className="min-w-0 gap-4">
					<SettingsTabs
						aria-label={localizeUiText(
							language,
							"判重场景",
							"Duplicate scenarios",
						)}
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
						<TabsTrigger value="customer">
							{localizeUiText(
								language,
								"新建客户与已建档客户判重",
								"New customers against registered customers",
							)}
						</TabsTrigger>
					</SettingsTabs>
					<TabsContent value="customer" className="grid min-w-0 gap-4">
						<SettingsActionBar actions={scenarioAction} />
						<CustomerDuplicateRuleSettings scenario="CUSTOMER" />
					</TabsContent>
				</Tabs>
			)}
		</EnterpriseSettingsPage>
	);
}

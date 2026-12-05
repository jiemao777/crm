import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import { PageShell } from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { requireSession } from "@/lib/session";
import { SalesGuideSettings } from "./sales-guide-settings";

export default async function SalesGuideSettingsPage() {
	await requireSession();
	return (
		<PageShell surface="canvas">
			<SettingsPage variant="tabs">
				<SettingsPageHeader title={<TranslatedText k="nav.salesGuide" />} />
				<SalesGuideSettings />
			</SettingsPage>
		</PageShell>
	);
}

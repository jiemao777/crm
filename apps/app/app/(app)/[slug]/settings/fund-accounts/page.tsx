import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import { PageShell } from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { requireSession } from "@/lib/session";
import { FundAccountSettings } from "./fund-account-settings";

export default async function FundAccountsPage() {
	await requireSession();
	return (
		<PageShell>
			<SettingsPage variant="card">
				<SettingsPageHeader title={<TranslatedText k="nav.fundAccounts" />} />
				<FundAccountSettings />
			</SettingsPage>
		</PageShell>
	);
}

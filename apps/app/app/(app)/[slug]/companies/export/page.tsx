import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import { CustomerExportWorkspace } from "@/components/crm/customer-export-workspace";
import { PageShell } from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { requireSession } from "@/lib/session";

export default async function CustomerExportsPage() {
	await requireSession();
	return (
		<PageShell>
			<SettingsPage variant="card">
				<SettingsPageHeader title={<TranslatedText k="nav.customerExport" />} />
				<CustomerExportWorkspace />
			</SettingsPage>
		</PageShell>
	);
}

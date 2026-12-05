import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import { PageShell } from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { requireSession } from "@/lib/session";
import { ApproverRestrictionSettings } from "./approver-restriction-settings";

export default async function ApproverRestrictionsPage() {
	await requireSession();
	return (
		<PageShell>
			<SettingsPage variant="card">
				<SettingsPageHeader
					title={<TranslatedText k="nav.approverRestrictions" />}
				/>
				<ApproverRestrictionSettings />
			</SettingsPage>
		</PageShell>
	);
}

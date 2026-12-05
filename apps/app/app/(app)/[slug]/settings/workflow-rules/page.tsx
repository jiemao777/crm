import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import { PageShell } from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { requireSession } from "@/lib/session";
import { WorkflowRulesSettings } from "./workflow-rules-settings";

export const metadata = { title: "审批与编号" };

export default async function WorkflowRulesPage() {
	await requireSession();
	return (
		<PageShell>
			<SettingsPage variant="card">
				<SettingsPageHeader title={<TranslatedText k="nav.workflowRules" />} />
				<WorkflowRulesSettings />
			</SettingsPage>
		</PageShell>
	);
}

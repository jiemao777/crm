import { EnterpriseSettingsPage } from "../enterprise-settings-page";
import { SourceSettings } from "./source-settings";

export default function SourcesPage() {
	return (
		<EnterpriseSettingsPage title="nav.sourceSettings" variant="card">
			<SourceSettings />
		</EnterpriseSettingsPage>
	);
}

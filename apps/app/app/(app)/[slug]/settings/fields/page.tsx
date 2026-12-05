import {
	CustomerFieldSettings,
	CustomerFieldSettingsDescription,
} from "../../companies/settings/customer-field-settings";
import { EnterpriseSettingsPage } from "../enterprise-settings-page";

export default function FieldsPage() {
	return (
		<EnterpriseSettingsPage
			title="nav.customFields"
			variant="card"
			description={<CustomerFieldSettingsDescription />}
		>
			<CustomerFieldSettings standalone />
		</EnterpriseSettingsPage>
	);
}

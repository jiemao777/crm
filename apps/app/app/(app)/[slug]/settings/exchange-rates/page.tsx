import { EnterpriseSettingsPage } from "../enterprise-settings-page";
import { ExchangeRateSettings } from "./exchange-rate-settings";

export default function ExchangeRatesPage() {
	return (
		<EnterpriseSettingsPage title="nav.exchangeRates" variant="tabs">
			<ExchangeRateSettings />
		</EnterpriseSettingsPage>
	);
}

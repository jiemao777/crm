import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import { PageShell } from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { requireSession } from "@/lib/session";
import { OrderFeeSettings } from "./order-fee-settings";

export default async function OrderFeeSettingsPage() {
	await requireSession();
	return (
		<PageShell>
			<SettingsPage variant="card">
				<SettingsPageHeader title={<TranslatedText k="nav.orderFeeItems" />} />
				<OrderFeeSettings />
			</SettingsPage>
		</PageShell>
	);
}

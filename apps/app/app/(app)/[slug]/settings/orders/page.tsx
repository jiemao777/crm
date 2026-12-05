import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import { PageShell } from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { requireSession } from "@/lib/session";
import { OrderSettings } from "./order-settings";

export default async function OrderSettingsPage() {
	await requireSession();
	return (
		<PageShell surface="canvas">
			<SettingsPage variant="tabs">
				<SettingsPageHeader title={<TranslatedText k="nav.orderSettings" />} />
				<OrderSettings />
			</SettingsPage>
		</PageShell>
	);
}

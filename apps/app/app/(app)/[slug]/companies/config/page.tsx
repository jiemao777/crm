import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import { PageShell } from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { requireSession } from "@/lib/session";
import { HydrateClient } from "@/lib/trpc/hydrate";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { CustomerSettings } from "../settings/customer-settings";

export default async function CustomerConfigPage() {
	await requireSession();
	await getServerQueryClient().prefetchQuery(
		getServerTrpc().access.me.queryOptions(),
	);

	return (
		<PageShell surface="canvas">
			<SettingsPage variant="tabs">
				<SettingsPageHeader
					title={<TranslatedText k="nav.customerSettings" />}
				/>
				<HydrateClient>
					<CustomerSettings area="customer" />
				</HydrateClient>
			</SettingsPage>
		</PageShell>
	);
}

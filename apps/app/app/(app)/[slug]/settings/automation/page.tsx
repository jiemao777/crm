import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { requireSession } from "@/lib/session";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { CustomerCreationCard } from "./customer-creation-card";

export default async function AutomationPage() {
	await requireSession();
	const { systemRole } = await getServerQueryClient().fetchQuery(
		getServerTrpc().access.me.queryOptions(),
	);
	if (systemRole !== "owner" && systemRole !== "admin") notFound();

	return (
		<PageShell>
			<SettingsPage variant="card">
				<SettingsPageHeader title={<TranslatedText k="nav.automation" />} />
				<CustomerCreationCard />
			</SettingsPage>
		</PageShell>
	);
}

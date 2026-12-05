import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { requireSession } from "@/lib/session";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { AccessQueryForm } from "./access-query-form";

export default async function AccessQueryPage() {
	await requireSession();
	const { systemRole } = await getServerQueryClient().fetchQuery(
		getServerTrpc().access.me.queryOptions(),
	);
	if (systemRole !== "owner" && systemRole !== "admin") notFound();

	return (
		<PageShell>
			<SettingsPage variant="card">
				<SettingsPageHeader title={<TranslatedText k="nav.accessQuery" />} />
				<AccessQueryForm />
			</SettingsPage>
		</PageShell>
	);
}

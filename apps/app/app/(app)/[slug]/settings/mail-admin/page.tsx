import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { requireSession } from "@/lib/session";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { MailAdminSettings } from "./mail-admin-settings";

export default async function MailAdminPage() {
	await requireSession();
	const access = await getServerQueryClient().fetchQuery(
		getServerTrpc().access.me.queryOptions(),
	);
	if (access.systemRole !== "owner" && access.systemRole !== "admin")
		notFound();

	return (
		<PageShell surface="canvas">
			<SettingsPage variant="tabs">
				<SettingsPageHeader title={<TranslatedText k="nav.mailAdmin" />} />
				<MailAdminSettings />
			</SettingsPage>
		</PageShell>
	);
}

import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { requireSession } from "@/lib/session";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { FieldDisplaySettings } from "./field-display-settings";

export default async function FieldDisplayPage() {
	await requireSession();
	const { systemRole } = await getServerQueryClient().fetchQuery(
		getServerTrpc().access.me.queryOptions(),
	);
	if (systemRole !== "owner" && systemRole !== "admin") notFound();
	return (
		<PageShell surface="canvas">
			<SettingsPage variant="tabs">
				<SettingsPageHeader title={<TranslatedText k="nav.fieldDisplay" />} />
				<FieldDisplaySettings />
			</SettingsPage>
		</PageShell>
	);
}

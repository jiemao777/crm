import {
	SettingsContent,
	SettingsSection,
} from "@crm/ui/components/settings-workspace";
import {
	PageShell,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { requireSession } from "@/lib/session";
import { HydrateClient } from "@/lib/trpc/hydrate";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { MailSettings, MailSettingsTitle } from "./mail-settings";

export default async function MailSettingsPage() {
	await requireSession();
	const trpc = getServerTrpc();
	const queryClient = getServerQueryClient();
	await Promise.all([
		queryClient.prefetchQuery(trpc.mailSettings.preferences.queryOptions({})),
		queryClient.prefetchQuery(trpc.mailSettings.options.queryOptions()),
	]);
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>
						<MailSettingsTitle />
					</PageShellTitle>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent>
				<HydrateClient>
					<SettingsContent width="wide">
						<SettingsSection id="settings-mail">
							<MailSettings />
						</SettingsSection>
					</SettingsContent>
				</HydrateClient>
			</PageShellContent>
		</PageShell>
	);
}

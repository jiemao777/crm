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
import {
	MailAccountSettings,
	MailAccountSettingsTitle,
} from "./mail-account-settings";

export default async function MailAccountsPage({
	searchParams,
}: {
	searchParams: Promise<{ mailGoogle?: string }>;
}) {
	await requireSession();
	const { mailGoogle } = await searchParams;
	const trpc = getServerTrpc();
	const queries = getServerQueryClient();
	await Promise.all([
		queries.prefetchQuery(trpc.mailAccounts.list.queryOptions()),
		queries.prefetchQuery(trpc.mailSettings.preferences.queryOptions({})),
		queries.prefetchQuery(trpc.access.me.queryOptions()),
		queries.prefetchQuery(trpc.mailAccounts.googleStatus.queryOptions()),
	]);
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>
						<MailAccountSettingsTitle />
					</PageShellTitle>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent>
				<HydrateClient>
					<SettingsContent>
						<SettingsSection id="settings-mail-accounts">
							<MailAccountSettings
								oauthResult={
									["connected", "canceled", "failed"].includes(mailGoogle ?? "")
										? mailGoogle
										: undefined
								}
							/>
						</SettingsSection>
					</SettingsContent>
				</HydrateClient>
			</PageShellContent>
		</PageShell>
	);
}

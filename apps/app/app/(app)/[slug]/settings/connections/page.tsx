import {
	SettingsContent,
	SettingsSection,
} from "@crm/ui/components/settings-workspace";
import type { Metadata } from "next";
import {
	PageShell,
	PageShellContent,
	PageShellDescription,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { getRequestTranslation } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { HydrateClient } from "@/lib/trpc/hydrate";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { SettingsSectionLinks } from "../settings-section-links";
import { GoogleConnection } from "./google-connection";
import { MailSharing } from "./mail-sharing";
import { ZohoConnection } from "./zoho-connection";

export async function generateMetadata(): Promise<Metadata> {
	return { title: await getRequestTranslation("settings.connections") };
}

export default async function ConnectionsSettingsPage({
	searchParams,
}: {
	searchParams: Promise<{ error?: string | string[] }>;
}) {
	const session = await requireSession();

	const trpc = getServerTrpc();
	const queryClient = getServerQueryClient();

	const [{ error }] = await Promise.all([
		searchParams,
		queryClient.prefetchQuery(trpc.google.status.queryOptions()),
	]);

	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>
						<TranslatedText k="settings.connections" />
					</PageShellTitle>
					<PageShellDescription>
						<TranslatedText k="settings.connectionsDescription" />
					</PageShellDescription>
				</PageShellHeading>
			</PageShellHeader>

			<PageShellContent>
				<HydrateClient>
					<SettingsContent>
						<SettingsSectionLinks page="connections" />
						<SettingsSection id="settings-gmail">
							<GoogleConnection
								connectError={Array.isArray(error) ? error[0] : error}
							/>
						</SettingsSection>
						<SettingsSection id="settings-zoho">
							<ZohoConnection />
						</SettingsSection>
						<SettingsSection id="settings-sharing">
							<MailSharing userId={session.user.id} />
						</SettingsSection>
					</SettingsContent>
				</HydrateClient>
			</PageShellContent>
		</PageShell>
	);
}

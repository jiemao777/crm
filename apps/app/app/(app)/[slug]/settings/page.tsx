import { grantScopes } from "@crm/db/access-policy";
import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import {
	SettingsContent,
	SettingsSection,
} from "@crm/ui/components/settings-workspace";
import type { Metadata } from "next";
import { PageShell } from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { getRequestTranslation } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { HydrateClient } from "@/lib/trpc/hydrate";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { AgentProviders } from "./agent-providers";
import { MailTranslationSettings } from "./mail-translation-settings";
import { MenuSettings } from "./menu-settings";
import { ResearchProvider } from "./research-provider";
import { SettingsSectionLinks } from "./settings-section-links";
import { WorkspaceAiSettings } from "./workspace-ai-settings";
import { WorkspaceForm } from "./workspace-form";

export async function generateMetadata(): Promise<Metadata> {
	return { title: await getRequestTranslation("settings.general") };
}

export default async function GeneralSettingsPage() {
	await requireSession();

	const trpc = getServerTrpc();
	const queryClient = getServerQueryClient();
	const access = await queryClient.fetchQuery(trpc.access.me.queryOptions());
	const canReadSettings =
		!access.enabled ||
		grantScopes(access.grants, "settings", "read").length > 0;

	await Promise.all([
		queryClient.prefetchQuery(trpc.workspace.get.queryOptions()),
		...(canReadSettings
			? [
					queryClient.prefetchQuery(trpc.settings.aiStatus.queryOptions()),
					queryClient.prefetchQuery(
						trpc.settings.agentProviders.queryOptions(),
					),
					queryClient.prefetchQuery(
						trpc.settings.researchProvider.queryOptions(),
					),
					queryClient.prefetchQuery(
						trpc.settings.mailTranslation.queryOptions(),
					),
				]
			: []),
	]);

	return (
		<PageShell>
			<SettingsPage variant="card">
				<SettingsPageHeader
					title={<TranslatedText k="settings.general" />}
					description={<TranslatedText k="settings.generalDescription" />}
				/>
				<HydrateClient>
					<SettingsContent width="full">
						<SettingsSectionLinks
							page="general"
							showServiceSettings={canReadSettings}
						/>
						<SettingsSection id="settings-workspace">
							<WorkspaceForm />
						</SettingsSection>
						<SettingsSection id="settings-menu">
							<MenuSettings />
						</SettingsSection>
						{canReadSettings ? (
							<>
								<SettingsSection id="settings-ai">
									<WorkspaceAiSettings />
								</SettingsSection>
								<SettingsSection id="settings-research">
									<ResearchProvider />
								</SettingsSection>
								<SettingsSection id="settings-agent">
									<AgentProviders />
								</SettingsSection>
								<SettingsSection id="settings-mail-translation">
									<MailTranslationSettings />
								</SettingsSection>
							</>
						) : null}
					</SettingsContent>
				</HydrateClient>
			</SettingsPage>
		</PageShell>
	);
}

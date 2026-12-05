import { SettingsContent } from "@crm/ui/components/settings-workspace";
import {
	PageShell,
	PageShellContent,
	PageShellDescription,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { getRequestLanguage } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { HydrateClient } from "@/lib/trpc/hydrate";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { localizeUiText } from "@/lib/ui-text";
import { MailOrganizationSettings } from "./organization-settings";

export default async function MailOrganizationPage() {
	await requireSession();
	const language = await getRequestLanguage();
	const trpc = getServerTrpc();
	await getServerQueryClient().prefetchQuery(
		trpc.mailOrganization.list.queryOptions(),
	);
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>
						{language !== "en"
							? localizeUiText(language, "邮件分类与规则")
							: "Mail organization and rules"}
					</PageShellTitle>
					<PageShellDescription>
						{language !== "en"
							? localizeUiText(
									language,
									"管理个人文件夹、标签、收发件规则和黑名单。",
								)
							: "Manage personal folders, labels, incoming and outgoing rules, and blocked senders."}
					</PageShellDescription>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent>
				<HydrateClient>
					<SettingsContent>
						<MailOrganizationSettings />
					</SettingsContent>
				</HydrateClient>
			</PageShellContent>
		</PageShell>
	);
}

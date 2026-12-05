import { grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import {
	SettingsPage,
	SettingsPageHeader,
	type SettingsPageVariant,
} from "@crm/ui/components/settings-page";
import type { ReactNode } from "react";
import { PageShell } from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import type { TranslationKey } from "@/lib/i18n-core";
import { requireSession } from "@/lib/session";
import { HydrateClient } from "@/lib/trpc/hydrate";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";

export async function EnterpriseSettingsPage({
	title,
	description,
	variant,
	children,
}: {
	title: TranslationKey;
	description?: ReactNode;
	variant: SettingsPageVariant;
	children: ReactNode;
}) {
	await requireSession();
	const access = await getServerQueryClient().fetchQuery(
		getServerTrpc().access.me.queryOptions(),
	);
	const canRead =
		!access.enabled ||
		grantScopes(access.grants, "settings", "read").length > 0;
	const heading = <TranslatedText k={title} />;
	const content = canRead ? (
		<HydrateClient>{children}</HydrateClient>
	) : (
		<Alert>
			<AlertDescription>
				<TranslatedText k="settings.noReadPermission" />
			</AlertDescription>
		</Alert>
	);
	return (
		<PageShell surface={variant === "tabs" ? "canvas" : "default"}>
			<SettingsPage variant={variant}>
				<SettingsPageHeader
					title={heading}
					description={canRead ? description : undefined}
				/>
				{content}
			</SettingsPage>
		</PageShell>
	);
}

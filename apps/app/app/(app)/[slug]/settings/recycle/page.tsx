import { grantScopes } from "@crm/db/access-policy";
import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@crm/ui/components/tabs";
import { notFound } from "next/navigation";
import { PageShell } from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { requireSession } from "@/lib/session";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { CustomerRecycleSettings } from "./recycle-settings";

export default async function RecyclePage() {
	await requireSession();
	const permission = await getServerQueryClient().fetchQuery(
		getServerTrpc().access.me.queryOptions(),
	);
	if (
		!grantScopes(permission.grants, "settings", "manage_recycle_bin").includes(
			"all",
		)
	)
		notFound();
	return (
		<PageShell surface="canvas">
			<SettingsPage variant="tabs">
				<SettingsPageHeader title={<TranslatedText k="nav.recycleBin" />} />
				<Tabs defaultValue="customers" className="min-w-0 gap-4">
					<TabsList variant="settings" scrollable className="w-full border-b">
						<TabsTrigger value="customers">
							<TranslatedText k="nav.customers" />
						</TabsTrigger>
					</TabsList>
					<TabsContent value="customers" className="min-w-0 text-sm">
						<CustomerRecycleSettings />
					</TabsContent>
				</Tabs>
			</SettingsPage>
		</PageShell>
	);
}

import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import type { Metadata } from "next";
import type { SearchParams } from "nuqs/server";
import { PageShell } from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { getRequestTranslation } from "@/lib/i18n-server";
import { requireSession } from "@/lib/session";
import { HydrateClient } from "@/lib/trpc/hydrate";
import { getServerQueryClient, getServerTrpc } from "@/lib/trpc/server";
import { MembersDepartments } from "./members-departments";
import { membersSearchParams } from "./members-search-params";

export async function generateMetadata(): Promise<Metadata> {
	return { title: await getRequestTranslation("nav.membersDepartments") };
}

export default async function MembersSettingsPage({
	searchParams,
}: {
	searchParams: Promise<SearchParams>;
}) {
	const session = await requireSession();

	const values = await membersSearchParams.load(searchParams);

	const trpc = getServerTrpc();
	const queryClient = getServerQueryClient();

	await Promise.all([
		queryClient.prefetchQuery(trpc.workspace.get.queryOptions()),
		queryClient.prefetchQuery(
			trpc.workspace.members.queryOptions(membersSearchParams.toInput(values)),
		),
	]);

	return (
		<PageShell className="min-h-0">
			<SettingsPage variant="card">
				<SettingsPageHeader
					title={<TranslatedText k="nav.membersDepartments" />}
					description={<TranslatedText k="settings.membersDescription" />}
				/>
				<HydrateClient>
					<MembersDepartments
						ubuntuViewer={
							process.env.AUTH_COOKIE_PREFIX === "crm-pangoo-local" &&
							process.env.PANGOO_ACCESS_AUTHORITY_URL
								? session.user.id
								: undefined
						}
					/>
				</HydrateClient>
			</SettingsPage>
		</PageShell>
	);
}

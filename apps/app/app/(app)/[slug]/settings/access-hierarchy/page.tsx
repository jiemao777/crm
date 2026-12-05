import {
	SettingsPage,
	SettingsPageHeader,
} from "@crm/ui/components/settings-page";
import { PageShell } from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { requireSession } from "@/lib/session";
import { HydrateClient } from "@/lib/trpc/hydrate";
import { MembersDepartments } from "../members/members-departments";

export default async function AccessHierarchyPage() {
	const session = await requireSession();
	return (
		<PageShell>
			<SettingsPage variant="card">
				<SettingsPageHeader
					title={<TranslatedText k="nav.membersDepartments" />}
				/>
				<HydrateClient>
					<MembersDepartments
						initialTab="departments"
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

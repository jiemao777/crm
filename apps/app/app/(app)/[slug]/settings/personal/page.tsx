import { Button } from "@crm/ui/components/button";
import {
	SettingsContent,
	SettingsSection,
} from "@crm/ui/components/settings-workspace";
import type { Metadata } from "next";
import { IntentLink } from "@/components/intent-link";
import {
	PageShell,
	PageShellContent,
	PageShellHeader,
	PageShellHeading,
	PageShellTitle,
} from "@/components/page-shell";
import { TranslatedText } from "@/components/translated-text";
import { getRequestTranslation } from "@/lib/i18n-server";
import { personalSettingsLinks } from "@/lib/main-navigation";
import { requireSession } from "@/lib/session";
import { workspaceUrl } from "@/lib/workspace-url";
import { ChangePassword } from "../change-password";

export async function generateMetadata(): Promise<Metadata> {
	return { title: await getRequestTranslation("settings.personal") };
}

export default async function PersonalSettingsPage({
	params,
}: {
	params: Promise<{ slug: string }>;
}) {
	const [, { slug }, title] = await Promise.all([
		requireSession(),
		params,
		getRequestTranslation("settings.personal"),
	]);
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellHeading>
					<PageShellTitle>{title}</PageShellTitle>
				</PageShellHeading>
			</PageShellHeader>
			<PageShellContent>
				<SettingsContent>
					<nav aria-label={title} className="flex flex-wrap gap-2">
						{personalSettingsLinks.map((entry) => (
							<Button asChild key={entry.href} size="sm" variant="outline">
								<IntentLink href={workspaceUrl(slug, entry.href)}>
									<TranslatedText k={entry.title} />
								</IntentLink>
							</Button>
						))}
					</nav>
					<SettingsSection id="settings-password">
						<ChangePassword />
					</SettingsSection>
				</SettingsContent>
			</PageShellContent>
		</PageShell>
	);
}

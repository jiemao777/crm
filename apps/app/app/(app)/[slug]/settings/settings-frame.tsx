"use client";

import ArrowLeft from "@carbon/icons-react/es/ArrowLeft";
import { Button } from "@crm/ui/components/button";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { IntentLink } from "@/components/intent-link";
import { useLanguage } from "@/lib/i18n";
import {
	personalSettingsArea,
	personalSettingsHome,
	personalSettingsLinks,
} from "@/lib/main-navigation";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

export function SettingsFrame({
	sidebar,
	children,
}: {
	sidebar: ReactNode;
	children: ReactNode;
}) {
	const pathname = usePathname();
	const url = useWorkspaceUrl();
	const { t } = useLanguage();
	const area = personalSettingsArea(pathname, url);
	if (!area) {
		return (
			<div className="flex min-h-0 min-w-0 flex-1 flex-col md:flex-row">
				{sidebar}
				{children}
			</div>
		);
	}
	const atHome = pathname === url(personalSettingsHome);
	const back =
		area === "mail"
			? { href: "/mail", label: t("settings.backToMail") }
			: atHome
				? { href: "/", label: t("settings.backToOverview") }
				: { href: personalSettingsHome, label: t("settings.backToPersonal") };
	return (
		<div className="flex min-h-0 min-w-0 flex-1 flex-col">
			<div className="flex flex-wrap items-center gap-2 border-b bg-card px-4 py-1">
				<Button asChild size="sm" variant="ghost">
					<IntentLink href={url(back.href)}>
						<ArrowLeft />
						{back.label}
					</IntentLink>
				</Button>
				{area === "mail" &&
					personalSettingsLinks
						.filter(
							(item) => item.area === "mail" && url(item.href) !== pathname,
						)
						.map((item) => (
							<Button key={item.href} asChild size="sm" variant="link">
								<IntentLink href={url(item.href)}>{t(item.title)}</IntentLink>
							</Button>
						))}
			</div>
			{children}
		</div>
	);
}

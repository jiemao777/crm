"use client";

import { SettingsSectionLinks as SectionLinks } from "@crm/ui/components/settings-workspace";
import { useMountEffect } from "@crm/ui/hooks/use-mount-effect";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/lib/i18n";
import { personalSettingsHome } from "@/lib/main-navigation";
import { localizeUiText } from "@/lib/ui-text";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

export function SettingsSectionLinks({
	page,
	showServiceSettings = true,
}: {
	page: "general" | "connections";
	showServiceSettings?: boolean;
}) {
	const { language, t } = useLanguage();
	const router = useRouter();
	const url = useWorkspaceUrl();
	useMountEffect(() => {
		if (page !== "general") return;
		function redirectPasswordBookmark() {
			if (window.location.hash === "#settings-password") {
				router.replace(`${url(personalSettingsHome)}#settings-password`);
			}
		}
		redirectPasswordBookmark();
		window.addEventListener("hashchange", redirectPasswordBookmark);
		return () =>
			window.removeEventListener("hashchange", redirectPasswordBookmark);
	});
	return (
		<SectionLinks
			label={localizeUiText(language, "本页设置", "On this page")}
			items={
				page === "general"
					? [
							{ id: "settings-workspace", label: t("settings.workspace") },
							{
								id: "settings-menu",
								label: localizeUiText(language, "菜单显示", "Menu items"),
							},
							...(showServiceSettings
								? [
										{ id: "settings-ai", label: t("settings.workspaceAi") },
										{
											id: "settings-research",
											label: localizeUiText(
												language,
												"研究服务",
												"Research provider",
											),
										},
										{
											id: "settings-agent",
											label: localizeUiText(
												language,
												"AI 服务",
												"AI providers",
											),
										},
										{
											id: "settings-mail-translation",
											label: localizeUiText(
												language,
												"邮件翻译",
												"Mail translation",
											),
										},
									]
								: []),
						]
					: [
							{ id: "settings-gmail", label: "Gmail" },
							{ id: "settings-zoho", label: "Zoho Mail" },
							{
								id: "settings-sharing",
								label: localizeUiText(language, "邮箱授权", "Mailbox sharing"),
							},
						]
			}
		/>
	);
}

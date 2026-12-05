"use client";

import { AppearanceMenu as SharedAppearanceMenu } from "@crm/ui/components/appearance-menu";
import { useLanguage } from "@/lib/i18n";

export function AppearanceMenu() {
	const { t, language } = useLanguage();
	const en = language === "en";
	return (
		<SharedAppearanceMenu
			labels={{
				appearance: t("appearance.title"),
				mode: t("appearance.mode"),
				light: t("header.lightMode"),
				dark: t("header.darkMode"),
				system: t("appearance.system"),
				uiStyleLabel: en ? "Interface style" : "界面风格",
				larkLabel: en ? "Modern" : "效率新版",
				classicLabel: en ? "Classic" : "经典原版",
				accentLabel: en ? "Accent color" : "主题主色",
				resetLabel: en ? "Reset" : "重置",
			}}
		/>
	);
}

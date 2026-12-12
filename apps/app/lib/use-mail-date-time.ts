"use client";

import { DEFAULT_MAIL_TIME_ZONE } from "@crm/db/mail-preferences";
import { zonedDateFormat } from "@crm/db/zoned-date-format";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "./i18n";
import { localeFor } from "./i18n-core";
import { useTRPC } from "./trpc/client";
import { useAccess } from "./use-access";

export function useMailTimeZone() {
	const trpc = useTRPC();
	const access = useAccess();
	const preferences = useQuery({
		...trpc.mailSettings.preferences.queryOptions({}),
		enabled: access.can("mail", "read"),
	});
	return preferences.data?.effective.timeZone ?? DEFAULT_MAIL_TIME_ZONE;
}

export function useMailDateTime() {
	const { language } = useLanguage();
	const timeZone = useMailTimeZone();
	const format = zonedDateFormat(localeFor(language), {
		dateStyle: "medium",
		timeStyle: "short",
		timeZone,
	});
	return (value: string | number | Date) => format.format(new Date(value));
}

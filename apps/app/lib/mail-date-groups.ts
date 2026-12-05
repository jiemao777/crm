import { localizeUiText } from "@/lib/ui-text";
import type { Language } from "./i18n-core";
import { mailCalendarDay, shiftMailCalendarDay } from "./mail-time-zone";

export type MailDateGroup = { key: string; label: string };

export function mailDateGroup(
	value: Date,
	now: Date,
	language: Language,
	timeZone: string,
): MailDateGroup {
	const day = mailCalendarDay(value, timeZone);
	const today = mailCalendarDay(now, timeZone);
	if (day.key === today.key)
		return {
			key: "today",
			label: language !== "en" ? localizeUiText(language, "今天") : "Today",
		};
	if (day.key === shiftMailCalendarDay(today.key, -1))
		return {
			key: "yesterday",
			label: language !== "en" ? localizeUiText(language, "昨天") : "Yesterday",
		};
	if (
		day.year === today.year &&
		day.month === today.month &&
		day.key < today.key
	)
		return {
			key: "month",
			label:
				language !== "en" ? localizeUiText(language, "本月") : "This month",
		};
	const month = String(day.month).padStart(2, "0");
	return {
		key: `${day.year}-${month}`,
		label:
			language !== "en"
				? localizeUiText(language, {
						parts: ["", "年", "月"],
						values: [day.year, month],
					})
				: new Intl.DateTimeFormat("en", {
						month: "long",
						year: "numeric",
						timeZone: "UTC",
					}).format(new Date(Date.UTC(day.year, day.month - 1, 1))),
	};
}

export function mailDateGroups(
	values: Date[],
	now: Date,
	language: Language,
	timeZone: string,
) {
	const groups = values.map((value) =>
		mailDateGroup(value, now, language, timeZone),
	);
	const counts = new Map<string, number>();
	for (const group of groups)
		counts.set(group.key, (counts.get(group.key) ?? 0) + 1);
	return groups.map((group, index) => ({
		...group,
		first: index === 0 || groups[index - 1]?.key !== group.key,
		count: counts.get(group.key) ?? 0,
		heading: `${group.label} (${counts.get(group.key) ?? 0} ${language !== "en" ? localizeUiText(language, "个会话") : counts.get(group.key) === 1 ? "conversation" : "conversations"})`,
	}));
}

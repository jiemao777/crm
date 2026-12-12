import { zonedDateFormat } from "@crm/db/zoned-date-format";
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
	const today = mailCalendarDay(now, timeZone);
	return groupForDay(
		mailCalendarDay(value, timeZone),
		today,
		shiftMailCalendarDay(today.key, -1),
		language,
	);
}

function groupForDay(
	day: ReturnType<typeof mailCalendarDay>,
	today: ReturnType<typeof mailCalendarDay>,
	yesterday: string,
	language: Language,
): MailDateGroup {
	if (day.key === today.key)
		return {
			key: "today",
			label: language !== "en" ? localizeUiText(language, "今天") : "Today",
		};
	if (day.key === yesterday)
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
				: zonedDateFormat("en", {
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
	if (!values.length) return [];
	const today = mailCalendarDay(now, timeZone);
	const yesterday = shiftMailCalendarDay(today.key, -1);
	const groups = values.map((value) =>
		groupForDay(mailCalendarDay(value, timeZone), today, yesterday, language),
	);
	const counts = new Map<string, number>();
	for (const group of groups)
		counts.set(group.key, (counts.get(group.key) ?? 0) + 1);
	return groups.map((group, index) => {
		const count = counts.get(group.key) ?? 0;
		const unit =
			language !== "en"
				? localizeUiText(language, "个会话")
				: count === 1
					? "conversation"
					: "conversations";
		return {
			...group,
			first: index === 0 || groups[index - 1]?.key !== group.key,
			count,
			heading: `${group.label} (${count} ${unit})`,
		};
	});
}

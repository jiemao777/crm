import type { Language } from "./i18n-core";

const months = [
	"一月",
	"二月",
	"三月",
	"四月",
	"五月",
	"六月",
	"七月",
	"八月",
	"九月",
	"十月",
	"十一月",
	"十二月",
];

export function customerTimelineGroupLabel(
	group: { key: string; label: string },
	language: Language,
) {
	if (group.label === "recent") return language === "en" ? "Recent" : "最近";
	if (group.key.startsWith("month:")) {
		const month = Number(group.label);
		if (month < 1 || month > 12 || !Number.isInteger(month)) return group.label;
		return language === "en"
			? new Intl.DateTimeFormat("en", {
					month: "long",
					timeZone: "UTC",
				}).format(new Date(Date.UTC(2000, month - 1, 1)))
			: (months[month - 1] ?? group.label);
	}
	return language === "en" ? group.label : `${group.label}年`;
}

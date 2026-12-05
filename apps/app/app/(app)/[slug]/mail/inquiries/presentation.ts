import type { TranslationKey, TranslationValues } from "@/lib/i18n-core";

type Translate = (key: TranslationKey, values?: TranslationValues) => string;

export const statuses = [
	"UNASSIGNED",
	"ASSIGNED",
	"REPLIED",
	"INVALID",
] as const;
export type Status = (typeof statuses)[number];

export function duration(t: Translate, milliseconds: number) {
	const minutes = Math.max(0, Math.floor(milliseconds / 60000));
	const hours = Math.floor(minutes / 60);
	return hours >= 24
		? t("websiteInquiry.daysHours", {
				days: Math.floor(hours / 24),
				hours: hours % 24,
			})
		: t("websiteInquiry.hoursMins", { hours, minutes: minutes % 60 });
}

const matchLabels: Record<string, TranslationKey> = {
	待核对: "websiteInquiry.check",
	新线索: "websiteInquiry.newLead",
	可能为同一公司: "websiteInquiry.possible",
	多个客户邮箱匹配: "websiteInquiry.multiple",
	公海客户: "websiteInquiry.public",
	"老客户（未分配）": "websiteInquiry.existingUnowned",
};

export function matchText(t: Translate, label: string) {
	const assigned = label.match(/^老客户（归属 (.+)）$/);
	if (assigned)
		return t("websiteInquiry.existing", { name: assigned[1] ?? "" });
	const key = matchLabels[label];
	return key ? t(key) : label;
}

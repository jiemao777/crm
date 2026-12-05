export const MAIL_TRANSLATION_LANGUAGES = [
	{ value: "en", label: "英文", name: "English" },
	{ value: "zh", label: "中文", name: "Chinese" },
	{ value: "ru", label: "俄语", name: "Russian" },
	{ value: "pt", label: "葡萄牙语", name: "Portuguese" },
	{ value: "es", label: "西班牙语", name: "Spanish" },
	{ value: "fr", label: "法语", name: "French" },
	{ value: "ja", label: "日语", name: "Japanese" },
	{ value: "tr", label: "土耳其语", name: "Turkish" },
	{ value: "ar", label: "阿拉伯语", name: "Arabic" },
] as const;

export type MailTranslationLanguage =
	(typeof MAIL_TRANSLATION_LANGUAGES)[number]["value"];
export const MAIL_TRANSLATION_CODES = [
	"en",
	"zh",
	"ru",
	"pt",
	"es",
	"fr",
	"ja",
	"tr",
	"ar",
] as const;

export const MAIL_TRANSLATION_MODES = ["browser", "machine", "ai"] as const;
export type MailTranslationMode = (typeof MAIL_TRANSLATION_MODES)[number];

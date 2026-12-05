import type { Language } from "./i18n-core";
import { localizeUiText } from "./ui-text";

const HIDDEN_POOL_CONTACTS = "公海联系人已隐藏，不能读取邮件 Tips";

export function hiddenPoolContacts(error: { message: string } | null) {
	return error?.message === HIDDEN_POOL_CONTACTS;
}

export function hiddenPoolContactsText(language: Language) {
	return localizeUiText(
		language,
		"公海设置已隐藏联系人，无法显示邮件 Tips。",
		"Public-pool contacts are hidden by the pool settings, so mail Tips are unavailable.",
	);
}

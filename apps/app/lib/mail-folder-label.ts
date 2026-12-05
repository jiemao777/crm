import type { TranslationKey } from "./i18n-core";

export function mailFolderLabel(
	value: string,
	kind: string | undefined,
	t: (key: TranslationKey) => string,
): string {
	if (value === "all") return t("mail.allMail");
	if (value === "inbox" || value === "收件箱") return t("mail.inbox");
	if (value === "sent" || value === "已发送邮件") return t("mail.sent");
	if (value === "drafts") return t("mail.drafts");
	if (value === "crm-trash") return t("mail.recycleBin");
	if (value === "crm-archive") return t("mail.archiveFolder");
	if (value === "垃圾邮件") return t("mail.spam");
	if (value === "已删除邮件") return t("mail.trash");
	if (kind === "INBOX") return t("mail.inbox");
	if (kind === "SENT") return t("mail.sent");
	return value;
}

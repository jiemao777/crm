import { describe, expect, test } from "bun:test";
import { translate } from "@/lib/i18n-core";
import { mailFolderLabel } from "@/lib/mail-folder-label";

describe("mail folder labels", () => {
	for (const [language, recycleBin, archive] of [
		["zh", "CRM 回收站", "CRM 归档"],
		["zh-Hant", "CRM 回收站", "CRM 歸檔"],
		["en", "CRM recycle bin", "CRM archive"],
	] as const) {
		test(`${language} includes the CRM prefix exactly once`, () => {
			const t = (key: Parameters<typeof translate>[1]) =>
				translate(language, key);
			expect(mailFolderLabel("crm-trash", undefined, t)).toBe(recycleBin);
			expect(mailFolderLabel("crm-archive", undefined, t)).toBe(archive);
		});
	}

	test("preserves folder aliases and native kinds", () => {
		const t = (key: Parameters<typeof translate>[1]) => translate("en", key);
		for (const value of ["inbox", "收件箱"])
			expect(mailFolderLabel(value, undefined, t)).toBe(t("mail.inbox"));
		for (const value of ["sent", "已发送邮件"])
			expect(mailFolderLabel(value, undefined, t)).toBe(t("mail.sent"));
		expect(mailFolderLabel("INBOX.custom", "INBOX", t)).toBe(t("mail.inbox"));
		expect(mailFolderLabel("Sent Items", "SENT", t)).toBe(t("mail.sent"));
		expect(mailFolderLabel("all", undefined, t)).toBe(t("mail.allMail"));
		expect(mailFolderLabel("drafts", undefined, t)).toBe(t("mail.drafts"));
		expect(mailFolderLabel("垃圾邮件", undefined, t)).toBe(t("mail.spam"));
		expect(mailFolderLabel("已删除邮件", undefined, t)).toBe(t("mail.trash"));
	});

	test("leaves provider and business folder names literal", () => {
		const t = (key: Parameters<typeof translate>[1]) => translate("en", key);
		for (const name of ["CRM Archive", "客户 2026", "Zoho/Orders", "VIP"])
			expect(mailFolderLabel(name, undefined, t)).toBe(name);
	});
});

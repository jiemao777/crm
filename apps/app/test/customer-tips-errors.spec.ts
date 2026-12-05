import { describe, expect, test } from "bun:test";
import {
	hiddenPoolContacts,
	hiddenPoolContactsText,
} from "@/lib/customer-tips-errors";

describe("customer Tips errors", () => {
	test("recognizes the hidden public-pool contacts refusal the service throws", async () => {
		const source = await Bun.file(
			new URL(
				"../../api/src/companies/customer-mail-trail.service.ts",
				import.meta.url,
			),
		).text();
		const message = "公海联系人已隐藏，不能读取邮件 Tips";
		expect(source).toContain(JSON.stringify(message));
		expect(hiddenPoolContacts(new Error(message))).toBe(true);
	});

	test("keeps other failures on the generic message", () => {
		expect(hiddenPoolContacts(null)).toBe(false);
		expect(hiddenPoolContacts(new Error("没有读取公海客户的权限"))).toBe(false);
		expect(hiddenPoolContacts(new Error("客户不存在或不可见"))).toBe(false);
	});

	test("explains the hidden contacts state in each language", () => {
		expect(hiddenPoolContactsText("zh")).toBe(
			"公海设置已隐藏联系人，无法显示邮件 Tips。",
		);
		expect(hiddenPoolContactsText("zh-Hant")).toBe(
			"公海設定已隱藏聯絡人，無法顯示郵件 Tips。",
		);
		expect(hiddenPoolContactsText("en")).toBe(
			"Public-pool contacts are hidden by the pool settings, so mail Tips are unavailable.",
		);
	});
});

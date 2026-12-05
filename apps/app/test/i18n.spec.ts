import { describe, expect, test } from "bun:test";
import { DICT, localeFor, resolveLanguage, translate } from "@/lib/i18n-core";

function placeholders(value: string): string[] {
	return [...value.matchAll(/\{([A-Za-z0-9_]+)\}/g)]
		.map((match) => match[1] ?? "")
		.sort();
}

describe("i18n", () => {
	test("localizes the unified administration groups and member entry", () => {
		for (const [key, zh, hant, en] of [
			["nav.basicManagement", "基础管理", "基礎管理", "Basic management"],
			["nav.salesManagement", "销售管理", "銷售管理", "Sales management"],
			["nav.tradeManagement", "交易管理", "交易管理", "Trade management"],
			[
				"nav.communicationManagement",
				"沟通管理",
				"溝通管理",
				"Communication management",
			],
			[
				"nav.membersDepartments",
				"成员与部门",
				"成員與部門",
				"Members and departments",
			],
		] as const) {
			expect(translate("zh", key)).toBe(zh);
			expect(translate("zh-Hant", key)).toBe(hant);
			expect(translate("en", key)).toBe(en);
		}
	});
	test("uses the approved process rules group name, including the Chinese fallback", () => {
		expect(translate("zh", "nav.processRules")).toBe("流程规则管理");
		expect(translate("en", "nav.processRules")).toBe("Process rules");
		expect(["流程規則管理", "流程规则管理"]).toContain(
			translate("zh-Hant", "nav.processRules"),
		);
	});
	test("uses the approved primary navigation names in all three languages", () => {
		for (const [language, workbench, mail] of [
			["zh", "工作台", "邮件"],
			["zh-Hant", "工作台", "郵件"],
			["en", "Workbench", "Mail"],
		] as const) {
			expect(translate(language, "nav.overview")).toBe(workbench);
			expect(translate(language, "nav.mailbox")).toBe(mail);
		}
	});
	test("names the trade, administration and opportunity entries in all three languages", () => {
		for (const [language, deals, administration, opportunities] of [
			["zh", "交易", "企业管理", "商机"],
			["zh-Hant", "交易", "企業管理", "商機"],
			["en", "Deals", "Admin", "Opportunities"],
		] as const) {
			expect(translate(language, "nav.deals")).toBe(deals);
			expect(translate(language, "nav.administration")).toBe(administration);
			expect(translate(language, "nav.opportunities")).toBe(opportunities);
		}
	});
	test("uses opportunity labels for records and keeps the new inquiry stage", () => {
		for (const [language, title, create, stage] of [
			["zh", "商机", "新建商机", "新询盘"],
			["zh-Hant", "商機", "新建商機", "新詢盤"],
			["en", "Opportunities", "New opportunity", "New inquiry"],
		] as const) {
			expect(translate(language, "deal.title")).toBe(title);
			expect(translate(language, "deal.new")).toBe(create);
			expect(translate(language, "deal.stage.newInquiry")).toBe(stage);
		}
	});
	test("names the administration submenu tabs in all three languages", () => {
		expect(translate("zh", "nav.customFields")).toBe("自定义字段");
		expect(translate("zh-Hant", "nav.customFields")).toBe("自訂欄位");
		expect(translate("zh-Hant", "nav.sourceSettings")).toBe("來源設置");
		expect(translate("zh-Hant", "nav.duplicateSettings")).toBe("判重設置");
		expect(translate("zh-Hant", "nav.taskSettings")).toBe("任務設置");
		expect(translate("en", "nav.customFields")).toBe("Custom fields");
		expect(translate("en", "nav.taskSettings")).toBe("Task settings");
	});
	test("resolves supported languages and defaults to Simplified Chinese", () => {
		expect(resolveLanguage("zh")).toBe("zh");
		expect(resolveLanguage("zh-Hant")).toBe("zh-Hant");
		expect(resolveLanguage("en")).toBe("en");
		expect(resolveLanguage("fr")).toBe("zh");
		expect(resolveLanguage(undefined)).toBe("zh");
	});

	test("maps languages to browser locales", () => {
		expect(localeFor("zh")).toBe("zh-CN");
		expect(localeFor("zh-Hant")).toBe("zh-TW");
		expect(localeFor("en")).toBe("en-US");
	});

	test("translates and interpolates values", () => {
		expect(translate("zh", "dashboard.welcome", { name: "Eric" })).toBe(
			"欢迎回来，Eric",
		);
		expect(translate("en", "dashboard.welcome", { name: "Eric" })).toBe(
			"Welcome back, Eric",
		);
		expect(
			translate("zh-Hant", "dashboard.welcome", { name: "客户名称" }),
		).toBe("歡迎回來，客户名称");
	});

	test("keeps every locale complete and interpolation-compatible", () => {
		for (const entry of Object.values(DICT)) {
			expect(entry.zh.trim().length).toBeGreaterThan(0);
			expect(entry.en.trim().length).toBeGreaterThan(0);
			expect(placeholders(entry.zh)).toEqual(placeholders(entry.en));
		}
	});

	test("Traditional messages cover every dictionary key without changing placeholder contracts", () => {
		for (const key of Object.keys(DICT) as Array<keyof typeof DICT>) {
			const message = translate("zh-Hant", key);
			expect(message.trim().length).toBeGreaterThan(0);
			expect(placeholders(message)).toEqual(placeholders(DICT[key].zh));
		}
	});
});

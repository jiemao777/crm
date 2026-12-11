import { describe, expect, test } from "bun:test";
import {
	bankFieldErrors,
	countMoreFields,
	logisticsReadiness,
	logisticsSearchTerms,
	moreFields,
	parseLogisticsPaste,
} from "../app/(app)/[slug]/logistics/create/logistics-create-fields";

describe("物流商资料拆分", () => {
	test("识别多行微信资料和同一行的字段，保留银行账号的空格", () => {
		const text = [
			"1、公司全称：深圳市测试国际物流有限公司；简称：测试物流",
			"2、开户行：中国建设银行深圳支行  银行账号：0012  3456 7890",
			"SWIFT Code: pcbccnbjszx",
			"联系电话：0755-8291-4400，邮箱：ops@example.com",
			"网址：https://example.com:8443/about?branch=sz",
			"地址：深圳市福田区，市花路 8 号",
			"统一社会信用代码：91440300123456789X",
			"联系人：张女士",
		].join("\r\n");

		expect(parseLogisticsPaste(text, true)).toEqual({
			name: "深圳市测试国际物流有限公司",
			shortName: "测试物流",
			bankName: "中国建设银行深圳支行",
			number: "0012  3456 7890",
			swiftCode: "PCBCCNBJSZX",
			phone: "0755-8291-4400",
			email: "ops@example.com",
			website: "https://example.com:8443/about?branch=sz",
			address: "深圳市福田区，市花路 8 号",
			taxNumber: "91440300123456789X",
			contactPerson: "张女士",
		});
		expect(parseLogisticsPaste(text, false)).not.toHaveProperty("bankName");
		expect(parseLogisticsPaste(text, false)).not.toHaveProperty("number");
		expect(parseLogisticsPaste(text, false)).not.toHaveProperty("swiftCode");
	});

	test("识别独占一行的名片内容，不把无标签的数字当作账号", () => {
		expect(
			parseLogisticsPaste(
				`Ocean Freight Ltd.
sales@ocean.example
www.ocean.example
13800138000
0123 4567 8901`,
				true,
			),
		).toEqual({
			name: "Ocean Freight Ltd.",
			email: "sales@ocean.example",
			website: "www.ocean.example",
			phone: "13800138000",
		});
	});

	test("略过空值、超长值与格式有误的值，优先使用前一个非空标签", () => {
		expect(
			parseLogisticsPaste(
				`公司：；公司：第一公司；公司：第二公司
邮箱：无效邮箱
BIC: BAD#1
简称：${"长".repeat(121)}`,
				true,
			),
		).toEqual({ name: "第一公司" });
		expect(parseLogisticsPaste("早上好，这里是我们的聊天记录。", true)).toEqual(
			{},
		);
	});
});

describe("物流商建档进度", () => {
	const enabled = {
		canAttachBank: true,
		attachmentsEnabled: true,
		hasFile: true,
	};

	test("公司名称、电话、地址、优势全部填写才满足必填与基础建档就绪", () => {
		expect(logisticsReadiness({ name: "  " }, enabled)).toMatchObject({
			hasName: false,
			hasRequired: false,
			profile: false,
		});
		expect(
			logisticsReadiness({ name: "测试公司", kind: "other" }, enabled),
		).toMatchObject({ hasName: true, hasRequired: false, profile: false });
		expect(
			logisticsReadiness(
				{
					name: "测试公司",
					phone: "0755-82914400",
					address: "深圳市福田区",
					advantages: "美西海派快船",
				},
				enabled,
			),
		).toMatchObject({ hasName: true, hasRequired: true, profile: true });
	});

	test("银行资料完整且具有权限才计入就绪", () => {
		const draft = {
			name: "测试公司",
			shortName: "测试",
			kind: "other",
			phone: "0755-82914400",
			address: "深圳市福田区",
			advantages: "美西海派快船",
			number: "0010 1234",
			bankName: "测试开户行",
		};
		expect(logisticsReadiness(draft, enabled)).toEqual({
			hasName: true,
			hasRequired: true,
			profile: true,
			bank: true,
			attachment: true,
			total: 3,
		});
		expect(
			logisticsReadiness(draft, {
				...enabled,
				canAttachBank: false,
				attachmentsEnabled: false,
			}),
		).toEqual({
			hasName: true,
			hasRequired: true,
			profile: true,
			bank: false,
			attachment: false,
			total: 1,
		});
		expect(logisticsReadiness({ ...draft, bankName: " " }, enabled).bank).toBe(
			false,
		);
		expect(
			logisticsReadiness({ ...draft, swiftCode: "A#" }, enabled).bank,
		).toBe(false);
		expect(
			logisticsReadiness(draft, { ...enabled, hasFile: false }).attachment,
		).toBe(false);
		expect(bankFieldErrors({})).toEqual({});
		expect(bankFieldErrors({ bankNotes: "联行号待确认" })).toEqual({
			number: "请填写收款账号",
			bankName: "请填写银行全名",
		});
	});

	test("更多信息精确统计 11 项并忽略空白与其他分组", () => {
		expect(moreFields).toHaveLength(11);
		expect(
			countMoreFields({
				name: "测试公司",
				kind: "other",
				number: "0010",
				notes: "\t ",
				email: "ops@example.com",
				countryCode: "CN",
			}),
		).toBe(2);
		expect(
			countMoreFields(
				Object.fromEntries(moreFields.map(({ key }) => [key, "已填"])),
			),
		).toBe(11);
	});
});

test("查重同时搜索全称、简称和去掉常用行业后缀的名称", () => {
	expect(
		logisticsSearchTerms(" 深圳市泛远国际物流有限公司 ", "泛远物流"),
	).toEqual(["深圳市泛远国际物流有限公司", "泛远物流", "泛远"]);
	expect(logisticsSearchTerms("新舟国际物流有限公司", "")).toEqual([
		"新舟国际物流有限公司",
		"新舟",
	]);
	expect(logisticsSearchTerms(" 测试 ", "测试")).toEqual(["测试"]);
	expect(logisticsSearchTerms(" ", "")).toEqual([]);
	expect(logisticsSearchTerms("长".repeat(250), "")[0]).toHaveLength(200);
});

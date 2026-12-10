import { describe, expect, test } from "bun:test";
import {
	attachmentIssue,
	bankIssues,
	countMoreFields,
	moreFields,
	parseSupplierPaste,
	supplierReadiness,
} from "../app/(app)/[slug]/suppliers/new/supplier-create-fields";

describe("供应商资料识别", () => {
	test("识别开票资料，保留账号空格并转换 SWIFT 大小写", () => {
		expect(
			parseSupplierPaste(
				[
					"开票抬头：宁波精工五金制造有限公司",
					"税号：91330000123456789R",
					"开户银行：中国银行宁波鄞州支行",
					"银行账号：3310 1983 6790 5050 1122",
					"SWIFT 代码：bkchcnbj92a",
					"公司地址：浙江省宁波市鄞州区工业园东路 66 号",
					"联系电话：0574-8820-1920",
					"邮箱：sales@nb-jinggong.cn",
					"网站：https://nb-jinggong.cn",
				].join("\r\n"),
				true,
			),
		).toEqual({
			name: "宁波精工五金制造有限公司",
			bankName: "中国银行宁波鄞州支行",
			number: "3310 1983 6790 5050 1122",
			swiftCode: "BKCHCNBJ92A",
			address: "浙江省宁波市鄞州区工业园东路 66 号",
			phone: "0574-8820-1920",
			email: "sales@nb-jinggong.cn",
			website: "https://nb-jinggong.cn",
		});
	});

	test("区分同一行中的字段和无对应栏位的资料", () => {
		expect(
			parseSupplierPaste(
				"Company Name: Ningbo Parts Ltd.; 简称：精工，联系人：王女士 Tel: +86 574 8820 1920 Website: https://example.com:8443/path\nAddress: Building 3, East Road",
				true,
			),
		).toEqual({
			name: "Ningbo Parts Ltd.",
			shortName: "精工",
			phone: "+86 574 8820 1920",
			website: "https://example.com:8443/path",
			address: "Building 3, East Road",
		});
	});

	test("支持微信名片上的无标签行，允许标签和值换行", () => {
		expect(
			parseSupplierPaste(
				"王女士\n宁波精工五金制造有限公司\n+86 574 8820 1920\nsales@example.com\nwww.example.com\n地址：\n宁波市东路 66 号",
				true,
			),
		).toEqual({
			name: "宁波精工五金制造有限公司",
			phone: "+86 574 8820 1920",
			email: "sales@example.com",
			website: "www.example.com",
			address: "宁波市东路 66 号",
		});
	});

	test("按权限排除银行资料，并略过无效或超长候选", () => {
		expect(
			parseSupplierPaste(
				"公司名称：示例公司\n开户行：测试银行\n账号：123 456\nSWIFT: ABC\n邮箱：不合法\n电话：" +
					"0".repeat(101),
				false,
			),
		).toEqual({ name: "示例公司" });
		expect(
			parseSupplierPaste(
				"纳税人识别号：1234\nSWIFT: ABC_123\n3310 1983 6790 5050 1122",
				true,
			),
		).toEqual({});
	});
});

describe("供应商建档进度", () => {
	const capabilities = { canAttachBank: true, attachmentsEnabled: true };

	test("主档与主联系人必填项齐备才满足提交与基础建档就绪", () => {
		expect(
			supplierReadiness({ name: " 示例公司 " }, capabilities, false),
		).toMatchObject({
			required: false,
			basic: false,
			bank: false,
			attachment: false,
			score: 0,
		});
		expect(
			supplierReadiness(
				{
					businessCategory: "domestic",
					name: "示例公司",
					shortName: "示例",
					phone: "0574-88201920",
					salespersonId: "member",
					address: "浙江省宁波市某路 1 号",
					productScope: "五金冲压件",
					advantages: "交期快",
					contactName: "周厂长",
					contactPhone: "0574-88201921",
					contactMobile: "13957412260",
					contactWechat: "zhou_factory",
					number: "123 456",
					bankName: "测试银行",
					swiftCode: "TESTBIC",
				},
				capabilities,
				true,
			),
		).toEqual({
			required: true,
			missingCount: 0,
			basic: true,
			bank: true,
			attachment: true,
			score: 3,
		});
	});

	test("缺少银行字段、SWIFT 不合规及功能受限时不给出就绪状态", () => {
		expect(bankIssues({ bankNotes: "只接受美元" })).toEqual({
			number: "请填写收款账号",
			bankName: "请填写银行全名",
		});
		expect(
			supplierReadiness(
				{
					name: " ",
					shortName: "示例",
					salespersonId: "member",
					number: "123",
					bankName: "测试银行",
					swiftCode: "bad swift",
				},
				capabilities,
				true,
			),
		).toMatchObject({
			required: false,
			basic: false,
			bank: false,
			attachment: true,
			score: 1,
		});
		expect(
			supplierReadiness(
				{ number: "123", bankName: "测试银行" },
				{ canAttachBank: false, attachmentsEnabled: false },
				true,
			).score,
		).toBe(0);
	});

	test("更多信息仅统计十一个可选字段，保留账期 0 并忽略空格", () => {
		expect(moreFields).toHaveLength(11);
		expect(
			countMoreFields({
				name: "示例公司",
				city: "  ",
				email: "sales@example.com",
				paymentNetDays: "0",
				countryCode: "CN",
			}),
		).toBe(3);
		expect(
			countMoreFields(
				Object.fromEntries(moreFields.map(({ key }) => [key, "已填"])),
			),
		).toBe(11);
	});

	test("附件允许 20 MB 以内的支持格式，并拒绝空文件和伪装后缀", () => {
		expect(
			attachmentIssue({ name: "执照.PDF", size: 20 * 1024 * 1024 }),
		).toBeUndefined();
		expect(
			attachmentIssue({ name: "执照.PDF", size: 20 * 1024 * 1024 + 1 }),
		).toBeDefined();
		expect(attachmentIssue({ name: "执照.pdf.exe", size: 1024 })).toBeDefined();
		expect(attachmentIssue({ name: "执照.png", size: 0 })).toBeDefined();
	});
});

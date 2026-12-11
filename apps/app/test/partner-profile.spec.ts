import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SupplierDocumentRow } from "../app/(app)/[slug]/suppliers/supplier-detail";
import { expect, test } from "bun:test";
import {
	logisticsKindLabel,
	logisticsKindOptions,
	partnerDocumentLabel,
	partnerDocumentOptions,
} from "@crm/db/partner-field-options";
import {
	countries,
	currencies,
	terms,
	withHistoricalChoice,
} from "../components/partner-profile-form";
test("编辑时保留旧物流类型、国家、币种及贸易术语", () => {
	for (const old of ["专线运输", "原国家", "旧币种", "历史术语"]) {
		const choices = [{ value: "其他", label: "其他" }];
		expect(withHistoricalChoice(choices, old)).toEqual([
			...choices,
			{ value: old, label: old },
		]);
		expect(withHistoricalChoice(choices, "其他")).toEqual(choices);
	}
});

test("国家、币种、贸易术语选项沿用库内代码", () => {
	expect(countries.map((option) => option.value)).toEqual(
		expect.arrayContaining(["CN", "KR", "DE"]),
	);
	expect(countries.every((option) => /^[A-Z]{2}$/.test(option.value))).toBe(
		true,
	);
	expect(currencies.map((option) => option.value)).toEqual(
		expect.arrayContaining(["CNY", "USD", "HKD"]),
	);
	expect(terms).toContainEqual({ value: "FOB", label: "FOB" });
});

test("旧英文物流代码编辑时选中同一项，详情和审核单显示中文", () => {
	const expected = {
		freight_forwarder: "货运/货代",
		express: "快递",
		bank: "银行",
		inspection: "检验/认证",
		insurance: "保险",
		other: "其他",
	} as const;
	for (const [value, label] of Object.entries(expected)) {
		expect(withHistoricalChoice(logisticsKindOptions, value)).toBe(
			logisticsKindOptions,
		);
		expect(
			logisticsKindOptions.find((option) => option.value === value)?.label,
		).toBe(label);
		expect(logisticsKindLabel(value)).toBe(label);
	}
	expect(logisticsKindLabel(" 专线 ")).toBe(" 专线 ");
});

test("供应商及物流附件选项与详情使用相同的标签", () => {
	expect(
		partnerDocumentOptions.map(({ value }) => [
			value,
			partnerDocumentLabel(value),
		]),
	).toEqual([
		["business_license", "营业执照"],
		["bank_info", "银行信息/开户资料"],
		["other", "其他附件"],
	]);
});

test("供应商详情将已归档的 business_license 附件显示为营业执照", () => {
	const html = renderToStaticMarkup(
		createElement(SupplierDocumentRow, {
			document: {
				id: "document",
				documentType: "business_license",
				name: "证照.pdf",
				title: "",
				mimeType: "application/pdf",
				byteSize: "42",
				legacySource: null,
			},
			supplierId: "supplier",
			canDownload: false,
			index: 0,
			previewItems: [],
		}),
	);
	expect(html).toContain("营业执照");
	expect(html).not.toContain("其他附件");
});

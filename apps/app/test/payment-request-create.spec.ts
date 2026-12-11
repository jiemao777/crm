import { expect, test } from "bun:test";
import {
	linkedContractTotals,
	paymentRequestReadiness,
} from "../app/(app)/[slug]/payment-requests/payment-request-create-state";

const draft = {
	payee: "  宁波精工  ",
	currency: "CNY",
	amount: "48,500.00",
	applyDate: "2024-02-29",
	contractCount: 0,
	hasPurchase: false,
	hasAttachment: false,
};

test("必填项就绪无需关联合同或添加附件", () => {
	expect(paymentRequestReadiness(draft)).toEqual({
		required: true,
		basis: false,
		attachment: false,
	});
});

test.each([
	{ payee: "  " },
	{ currency: "" },
	{ amount: "" },
	{ amount: "," },
	{ amount: "0.0000" },
	{ amount: "-1" },
	{ amount: "1.23456" },
	{ amount: "100000000000000" },
	{ applyDate: "" },
	{ applyDate: "2025-02-29" },
	{ applyDate: "1899-12-31" },
])("必填项未就绪：%j", (invalid) => {
	expect(paymentRequestReadiness({ ...draft, ...invalid }).required).toBe(
		false,
	);
});

test("合同、采购单和附件变更会各自更新检查结果", () => {
	expect(paymentRequestReadiness({ ...draft, contractCount: 2 }).basis).toBe(
		true,
	);
	expect(paymentRequestReadiness({ ...draft, hasPurchase: true }).basis).toBe(
		true,
	);
	expect(paymentRequestReadiness({ ...draft, hasAttachment: true })).toEqual({
		required: true,
		basis: false,
		attachment: true,
	});
	expect(
		paymentRequestReadiness({
			...draft,
			contractCount: 0,
			hasPurchase: false,
			hasAttachment: false,
		}),
	).toEqual({
		required: true,
		basis: false,
		attachment: false,
	});
});

test("已关联合同按币种汇总，保留分位并处理移除", () => {
	const rows = [
		{ currency: "USD", amount: "16200.10" },
		{ currency: "CNY", amount: "21000" },
		{ currency: "USD", amount: "10200.20" },
	];
	expect(linkedContractTotals(rows)).toEqual([
		{ currency: "USD", amount: "26400.30" },
		{ currency: "CNY", amount: "21000.00" },
	]);
	expect(linkedContractTotals(rows.slice(1))).toEqual([
		{ currency: "CNY", amount: "21000.00" },
		{ currency: "USD", amount: "10200.20" },
	]);
	expect(linkedContractTotals([])).toEqual([]);
});

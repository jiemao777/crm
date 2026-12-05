import { describe, expect, test } from "bun:test";
import { validGrant } from "@crm/db/access-policy";
import { purchaseOrderSaveInput } from "./purchase-orders.contracts";
import { purchaseActions, purchaseAmounts } from "./purchase-orders.logic";

const draft = {
	supplierId: "supplier",
	orderDate: "2026-11-21",
	currency: "USD",
	exchangeRate: "700",
	shippingCost: "1.3",
	taxRate: "10",
	items: [
		{
			productName: "阻燃剂",
			quantity: "2",
			unitPrice: "10.125",
			currency: "USD",
		},
		{
			productName: "工业助剂",
			quantity: "3",
			unitPrice: "1.005",
			currency: "EUR",
			exchangeRate: "765",
		},
	],
};

describe("采购订单金额", () => {
	test("保存每行原币和锁定汇率，按结算币种和人民币分别汇总", () => {
		const { header, items } = purchaseAmounts(
			purchaseOrderSaveInput.parse(draft),
		);
		expect(
			items.map((row) => [
				row.currency,
				row.amount.toString(),
				row.baseAmount.toString(),
			]),
		).toEqual([
			["USD", "20.25", "141.75"],
			["EUR", "3.015", "23.06"],
		]);
		expect(header.subtotal.toFixed(4)).toBe("23.5450");
		expect(header.taxAmount.toFixed(4)).toBe("2.3545");
		expect(header.totalAmount.toFixed(4)).toBe("27.1995");
		expect(header.baseTotalAmount.toFixed(2)).toBe("190.39");
	});

	test("拒绝缺失外币汇率、冲突汇率和客户端覆盖金额", () => {
		expect(() =>
			purchaseAmounts(
				purchaseOrderSaveInput.parse({
					...draft,
					items: [{ ...draft.items[1], exchangeRate: null }],
				}),
			),
		).toThrow("缺少 EUR");
		expect(() =>
			purchaseAmounts(
				purchaseOrderSaveInput.parse({
					...draft,
					items: [{ ...draft.items[0], exchangeRate: "701" }],
				}),
			),
		).toThrow("明细须使用采购单汇率");
		expect(
			purchaseOrderSaveInput.safeParse({
				...draft,
				status: "APPROVED",
				totalAmount: "0",
			}).success,
		).toBeFalse();
		expect(
			purchaseOrderSaveInput.safeParse({ ...draft, id: "edit-without-version" })
				.success,
		).toBeFalse();
		expect(
			purchaseOrderSaveInput.safeParse({ ...draft, orderDate: "2026-02-29" })
				.success,
		).toBeFalse();
	});

	test("按精度保存高位十进制计算，并拒绝超界乘积", () => {
		const { items } = purchaseAmounts(
			purchaseOrderSaveInput.parse({
				...draft,
				currency: "CNY",
				exchangeRate: "100",
				taxRate: "0",
				shippingCost: "0",
				items: [
					{
						productName: "边界",
						quantity: "123456789012.5555",
						unitPrice: "1.000001",
						currency: "CNY",
					},
				],
			}),
		);
		expect(items[0]?.amount.toFixed(4)).toBe("123456912469.3445");
		expect(() =>
			purchaseAmounts(
				purchaseOrderSaveInput.parse({
					...draft,
					items: [
						{
							productName: "超界",
							quantity: "100000000",
							unitPrice: "100000000",
							currency: "USD",
						},
					],
				}),
			),
		).toThrow("采购金额超出");
	});
});

describe("采购订单审批与归档", () => {
	const rights = { edit: true, approve: true, exportPdf: true };
	const order = {
		status: "PENDING_APPROVAL" as const,
		legacySource: null,
		ownerId: "owner",
		submittedById: "submitter",
		approverId: "primary",
		backupApproverId: "backup",
	};

	test("全部草稿先提交审批，金额为零也没有跳过入口", () => {
		expect(
			purchaseActions({ ...order, status: "DRAFT" }, "owner", rights),
		).toEqual(["edit", "submit", "cancel"]);
		expect(purchaseActions(order, "submitter", rights)).not.toContain(
			"approve",
		);
		expect(purchaseActions(order, "owner", rights)).not.toContain("place");
	});

	test("只有指定且获独立授予采购审批权限的其他成员可以审批", () => {
		expect(purchaseActions(order, "primary", rights)).toContain("approve");
		expect(purchaseActions(order, "backup", rights)).toContain("approve");
		expect(purchaseActions(order, "third", rights)).not.toContain("approve");
		expect(
			purchaseActions(order, "primary", { ...rights, approve: false }),
		).not.toContain("approve");
		expect(
			purchaseActions({ ...order, approverId: "owner" }, "owner", rights),
		).not.toContain("approve");
		expect(
			purchaseActions(
				{ ...order, approverId: "submitter" },
				"submitter",
				rights,
			),
		).not.toContain("approve");
		expect(
			validGrant({
				resource: "purchase_order",
				action: "approve",
				scope: "own",
			}),
		).toBeFalse();
	});

	test("批准后锁定明细，孚盟历史只允许有权限的读取和导出", () => {
		expect(
			purchaseActions({ ...order, status: "APPROVED" }, "owner", rights),
		).toEqual(["place", "cancel", "export"]);
		expect(
			purchaseActions(
				{ ...order, status: "HISTORICAL", legacySource: "FUMENG" },
				"owner",
				rights,
			),
		).toEqual(["export"]);
	});
});

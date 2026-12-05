import { describe, expect, test } from "bun:test";
import { Prisma } from "@crm/db";
import { validGrant } from "@crm/db/access-policy";
import {
	baseRate,
	paymentRequestActions,
	purchaseSettlement,
	remainingAfterPayments,
	separationConflict,
} from "../src/payment-requests/payment-requests.logic";
import {
	checkAllocations,
	orderBalance,
	summarizeReceivables,
} from "../src/receipts/receipts.logic";

const D = (value: string | number) => new Prisma.Decimal(value);
const order = (patch: Record<string, unknown> = {}) => ({
	id: "o1",
	orderNumber: "SO-1",
	orderName: null,
	orderDate: null,
	currency: "USD",
	totalAmount: D(100),
	exchangeRate: D(700),
	additionCostAmount: null,
	importedReceivedCny: null,
	importedOutstandingCny: null,
	companyId: "c1",
	payments: [] as Array<{ amount: Prisma.Decimal }>,
	...patch,
});
const request = (patch: Record<string, unknown> = {}) => ({
	status: "APPROVED" as const,
	legacySource: null,
	ownerId: "applicant",
	submittedById: "applicant",
	approverId: "cindy",
	backupApproverId: null,
	approvedById: "cindy",
	paidCount: 0,
	...patch,
});

test("workbench uses the report balance for settled, partial and unconverted orders", () => {
	const orders = [
		order({ payments: [{ amount: D(60) }] }),
		order({ payments: [{ amount: D(100) }] }),
		order({ importedOutstandingCny: D(50), payments: [{ amount: D(10) }] }),
		order({ importedOutstandingCny: D(350), payments: [{ amount: D(10) }] }),
		order({ exchangeRate: null }),
		order({ exchangeRate: null, payments: [{ amount: D(100) }] }),
	];
	expect(summarizeReceivables(orders)).toEqual({
		orderCount: 3,
		outstandingCents: 56000,
		unconvertedCount: 1,
	});
});

describe("请款单动作与职责分离", () => {
	test("付款人不能是申请人、提交人或审批人", () => {
		expect(separationConflict(request(), "applicant")).toBe(true);
		expect(separationConflict(request(), "cindy")).toBe(true);
		expect(separationConflict(request(), "clerk")).toBe(false);
		expect(
			paymentRequestActions(request(), "cindy", {
				edit: false,
				approve: true,
				pay: true,
			}),
		).not.toContain("pay");
		expect(
			paymentRequestActions(request(), "clerk", {
				edit: false,
				approve: false,
				pay: true,
			}),
		).toContain("pay");
	});

	test("待审批单只有指定审批人可审，申请人不能自审", () => {
		const pending = request({ status: "PENDING_APPROVAL", approvedById: null });
		expect(
			paymentRequestActions(pending, "cindy", {
				edit: false,
				approve: true,
				pay: false,
			}),
		).toEqual(["approve", "reject"]);
		expect(
			paymentRequestActions(pending, "applicant", {
				edit: true,
				approve: true,
				pay: false,
			}),
		).toEqual(["cancel"]);
		expect(
			paymentRequestActions(pending, "other", {
				edit: false,
				approve: true,
				pay: false,
			}),
		).toEqual([]);
	});

	test("已有付款的批准单不能退回或取消，历史单无任何动作", () => {
		expect(
			paymentRequestActions(request({ paidCount: 1 }), "applicant", {
				edit: true,
				approve: false,
				pay: false,
			}),
		).toEqual([]);
		expect(
			paymentRequestActions(request({ legacySource: "FUMENG" }), "clerk", {
				edit: true,
				approve: true,
				pay: true,
			}),
		).toEqual([]);
	});

	test("剩余可付金额与汇率", () => {
		expect(
			remainingAfterPayments(D("1000.5"), [D(400), D("100.25")]).toString(),
		).toBe("500.25");
		expect(baseRate("CNY", null).toString()).toBe("100");
		expect(() => baseRate("USD", null)).toThrow();
		expect(() => baseRate("CNY", "700")).toThrow();
	});
});

test("外币付款按锁定的采购抵扣比例核销，实付本币保留实际汇兑差额", () => {
	const purchase = { currency: "USD", exchangeRate: D(700) };
	const request = {
		currency: "EUR",
		amount: D(90),
		purchaseAmount: D(100),
		payments: [{ amount: D(45), baseAmount: D(360) }],
	};
	const half = purchaseSettlement(purchase, request);
	expect(half.paid?.toString()).toBe("50");
	expect(half.paidBase.toString()).toBe("360");
	const old = purchaseSettlement(purchase, {
		...request,
		purchaseAmount: null,
	});
	expect(old.requested).toBeNull();
	expect(old.paid?.toString()).toBe("51.4286");
	const settled = purchaseSettlement(purchase, {
		...request,
		purchaseAmount: null,
		payments: [{ amount: D(90), baseAmount: D(700) }],
	});
	expect(settled.requested?.toString()).toBe("100");
	expect(settled.paid?.toString()).toBe("100");
});

describe("收款核销", () => {
	test("一笔人民币到账核销两张美元订单", () => {
		const orders = new Map([
			["o1", order()],
			["o2", order({ id: "o2", orderNumber: "SO-2" })],
		]);
		const total = checkAllocations(
			{ currency: "CNY", amount: D(1050), allocated: D(0) },
			[
				{ salesOrderId: "o1", orderAmount: "100", receiptAmount: "700" },
				{ salesOrderId: "o2", orderAmount: "50", receiptAmount: "350" },
			],
			orders,
		);
		expect(total.toString()).toBe("1050");
	});

	test("核销超过到账或待收时拒绝", () => {
		const orders = new Map([["o1", order()]]);
		expect(() =>
			checkAllocations(
				{ currency: "CNY", amount: D(500), allocated: D(0) },
				[{ salesOrderId: "o1", orderAmount: "100", receiptAmount: "700" }],
				orders,
			),
		).toThrow();
		expect(() =>
			checkAllocations(
				{ currency: "CNY", amount: D(900), allocated: D(0) },
				[{ salesOrderId: "o1", orderAmount: "101", receiptAmount: "707" }],
				orders,
			),
		).toThrow();
		expect(() =>
			checkAllocations(
				{ currency: "USD", amount: D(100), allocated: D(0) },
				[{ salesOrderId: "o1", orderAmount: "100", receiptAmount: "90" }],
				orders,
			),
		).toThrow();
	});

	test("分两次到账后待收递减", () => {
		const first = orderBalance(order({ payments: [{ amount: D(40) }] }));
		expect(first.outstanding.toString()).toBe("60");
		const second = orderBalance(
			order({ payments: [{ amount: D(40) }, { amount: D(60) }] }),
		);
		expect(second.outstanding.toString()).toBe("0");
	});

	test("OKKI 快照订单只累加新到账", () => {
		const snapshot = order({
			importedReceivedCny: D(420),
			importedOutstandingCny: D(280),
			payments: [{ amount: D(40) }],
		});
		const balance = orderBalance(snapshot);
		expect(balance.outstandingCny?.toString()).toBe("0");
		expect(balance.outstanding.toString()).toBe("0");
	});
});

test("新增财务权限的范围约束", () => {
	expect(
		validGrant({ resource: "payment_request", action: "read", scope: "own" }),
	).toBe(true);
	expect(
		validGrant({
			resource: "payment_request",
			action: "approve",
			scope: "own",
		}),
	).toBe(false);
	expect(
		validGrant({
			resource: "supplier_payment",
			action: "create",
			scope: "own",
		}),
	).toBe(false);
	expect(
		validGrant({ resource: "receipt", action: "void", scope: "all" }),
	).toBe(true);
	expect(
		validGrant({ resource: "finance_report", action: "read", scope: "all" }),
	).toBe(true);
});

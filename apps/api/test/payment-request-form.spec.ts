import { describe, expect, test } from "bun:test";
import {
	paymentRequestListInput,
	paymentRequestOptionsInput,
	paymentRequestSaveInput,
} from "../src/payment-requests/payment-requests.contracts";
import { PaymentRequestsService } from "../src/payment-requests/payment-requests.service";

const base = {
	kind: "OTHER" as const,
	payee: "个人",
	contractReference: "SC2607002  SC2607005",
	currency: "usd",
	amount: "120.50",
	applyDate: "2026-11-23",
};

describe("请款单表单字段", () => {
	test("合同说明可省略，也可填写非合同事项", () => {
		expect(paymentRequestSaveInput.safeParse(base).success).toBe(true);
		expect(
			paymentRequestSaveInput.safeParse({
				...base,
				contractReference: null,
				salesOrderIds: ["order-a", "order-b"],
			}).success,
		).toBe(true);
		expect(
			paymentRequestSaveInput.safeParse({
				...base,
				contractReference: undefined,
			}).success,
		).toBe(true);
		expect(
			paymentRequestSaveInput.safeParse({
				...base,
				contractReference: "徐总寄快递",
			}).success,
		).toBe(true);
		const missing = paymentRequestSaveInput.safeParse({
			...base,
			contractReference: "  ",
		});
		expect(missing.success).toBe(false);
		expect(missing.error?.issues[0]?.message).toBe("请填写关联合同号");
	});

	test("采购人、申请人与审核人可选", () => {
		const parsed = paymentRequestSaveInput.parse({
			...base,
			purchaserName: "李岩",
			ownerId: "user-a",
			approverId: "user-b",
		});
		expect(parsed.purchaserName).toBe("李岩");
		expect(parsed.ownerId).toBe("user-a");
		expect(parsed.approverId).toBe("user-b");
		expect(parsed.currency).toBe("USD");
	});

	test("收款单位与要求付款日期的提示", () => {
		const noPayee = paymentRequestSaveInput.safeParse({ ...base, payee: null });
		expect(noPayee.error?.issues[0]?.message).toBe("请填写收款单位");
		const early = paymentRequestSaveInput.safeParse({
			...base,
			dueDate: "2026-11-01",
		});
		expect(early.error?.issues[0]?.message).toBe(
			"要求付款日期不能早于申请日期",
		);
	});

	test("合同号核对最多 20 个", () => {
		expect(
			paymentRequestOptionsInput.safeParse({
				contractNumbers: Array.from({ length: 21 }, (_, i) => `SC26${i}`),
			}).success,
		).toBe(false);
		expect(
			paymentRequestOptionsInput.safeParse({ contractNumbers: ["SC2607002"] })
				.success,
		).toBe(true);
	});

	test("本人权限筛选孚盟历史时按负责人过滤而非排除历史", async () => {
		const queries: unknown[] = [];
		const db = {
			paymentRequest: {
				findMany: async (args: { where: unknown }) => {
					queries.push(args.where);
					return [];
				},
				count: async () => 0,
			},
			user: {
				findMany: async () => [],
			},
		};
		const access = {
			effective: async (userId: string) => ({
				userId,
				grants: [{ resource: "payment_request", action: "read", scope: "own" }],
			}),
		};
		const service = new PaymentRequestsService(db as never, access as never);
		await service.list(
			"user-a",
			paymentRequestListInput.parse({ source: "fumeng" }),
		);
		expect(queries[0]).toEqual({
			AND: [
				{ ownerId: "user-a" },
				{ legacySource: "FUMENG" },
				{ status: undefined, kind: undefined },
				{},
			],
		});
		await service.list(
			"user-a",
			paymentRequestListInput.parse({ source: "current" }),
		);
		expect(queries[1]).toEqual({
			AND: [
				{ ownerId: "user-a" },
				{ legacySource: null },
				{ status: undefined, kind: undefined },
				{},
			],
		});
	});
});

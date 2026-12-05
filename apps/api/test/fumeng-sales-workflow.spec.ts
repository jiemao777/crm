import { describe, expect, test } from "bun:test";
import {
	orderCreateInput,
	quotationCreateInput,
	reviewSalesOrderInput,
	sampleCreateInput,
} from "../src/deals/deals.contracts";
import {
	approvedSalesOrderWhere,
	requireSalesOrderOperational,
} from "../src/deals/sales-order-scope";
import { affirmSeparation } from "../src/deals/sales-order-workflow.service";

describe("M3 sales order approval and line contracts", () => {
	test("requires approval for drafts and reserves compatibility for already active orders", () => {
		for (const approvalState of [null, "DRAFT", "SUBMITTED", "REJECTED"])
			expect(() =>
				requireSalesOrderOperational({ status: "DRAFT", approvalState }),
			).toThrow();
		expect(() =>
			requireSalesOrderOperational({
				status: "DRAFT",
				approvalState: "APPROVED",
			}),
		).not.toThrow();
		expect(() =>
			requireSalesOrderOperational({
				status: "CONFIRMED",
				approvalState: null,
			}),
		).not.toThrow();
		expect(() =>
			requireSalesOrderOperational({
				status: "CANCELLED",
				approvalState: "APPROVED",
			}),
		).toThrow();
		expect(approvedSalesOrderWhere()).toEqual({
			legacySource: null,
			status: { not: "CANCELLED" },
			OR: [
				{ approvalState: "APPROVED" },
				{ approvalState: null, status: { not: "DRAFT" } },
			],
		});
	});

	test("excludes self and duplicate reviewer assignments and requires rejection reasons", () => {
		expect(() => affirmSeparation("seller", "seller")).toThrow();
		expect(() => affirmSeparation("seller", "primary", "seller")).toThrow();
		expect(() => affirmSeparation("seller", "primary", "primary")).toThrow();
		expect(() => affirmSeparation("seller", "primary", "backup")).not.toThrow();
		expect(
			reviewSalesOrderInput.safeParse({
				id: "s1",
				round: 2,
				decision: "REJECTED",
			}).success,
		).toBe(false);
		expect(
			reviewSalesOrderInput.safeParse({
				id: "s1",
				round: 2,
				decision: "REJECTED",
				comment: "补齐交期",
			}).success,
		).toBe(true);
	});

	test("retains decimal trade fields and validates product-linked lines", () => {
		const order = orderCreateInput.parse({
			companyId: "crm-company",
			packingRequirements: "船运纸箱",
			expectedDeliveryDate: "2026-12-20",
			items: [
				{
					productId: "p1",
					description: "Glass",
					quantity: 1.1254,
					unitPrice: 2,
					unitPriceDecimal: "2.345678",
				},
			],
		});
		expect(order.items[0]?.unitPriceDecimal).toBe("2.345678");
		expect(
			quotationCreateInput.safeParse({
				dealId: "deal1",
				items: [
					{
						productName: "Glass",
						quantity: 1,
						unitPriceCents: 300,
						costAmount: "2.25",
					},
				],
			}).success,
		).toBe(false);
		expect(
			sampleCreateInput.parse({
				dealId: "d1",
				product: "Glass",
				freightPayer: "CUSTOMER",
			}).freightPayer,
		).toBe("CUSTOMER");
	});
});

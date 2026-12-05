import { expect, test } from "bun:test";
import {
	orderCreateInput,
	orderUpdateArgs,
} from "../src/deals/deals.contracts";

const base = {
	dealId: "deal-1",
	items: [{ description: "样品", quantity: 1, unitPrice: 10 }],
};

test("order create accepts every new field", () => {
	const parsed = orderCreateInput.parse({
		...base,
		orderName: "  2026 春季补货  ",
		orderDate: "2026-11-20",
		performanceOwnerId: "user-1",
		customerAddress: "Av. Reforma 123",
		priceTermsNote: "FOB 上海",
		paymentMethodNote: "T/T",
		paymentPlanId: "plan-1",
		expectedPaymentPlanVersion: 2,
	});
	expect(parsed.orderName).toBe("2026 春季补货");
	expect(parsed.orderDate).toBe("2026-11-20");
	expect(parsed.performanceOwnerId).toBe("user-1");
	expect(parsed.customerAddress).toBe("Av. Reforma 123");
	expect(parsed.expectedPaymentPlanVersion).toBe(2);
});

test("order create rejects a blank order name and oversized notes", () => {
	expect(
		orderCreateInput.safeParse({ ...base, orderName: "   " }).success,
	).toBe(false);
	expect(
		orderCreateInput.safeParse({ ...base, priceTermsNote: "x".repeat(2001) })
			.success,
	).toBe(false);
	expect(
		orderCreateInput.safeParse({ ...base, customerAddress: "x".repeat(10001) })
			.success,
	).toBe(false);
});

test("order update can clear the owner and the payment plan", () => {
	const parsed = orderUpdateArgs.parse({
		id: "order-1",
		data: { performanceOwnerId: null, paymentPlanId: null },
	});
	expect(parsed.data.performanceOwnerId).toBeNull();
	expect(parsed.data.paymentPlanId).toBeNull();
});

test("order update clears a blank or null name", () => {
	expect(
		orderUpdateArgs.parse({ id: "order-1", data: { orderName: "" } }).data
			.orderName,
	).toBeNull();
	expect(
		orderUpdateArgs.parse({ id: "order-1", data: { orderName: "   " } }).data
			.orderName,
	).toBeNull();
	expect(
		orderUpdateArgs.parse({ id: "order-1", data: { orderName: null } }).data
			.orderName,
	).toBeNull();
	expect(
		orderUpdateArgs.parse({ id: "order-1", data: { orderName: "  SO-9  " } })
			.data.orderName,
	).toBe("SO-9");
});

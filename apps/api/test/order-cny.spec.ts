import { expect, test } from "bun:test";
import { Prisma } from "@crm/db";
import {
	type OrderCnySource,
	orderCny,
	summarizeOrderCny,
} from "../src/deals/order-cny";

const d = (value: string | number) => new Prisma.Decimal(value);

const source = (overrides: Partial<OrderCnySource>): OrderCnySource => ({
	currency: "USD",
	totalAmount: d(0),
	exchangeRate: null,
	additionCostAmount: null,
	importedReceivedCny: null,
	importedOutstandingCny: null,
	receivedPayments: [],
	...overrides,
});

test("rounds the converted amount half up like the source system", () => {
	const value = orderCny(
		source({ totalAmount: d("2625"), exchangeRate: d("718.18") }),
	);
	expect(value?.amount.toString()).toBe("18852.23");
});

test("treats CNY without a rate as one to one and other currencies as unconverted", () => {
	expect(
		orderCny(
			source({ currency: "CNY", totalAmount: d(50) }),
		)?.amount.toString(),
	).toBe("50");
	expect(orderCny(source({ totalAmount: d(50) }))).toBeNull();
});

test("imported outstanding is reduced by later local payments", () => {
	const value = orderCny(
		source({
			totalAmount: d(1000),
			exchangeRate: d(700),
			importedReceivedCny: d(1000),
			importedOutstandingCny: d(4000),
			receivedPayments: [d(100)],
		}),
	);
	expect(value?.received.toString()).toBe("1700");
	expect(value?.outstanding.toString()).toBe("3300");
});

test("an overpaid imported snapshot stays negative like the source totals", () => {
	const summary = summarizeOrderCny([
		source({
			currency: "CNY",
			totalAmount: d(100),
			importedOutstandingCny: d(-30),
		}),
		source({
			currency: "CNY",
			totalAmount: d(100),
			importedOutstandingCny: d(50),
		}),
	]);
	expect(summary.outstandingCents).toBe(2000);
});

test("orders without an import snapshot owe the remainder", () => {
	const value = orderCny(
		source({
			currency: "CNY",
			totalAmount: d(500),
			additionCostAmount: d(20),
			receivedPayments: [d(600)],
		}),
	);
	expect(value?.outstanding.toString()).toBe("0");
	expect(value?.product.toString()).toBe("480");
	expect(value?.addition.toString()).toBe("20");
});

test("summary totals convertible orders and counts the rest", () => {
	const summary = summarizeOrderCny([
		source({ totalAmount: d(10), exchangeRate: d(664.75) }),
		source({ currency: "CNY", totalAmount: d(1) }),
		source({ currency: "EUR", totalAmount: d(5) }),
	]);
	expect(summary).toEqual({
		totalCents: 6748,
		receivedCents: 0,
		outstandingCents: 6748,
		productTotalCents: 6748,
		additionCostCents: 0,
		unconvertedCount: 1,
	});
});

import { expect, test } from "bun:test";
import { Prisma } from "@crm/db";
import { adjustedQuotePrice, quoteTotals } from "@crm/db/quotation-pricing";
import { quotationChanges } from "../src/quotations/quotation-diff";
import { quotationRate } from "../src/quotations/quotation-rate";

const quote = {
	currency: "USD",
	createdAt: new Date("2026-10-30T16:00:00Z"),
	quotationDate: null,
	exchangeRate: null,
};
const rates = ["101", "100", "99"].map((rate, i) => ({
	currency: "USD",
	effectiveDate: new Date(["2026-11-10", "2026-10-30", "2026-09-02"][i]!),
	rate: new Prisma.Decimal(rate),
}));
test("上海午夜区分第 30 和第 31 天，报价日优先于创建时间", () => {
	expect(
		quotationRate(quote, rates, new Date("2026-11-30T15:59:59Z")),
	).toMatchObject({
		daysElapsed: 30,
		status: "RATE_CHANGED",
		quotedRate: "100.0000",
		currentRate: "101.0000",
		quotedRateSource: "table",
	});
	expect(
		quotationRate(quote, rates, new Date("2026-11-30T16:00:00Z")),
	).toMatchObject({ daysElapsed: 31, status: "EXPIRED" });
	expect(
		quotationRate(
			{ ...quote, quotationDate: new Date("2026-11-30") },
			rates,
			new Date("2026-12-01"),
		),
	).toMatchObject({ daysElapsed: 1, status: "OK" });
});
test("汇率偏差双向含 1%，不提前舍入，CNY 固定，每日报价排除未来汇率", () => {
	const now = new Date("2026-11-01");
	for (const [current, status] of [
		["99", "RATE_CHANGED"],
		["99.0001", "OK"],
		["100.9999", "OK"],
		["101", "RATE_CHANGED"],
	] as const) {
		expect(
			quotationRate(
				{ ...quote, exchangeRate: new Prisma.Decimal(100) },
				[
					{
						currency: "USD",
						rate: new Prisma.Decimal(current),
						effectiveDate: now,
					},
				],
				now,
			).status,
		).toBe(status);
	}
	expect(quotationRate(quote, [], now)).toMatchObject({
		status: "OK",
		quotedRate: null,
		currentRate: null,
	});
	expect(
		quotationRate({ ...quote, currency: "CNY" }, [], now).currentRate,
	).toBe("100.0000");
	expect(quotationRate(quote, rates, now).currentRate).toBe("100.0000");
});
test("换算、差额和涨跌幅使用十进制，原金额为零时省略百分比", () => {
	expect(adjustedQuotePrice("2.25", "rate", "810", "720")).toBe("2");
	expect(adjustedQuotePrice("2", "fee", "-0.005")).toBe("1.995");
	expect(adjustedQuotePrice("1.25", "percent", "10")).toBe("1.375");
	expect(quoteTotals(["90.25", "0.75"], "100")).toEqual({
		total: "91.0000",
		delta: "-9.0000",
		percent: "-9.00",
	});
	expect(
		quotationChanges(
			{ unitPrice: "2.00", quantity: "0" },
			{ unitPrice: "2", quantity: "4" },
		),
	).toEqual([{ field: "quantity", before: "0", after: "4", percent: null }]);
});

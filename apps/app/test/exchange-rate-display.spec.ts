import { expect, test } from "bun:test";
import { exchangeRateGroups } from "../lib/exchange-rate-display";

test("按 1 外币兑人民币显示，同一生效日的美元和欧元合并", () => {
	expect(
		exchangeRateGroups([
			{ currency: "USD", rate: 666.08, effectiveDate: "2026-12-10" },
			{ currency: "EUR", rate: 723.3, effectiveDate: "2026-12-10" },
		]),
	).toEqual([
		{
			effectiveDate: "12-10",
			rates: [
				{ currency: "USD", symbol: "$", value: "6.6608" },
				{ currency: "EUR", symbol: "€", value: "7.2330" },
			],
		},
	]);
});

test("生效日不同时各自标明日期，缺失的币种不显示", () => {
	expect(
		exchangeRateGroups([
			{ currency: "USD", rate: 666.08, effectiveDate: "2026-12-11" },
			{ currency: "EUR", rate: 723.3, effectiveDate: "2026-12-10" },
		]).map(({ effectiveDate }) => effectiveDate),
	).toEqual(["12-11", "12-10"]);
	expect(
		exchangeRateGroups([
			{ currency: "USD", rate: null, effectiveDate: null },
			{ currency: "EUR" },
		]),
	).toEqual([]);
});

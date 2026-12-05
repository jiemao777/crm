import { z } from "zod";

const currency = z
	.string()
	.trim()
	.toUpperCase()
	.regex(/^[A-Z]{3}$/, "请输入三个字母的币种代码");

export const exchangeRatePageInput = z.object({
	page: z.number().int().min(1).max(100_000).default(1),
});

export const saveExchangeRateInput = z.object({
	currency: currency.refine((value) => value !== "CNY", "人民币汇率固定为 100"),
	effectiveDate: z.iso.date(),
	rate: z
		.string()
		.trim()
		.regex(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,4})?$/, "请输入最多四位小数的汇率")
		.refine(
			(value) => Number(value) > 0 && Number(value) <= 999_999_999,
			"汇率需大于 0 且不超过 999999999",
		),
	version: z.number().int().nonnegative(),
});

export const setExchangeRateRuleInput = z.object({
	enabled: z.boolean(),
	version: z.number().int().nonnegative(),
});

export const setExchangeRateAutomationInput = z.object({
	autoSyncEnabled: z.boolean(),
	appreciationThresholdPercent: z
		.string()
		.trim()
		.regex(/^(?:0|[1-9]\d?)(?:\.\d{1,2})?$/, "预警比例最多保留两位小数")
		.refine(
			(value) => Number(value) >= 0.01,
			"预警比例须在 0.01% 至 99.99% 之间",
		),
	version: z.number().int().nonnegative(),
});

export const orderExchangeRateInput = z.object({
	currency,
	orderDate: z.iso.date().optional(),
});

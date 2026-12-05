import { expect, test } from "bun:test";
import {
	productDecimalUnits,
	productPricing,
} from "../src/products/product-pricing.contracts";

test("incomplete editor values report validation without throwing", () => {
	for (const input of [
		{ mode: "fixed", currency: "USD", amount: "", minimumOrderQuantity: "" },
		{ mode: "range", currency: "USD", minimum: "", maximum: "" },
		{
			mode: "tiered",
			currency: "USD",
			tiers: [
				{ minimumQuantity: "", amount: "" },
				{ minimumQuantity: "2", amount: "1" },
			],
		},
	])
		expect(productPricing.safeParse(input).success).toBe(false);
});

test("product prices retain exact decimal precision and optional MOQ", () => {
	expect(
		productPricing.parse({
			mode: "fixed",
			currency: "USD",
			amount: "999999999999.123456",
		}),
	).toEqual({
		mode: "fixed",
		currency: "USD",
		amount: "999999999999.123456",
		minimumOrderQuantity: null,
	});
	expect(productDecimalUnits("999999999999.123456")).toBe(999999999999123456n);
	expect(
		productPricing.safeParse({
			mode: "fixed",
			currency: "CNY",
			amount: "0",
			minimumOrderQuantity: "0.000001",
		}).success,
	).toBe(true);
});

test("range ordering compares decimal values rather than strings or floats", () => {
	expect(
		productPricing.safeParse({
			mode: "range",
			currency: "USD",
			minimum: "9",
			maximum: "10",
		}).success,
	).toBe(true);
	expect(
		productPricing.safeParse({
			mode: "range",
			currency: "USD",
			minimum: "999999999999.123457",
			maximum: "999999999999.123456",
		}).success,
	).toBe(false);
	expect(
		productPricing.safeParse({
			mode: "range",
			currency: "USD",
			minimum: "1.0",
			maximum: "1",
		}).success,
	).toBe(true);
});

test("tier quantities are positive unique and ordered without requiring decreasing prices", () => {
	const input = {
		mode: "tiered",
		currency: "USD",
		tiers: [
			{ minimumQuantity: "1", amount: "3" },
			{ minimumQuantity: "10", amount: "4" },
		],
	};
	expect(productPricing.safeParse(input).success).toBe(true);
	for (const minimumQuantity of ["0", "1.0", "0.5"])
		expect(
			productPricing.safeParse({
				...input,
				tiers: [input.tiers[0], { minimumQuantity, amount: "2" }],
			}).success,
		).toBe(false);
	expect(productPricing.safeParse({ ...input, tiers: [] }).success).toBe(false);
});

test("prices reject non-decimal data overprecision and incompatible mode fields", () => {
	for (const amount of [
		"NaN",
		"Infinity",
		"1e3",
		"-1",
		"01",
		"1000000000000",
		"1.1234567",
		1,
	])
		expect(
			productPricing.safeParse({ mode: "fixed", currency: "USD", amount })
				.success,
		).toBe(false);
	expect(
		productPricing.safeParse({ mode: "fixed", currency: "usd", amount: "1" })
			.success,
	).toBe(false);
	expect(
		productPricing.safeParse({
			mode: "fixed",
			currency: "USD",
			amount: "1",
			minimumOrderQuantity: "0",
		}).success,
	).toBe(false);
	expect(
		productPricing.safeParse({
			mode: "fixed",
			currency: "USD",
			amount: "1",
			tiers: [],
		}).success,
	).toBe(false);
});

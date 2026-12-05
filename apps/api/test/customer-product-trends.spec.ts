import { describe, expect, it } from "bun:test";
import { customerProductTrendsInput } from "../src/companies/customer-sales-analytics.contracts";

const input = {
	companyId: "fixture",
	from: "2026-01-01T00:00:00Z",
	until: "2026-03-01T00:00:00Z",
	timezone: "Asia/Shanghai",
	period: "MONTH",
	weekStartsOn: 1,
	statuses: ["CONFIRMED"],
	products: [{ sku: null, description: "Product", currency: "USD" }],
};

describe("product trend selection", () => {
	it("preserves snapshot text and distinguishes currencies and absent SKU", () => {
		const products = [
			{ sku: null, description: " Product ", currency: "USD" },
			{ sku: "", description: " Product ", currency: "USD" },
			{ sku: null, description: " Product ", currency: "EUR" },
		];
		expect(
			customerProductTrendsInput.parse({ ...input, products }).products,
		).toEqual(products);
	});

	it("rejects empty, repeated and excessive selections", () => {
		for (const products of [
			[],
			[...input.products, ...input.products],
			Array.from({ length: 21 }, (_, index) => ({
				...input.products[0],
				sku: `${index}`,
			})),
		]) {
			expect(
				customerProductTrendsInput.safeParse({ ...input, products }).success,
			).toBe(false);
		}
	});

	it("rejects reversed dates and unrecognized selection properties", () => {
		expect(
			customerProductTrendsInput.safeParse({ ...input, until: input.from })
				.success,
		).toBe(false);
		expect(
			customerProductTrendsInput.safeParse({
				...input,
				products: [{ ...input.products[0], companyId: "other" }],
			}).success,
		).toBe(false);
	});
});

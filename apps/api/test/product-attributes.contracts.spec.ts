import { describe, expect, test } from "bun:test";
import { productCustomAttributes } from "../src/products/product-attributes.contracts";

describe("product custom attributes", () => {
	test("preserves attribute order, repeated names and exact value text", () => {
		const rows = [
			{ name: " Material ", value: " Nomex\n " },
			{ name: "Material", value: "其他" },
			{ name: "Empty", value: "" },
		];
		expect(productCustomAttributes.parse(rows)).toEqual([
			{ name: "Material", value: " Nomex\n " },
			{ name: "Material", value: "其他" },
			{ name: "Empty", value: "" },
		]);
		expect(productCustomAttributes.parse([])).toEqual([]);
	});
	test("rejects malformed or hidden attribute data", () => {
		for (const value of [
			null,
			{},
			[{ name: "", value: "x" }],
			[{ name: " ", value: "x" }],
			[{ name: "x", value: 1 }],
			[{ name: "x", value: "y", role: "admin" }],
			[{ name: "x\0", value: "y" }],
			[{ name: "x", value: "\0" }],
		])
			expect(productCustomAttributes.safeParse(value).success).toBe(false);
	});
	test("enforces explicit local payload bounds including UTF-16 characters", () => {
		expect(
			productCustomAttributes.safeParse([
				{ name: "😀".repeat(250), value: "😀".repeat(10000) },
			]).success,
		).toBe(true);
		expect(
			productCustomAttributes.safeParse([{ name: "😀".repeat(251), value: "" }])
				.success,
		).toBe(false);
		expect(
			productCustomAttributes.safeParse([
				{ name: "x", value: "x".repeat(20001) },
			]).success,
		).toBe(false);
		expect(
			productCustomAttributes.safeParse(
				Array.from({ length: 1001 }, () => ({ name: "x", value: "" })),
			).success,
		).toBe(false);
	});
});

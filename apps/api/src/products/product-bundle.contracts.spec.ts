import { describe, expect, it } from "bun:test";
import { productBundleCreateInput } from "./product-bundle.contracts";

describe("bundle child references", () => {
	it("preserves ordered product and variant references", () => {
		const result = productBundleCreateInput.parse({
			information: { name: "Bundle" },
			children: [
				{ kind: "product", productId: "plain", productVersion: 2 },
				{
					kind: "variant",
					productId: "multiple",
					productVersion: 3,
					variantId: "red",
					variantVersion: 4,
				},
			],
		});
		expect(result.children.map((child) => child.productId)).toEqual([
			"plain",
			"multiple",
		]);
	});
	it("rejects ambiguous and incomplete references", () => {
		const child = { kind: "product", productId: "plain", productVersion: 1 };
		for (const children of [
			[],
			[child, child],
			[{ ...child, quantity: 2 }],
			[{ ...child, productVersion: 0 }],
			[{ kind: "variant", productId: "multiple", productVersion: 1 }],
		])
			expect(
				productBundleCreateInput.safeParse({
					information: { name: "Bundle" },
					children,
				}).success,
			).toBe(false);
	});
});

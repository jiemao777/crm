import { z } from "zod";

const identifier = z
	.string()
	.trim()
	.min(1)
	.max(100)
	.refine((value) => !value.includes("\0"));

export const productBundleChild = z.discriminatedUnion("kind", [
	z
		.object({
			kind: z.literal("product"),
			productId: identifier,
			productVersion: z.number().int().positive(),
		})
		.strict(),
	z
		.object({
			kind: z.literal("variant"),
			productId: identifier,
			productVersion: z.number().int().positive(),
			variantId: identifier,
			variantVersion: z.number().int().positive(),
		})
		.strict(),
]);

export const productBundleChildren = z
	.array(productBundleChild)
	.min(1)
	.max(1000)
	.refine(
		(children) =>
			new Set(
				children.map((child) =>
					JSON.stringify([
						child.productId,
						child.kind === "variant" ? child.variantId : null,
					]),
				),
			).size === children.length,
		"Duplicate child product",
	);

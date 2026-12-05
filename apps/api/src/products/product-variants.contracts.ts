import { z } from "zod";

const identifier = z
	.string()
	.trim()
	.min(1)
	.max(100)
	.refine((value) => !value.includes("\0"));
export const productVariantPreviewInput = z
	.object({
		productId: identifier.optional(),
		axes: z
			.array(
				z
					.object({
						specificationId: identifier,
						valueIds: z
							.array(identifier)
							.min(1)
							.max(200)
							.refine((ids) => new Set(ids).size === ids.length),
					})
					.strict(),
			)
			.min(1)
			.max(32)
			.refine(
				(axes) =>
					new Set(axes.map((axis) => axis.specificationId)).size ===
					axes.length,
			),
	})
	.strict();
export const productVariantUpdateInput = z
	.object({
		productId: identifier,
		productVersion: z.number().int().positive(),
		id: identifier,
		version: z.number().int().positive(),
		enabled: z.boolean().optional(),
		notes: z
			.string()
			.max(20000)
			.refine((value) => !value.includes("\0"))
			.optional(),
		description: z
			.string()
			.max(20000)
			.refine((value) => !value.includes("\0"))
			.optional(),
		cost: z
			.object({
				amount: z
					.string()
					.trim()
					.regex(/^(0|[1-9]\d{0,11})(\.\d{1,6})?$/),
				currency: z.string().regex(/^[A-Z]{3}$/),
			})
			.strict()
			.nullable()
			.optional(),
	})
	.strict()
	.refine(
		(value) =>
			value.enabled !== undefined ||
			value.notes !== undefined ||
			value.description !== undefined ||
			value.cost !== undefined,
		"No variant changes",
	);
export const productVariantsCreateInput = z
	.object({
		productId: identifier,
		version: z.number().int().positive(),
		axes: z
			.array(
				z
					.object({
						specificationId: identifier,
						specificationVersion: z.number().int().positive(),
						valueIds: z
							.array(identifier)
							.min(1)
							.max(200)
							.refine((ids) => new Set(ids).size === ids.length),
					})
					.strict(),
			)
			.min(1)
			.max(32)
			.refine(
				(axes) =>
					new Set(axes.map((axis) => axis.specificationId)).size ===
					axes.length,
			),
	})
	.strict();

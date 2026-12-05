import { z } from "zod";

export const productPriceAmount = z
	.string()
	.trim()
	.regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,6})?$/);

export function productDecimalUnits(value: string): bigint {
	const [whole = "0", fraction = ""] = productPriceAmount
		.parse(value)
		.split(".");
	return BigInt(whole) * BigInt(1000000) + BigInt(fraction.padEnd(6, "0"));
}

const positiveQuantity = productPriceAmount.refine(
	(value) =>
		productPriceAmount.safeParse(value).success &&
		productDecimalUnits(value) > BigInt(0),
	"Quantity must be positive",
);
const common = {
	currency: z
		.string()
		.trim()
		.regex(/^[A-Z]{3}$/),
	minimumOrderQuantity: positiveQuantity.nullable().default(null),
};

export const productPricing = z.discriminatedUnion("mode", [
	z
		.object({ ...common, mode: z.literal("fixed"), amount: productPriceAmount })
		.strict(),
	z
		.object({
			...common,
			mode: z.literal("range"),
			minimum: productPriceAmount,
			maximum: productPriceAmount,
		})
		.strict()
		.refine(
			(value) =>
				!productPriceAmount.safeParse(value.minimum).success ||
				!productPriceAmount.safeParse(value.maximum).success ||
				productDecimalUnits(value.minimum) <=
					productDecimalUnits(value.maximum),
			"Price minimum exceeds maximum",
		),
	z
		.object({
			...common,
			mode: z.literal("tiered"),
			tiers: z
				.array(
					z
						.object({
							minimumQuantity: positiveQuantity,
							amount: productPriceAmount,
						})
						.strict(),
				)
				.min(1)
				.max(100),
		})
		.strict()
		.refine(
			(value) =>
				value.tiers.every((tier, index) => {
					const previous = value.tiers[index - 1];
					if (
						!productPriceAmount.safeParse(tier.minimumQuantity).success ||
						(previous &&
							!productPriceAmount.safeParse(previous.minimumQuantity).success)
					)
						return true;
					return (
						index === 0 ||
						(!!previous &&
							productDecimalUnits(previous.minimumQuantity) <
								productDecimalUnits(tier.minimumQuantity))
					);
				}),
			"Tier quantities must be strictly increasing",
		),
]);

export type ProductPricing = z.output<typeof productPricing>;

export const productCost = z
	.object({
		amount: productPriceAmount,
		currency: z
			.string()
			.trim()
			.regex(/^[A-Z]{3}$/),
	})
	.strict();

export type ProductCost = z.output<typeof productCost>;

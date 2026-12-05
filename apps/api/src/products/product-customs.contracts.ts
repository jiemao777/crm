import { z } from "zod";
import {
	productDecimalUnits,
	productPriceAmount,
} from "./product-pricing.contracts";

const text = (maximum: number) =>
	z
		.string()
		.trim()
		.max(maximum)
		.refine((value) => !value.includes("\0"))
		.default("");
const percentage = productPriceAmount
	.refine(
		(value) =>
			!productPriceAmount.safeParse(value).success ||
			productDecimalUnits(value) <= BigInt(100000000),
		"Percentage exceeds 100",
	)
	.nullable()
	.default(null);

export const productCustoms = z
	.object({
		hsCode: text(100),
		chineseName: text(500),
		englishName: text(500),
		rebateRate: percentage,
		vatRate: percentage,
	})
	.strict();

export type ProductCustoms = z.output<typeof productCustoms>;

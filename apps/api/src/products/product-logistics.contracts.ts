import { z } from "zod";
import { productPriceAmount } from "./product-pricing.contracts";

const measurement = productPriceAmount.nullable().default(null);
const dimensions = z
	.object({
		length: measurement,
		width: measurement,
		height: measurement,
		volume: measurement,
	})
	.strict();
const quantity = measurement;
const packagingQuantity = z
	.string()
	.trim()
	.regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,8})?$/)
	.nullable()
	.default(null);
const description = z
	.string()
	.trim()
	.max(20000)
	.refine((value) => !value.includes("\0"))
	.default("");

export const productLogistics = z
	.object({
		product: dimensions.extend({ netWeight: measurement }).strict(),
		packaging: dimensions
			.extend({
				grossWeight: measurement,
				productCount: packagingQuantity,
				description,
			})
			.strict(),
		carton: dimensions
			.extend({
				netWeight: measurement,
				grossWeight: measurement,
				productCount: quantity,
				packagingMethod: description,
			})
			.strict(),
	})
	.strict();

export type ProductLogistics = z.output<typeof productLogistics>;

import { z } from "zod";
import { productCustomAttributes } from "./product-attributes.contracts";
import { productBundleChildren } from "./product-bundle-children.contracts";
import { productCategoryAttributes } from "./product-category-attributes.contracts";
import { productCustoms } from "./product-customs.contracts";
import { productImages } from "./product-images.contracts";
import { productLogistics } from "./product-logistics.contracts";
import { productCost, productPricing } from "./product-pricing.contracts";
import { productVariantsCreateInput } from "./product-variants.contracts";

export const productCatalogDetailInput = z
	.object({ id: z.string().trim().min(1).max(100) })
	.strict();

export const productDeleteInput = z
	.object({
		id: z.string().trim().min(1).max(100),
		version: z.number().int().positive(),
	})
	.strict();

export const productCatalogListInput = z
	.object({
		categoryId: z
			.string()
			.trim()
			.min(1)
			.max(100)
			.refine((value) => !value.includes("\0"))
			.nullable()
			.optional(),
		q: z.string().trim().max(500).default(""),
		kind: z
			.enum(["all", "plain", "multiple", "bundle", "children"])
			.default("all"),
		page: z.number().int().positive().max(100000).default(1),
		pageSize: z.number().int().positive().max(100).default(20),
	})
	.strict();

const optionalText = (maximum: number) =>
	z
		.string()
		.trim()
		.max(maximum)
		.refine((value) => !value.includes("\0"))
		.default("");

export const productBasicInformation = z
	.object({
		code: optionalText(100),
		name: z
			.string()
			.trim()
			.min(1)
			.max(500)
			.refine((value) => !value.includes("\0")),
		chineseName: optionalText(500),
		model: optionalText(500),
		description: optionalText(20000),
		notes: optionalText(20000),
		link: z
			.string()
			.trim()
			.max(2048)
			.default("")
			.refine((value) => {
				if (!value) return true;
				try {
					const url = new URL(value);
					return (
						["http:", "https:"].includes(url.protocol) &&
						!url.username &&
						!url.password
					);
				} catch {
					return false;
				}
			}, "Product link must be an HTTP or HTTPS URL without credentials"),
	})
	.strict();

export const productBasicInformationSaveInput = z.discriminatedUnion("mode", [
	z
		.object({
			mode: z.literal("create"),
			categoryAttributes: productCategoryAttributes.optional(),
			categoryId: z
				.string()
				.trim()
				.min(1)
				.max(100)
				.refine((value) => !value.includes("\0"))
				.nullable()
				.optional(),
			customAttributes: productCustomAttributes.optional(),
			information: productBasicInformation,
			images: productImages.optional(),
			axes: productVariantsCreateInput.shape.axes.optional(),
			children: productBundleChildren.optional(),
			pricing: productPricing.nullable().optional(),
			cost: productCost.nullable().optional(),
			logistics: productLogistics.nullable().optional(),
			customs: productCustoms.nullable().optional(),
		})
		.strict()
		.refine(
			(input) => !(input.axes && input.children),
			"Cannot combine variant axes and bundle children",
		),
	z
		.object({
			mode: z.literal("update"),
			categoryAttributes: productCategoryAttributes.optional(),
			categoryId: z
				.string()
				.trim()
				.min(1)
				.max(100)
				.refine((value) => !value.includes("\0"))
				.nullable()
				.optional(),
			customAttributes: productCustomAttributes.optional(),
			images: productImages.optional(),
			id: z.string().trim().min(1).max(100),
			version: z.number().int().positive(),
			cost: productCost.nullable().optional(),
			logistics: productLogistics.nullable().optional(),
			customs: productCustoms.nullable().optional(),
			pricing: productPricing.nullable().optional(),
			information: productBasicInformation.omit({ code: true }).extend({
				code: productBasicInformation.shape.code
					.removeDefault()
					.refine((value) => value.length > 0)
					.optional(),
			}),
		})
		.strict(),
]);

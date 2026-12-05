import { customerMatchingValueLimit } from "@crm/db/customer-matching-policy";
import { z } from "zod";
import { customerMatchingCatalog } from "./customer-matching.catalog";

export const customerMatchingSection = z.enum([
	"COUNTRY",
	"CUSTOMER_TYPE",
	"PRODUCT",
	"COMPANY_SIZE",
]);

const value = z
	.string()
	.trim()
	.min(1)
	.max(200)
	.refine(
		(text) =>
			Array.from(text).every(
				(character) => character >= " " && character !== "\x7f",
			),
		"匹配值不能包含控制字符",
	);

export const customerMatchingSaveInput = z
	.object({
		section: customerMatchingSection,
		version: z.number().int().min(0).max(2147483646),
		values: z
			.array(value)
			.max(customerMatchingValueLimit)
			.refine(
				(values) => new Set(values).size === values.length,
				"匹配值不能重复",
			),
	})
	.strict()
	.superRefine((input, context) => {
		const allowed = new Set<string>(
			customerMatchingCatalog()
				[input.section].filter(
					(option) => !("selectable" in option) || option.selectable !== false,
				)
				.map((option) => option.value),
		);
		for (const [index, key] of input.values.entries()) {
			if (!allowed.has(key))
				context.addIssue({
					code: "custom",
					path: ["values", index],
					message: "匹配值不属于当前分类目录",
				});
		}
	});

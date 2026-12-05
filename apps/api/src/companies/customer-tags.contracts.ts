import { z } from "zod";

export const customerTagListInput = z.object({
	scope: z.enum(["COMPANY", "PRIVATE"]).default("COMPANY"),
	q: z.string().trim().max(100).default(""),
	page: z.number().int().min(1).max(100000).default(1),
	pageSize: z.number().int().min(1).max(200).default(50),
});

export const customerTagSaveInput = z.object({
	id: z.string().min(1).optional(),
	version: z.number().int().nonnegative().default(0),
	scope: z.enum(["COMPANY", "PRIVATE"]),
	name: z.string().trim().min(1).max(100),
	color: z
		.string()
		.regex(/^#[0-9a-fA-F]{6}$/)
		.transform((value) => value.toUpperCase()),
});

export const customerTagDeleteInput = z.object({
	id: z.string().min(1),
	version: z.number().int().positive(),
});

export const customerTagAssignInput = z.object({
	companyId: z.string().min(1),
	tagIds: z.array(z.string().min(1)).max(100),
	expectedTagIds: z.array(z.string().min(1)).max(100),
});

export const customerTagBulkInput = z
	.object({
		companyIds: z.array(z.string().trim().min(1).max(100)).min(1).max(200),
		tagIds: z.array(z.string().trim().min(1).max(100)).min(1).max(100),
		mode: z.enum(["add", "remove"]),
	})
	.strict()
	.refine(
		(input) =>
			new Set(input.companyIds).size === input.companyIds.length &&
			new Set(input.tagIds).size === input.tagIds.length,
		{ message: "客户或标签不能重复选择" },
	);

export const customerCompanyTagSaveInput = customerTagSaveInput.extend({
	scope: z.literal("COMPANY").default("COMPANY"),
});
export const customerPrivateTagSaveInput = customerTagSaveInput.extend({
	scope: z.literal("PRIVATE").default("PRIVATE"),
});

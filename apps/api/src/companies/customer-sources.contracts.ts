import { z } from "zod";

export const CUSTOMER_SOURCE_MAX_POSITION = 10000;

export const customerSourceTarget = z.enum(["LEAD", "CUSTOMER", "DEAL"]);

export const customerSourceListInput = z.object({
	q: z.string().trim().max(100).default(""),
	page: z.number().int().min(1).max(100000).default(1),
	pageSize: z.number().int().min(1).max(200).default(50),
});

export const customerSourceOptionsInput = z.object({
	target: customerSourceTarget,
});

export const customerSourceSaveInput = z.object({
	id: z.string().min(1).optional(),
	parent: z
		.object({ id: z.string().min(1), version: z.number().int().positive() })
		.optional(),
	version: z.number().int().nonnegative().default(0),
	name: z.string().trim().min(1).max(100),
	position: z
		.number()
		.int()
		.min(0)
		.max(CUSTOMER_SOURCE_MAX_POSITION)
		.default(0),
	enabled: z.boolean().default(true),
	targets: z
		.array(customerSourceTarget)
		.min(1)
		.max(3)
		.refine(
			(values) => new Set(values).size === values.length,
			"来源适用范围不能重复",
		),
});

export const customerSourceDeleteInput = z.object({
	id: z.string().min(1),
	version: z.number().int().positive(),
});

export const customerSourceOrderInput = z.object({
	parentId: z.string().min(1).nullable(),
	rows: z
		.array(customerSourceDeleteInput)
		.min(1)
		.max(CUSTOMER_SOURCE_MAX_POSITION + 1)
		.refine(
			(rows) => new Set(rows.map((row) => row.id)).size === rows.length,
			"来源不能重复",
		),
});

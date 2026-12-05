import { z } from "zod";

export const customerBusinessTypeListInput = z
	.object({
		q: z.string().trim().max(32).default(""),
		page: z.number().int().min(1).max(100000).default(1),
		pageSize: z.number().int().min(1).max(200).default(20),
	})
	.strict();

export const customerBusinessTypeSaveInput = z.discriminatedUnion("mode", [
	z
		.object({
			mode: z.literal("create"),
			name: z.string().trim().min(1).max(32),
			position: z.number().int().nonnegative().max(100000).default(0),
		})
		.strict(),
	z
		.object({
			mode: z.literal("update"),
			id: z.string().trim().min(1).max(100),
			version: z.number().int().positive(),
			name: z.string().trim().min(1).max(32),
			position: z.number().int().nonnegative().max(100000),
		})
		.strict(),
]);

export const customerBusinessTypeDeleteInput = z
	.object({
		id: z.string().trim().min(1).max(100),
		version: z.number().int().positive(),
	})
	.strict();

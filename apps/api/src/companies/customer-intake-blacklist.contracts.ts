import { z } from "zod";

export const customerIntakeBlacklistListInput = z
	.object({
		q: z.string().trim().max(320).default(""),
		page: z.number().int().min(1).max(100000).default(1),
		pageSize: z.number().int().min(1).max(200).default(50),
	})
	.strict();
export const customerIntakeBlacklistCreateInput = z
	.object({ pattern: z.string().trim().min(1).max(320) })
	.strict();
export const customerIntakeBlacklistDeleteInput = z
	.object({
		id: z.string().trim().min(1).max(100),
		version: z.number().int().positive().max(2147483647),
	})
	.strict();

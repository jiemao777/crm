import { z } from "zod";

export const customerPoolAutoReleaseInput = z
	.object({
		ruleId: z.string().trim().min(1).max(100),
		ruleVersion: z.number().int().positive().max(2147483647),
		companyId: z.string().trim().min(1).max(100),
		poolVersion: z.number().int().positive().max(2147483647),
		requestId: z.uuid(),
	})
	.strict();

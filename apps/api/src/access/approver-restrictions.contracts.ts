import { z } from "zod";

export const approverRestrictionSaveInput = z.object({
	approverId: z.string().trim().min(1).max(100),
	submitterIds: z.array(z.string().trim().min(1).max(100)).min(1).max(100),
	version: z.number().int().nonnegative(),
});

export const approverRestrictionRemoveInput = z.object({
	approverId: z.string().trim().min(1).max(100),
	version: z.number().int().positive(),
});

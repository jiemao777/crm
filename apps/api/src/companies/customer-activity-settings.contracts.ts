import { z } from "zod";

export const customerActivitySettingsSaveInput = z
	.object({
		version: z.number().int().min(1).max(2147483647),
		nonFollowerMail: z.boolean(),
	})
	.strict();

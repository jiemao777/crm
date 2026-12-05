import { z } from "zod";

export const productCustomAttribute = z
	.object({
		name: z
			.string()
			.trim()
			.min(1)
			.max(500)
			.refine((value) => !value.includes("\0")),
		value: z
			.string()
			.max(20000)
			.refine((value) => !value.includes("\0")),
	})
	.strict();

export const productCustomAttributes = z
	.array(productCustomAttribute)
	.max(1000);
export type ProductCustomAttributes = z.output<typeof productCustomAttributes>;

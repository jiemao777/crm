import { z } from "zod";

const text = z
	.string()
	.max(120)
	.refine((value) =>
		[...value].every((character) => character.charCodeAt(0) >= 32),
	)
	.nullable();

export const salesOrderDocumentPrintSettings = z
	.array(
		z
			.object({
				sheet: z.string().min(1).max(31),
				paperSize: z.literal("A4").optional(),
				header: text.optional(),
				footer: text.optional(),
				rowBreaks: z
					.array(z.number().int().min(1).max(1048575))
					.max(200)
					.refine((values) => new Set(values).size === values.length)
					.optional(),
			})
			.strict()
			.refine(
				(value) =>
					value.paperSize !== undefined ||
					value.header !== undefined ||
					value.footer !== undefined ||
					value.rowBreaks !== undefined,
			),
	)
	.min(1)
	.max(100)
	.refine(
		(values) =>
			new Set(values.map((value) => value.sheet)).size === values.length,
	);

import { z } from "zod";

export const customerFieldType = z.enum(["TEXT", "NUMBER", "DATE"]);

export const customerFieldListInput = z.object({
	q: z.string().trim().max(100).default(""),
	page: z.number().int().min(1).max(100000).default(1),
	pageSize: z.number().int().min(1).max(200).default(50),
});

export const customerFieldSaveInput = z
	.object({
		id: z.string().min(1).optional(),
		version: z.number().int().positive().optional(),
		name: z.string().trim().min(1).max(40),
		type: customerFieldType,
		required: z.boolean().default(false),
		visible: z.boolean().default(true),
		editable: z.boolean().default(true),
		position: z.number().int().min(0).max(10000).default(0),
	})
	.strict()
	.superRefine((input, context) => {
		if (Boolean(input.id) !== Boolean(input.version))
			context.addIssue({
				code: "custom",
				message: "修改字段需要当前版本",
				path: ["version"],
			});
	});

export const customerFieldDeleteInput = z
	.object({
		id: z.string().min(1),
		version: z.number().int().positive(),
	})
	.strict();

export const customerFieldValuesInput = z
	.object({
		target: z.enum(["COMPANY", "CONTACT"]),
		id: z.string().min(1).max(100),
		values: z.record(
			z.string().min(1).max(100),
			z.union([z.string().max(10000), z.number(), z.null()]),
		),
	})
	.strict();

export const customerFieldValuesLookupInput = z
	.object({
		target: z.enum(["COMPANY", "CONTACT"]),
		id: z.string().min(1).max(100),
	})
	.strict();

export const customerFieldGridInput = z
	.object({
		target: z.enum(["COMPANY", "CONTACT"]),
		ids: z
			.array(z.string().min(1).max(100))
			.min(1)
			.max(200)
			.transform((values) => [...new Set(values)]),
	})
	.strict();

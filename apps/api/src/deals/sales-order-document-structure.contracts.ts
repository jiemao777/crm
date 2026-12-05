import { z } from "zod";

export const salesOrderDocumentStructureOperations = z
	.array(
		z
			.object({
				sheet: z.string().min(1).max(31),
				axis: z.enum(["ROW", "COLUMN"]),
				action: z.enum(["INSERT", "DELETE"]),
				position: z.number().int().positive(),
				count: z.number().int().min(1).max(1000),
			})
			.strict()
			.superRefine((operation, context) => {
				const maximum = operation.axis === "ROW" ? 1048576 : 16384;
				if (
					operation.position > maximum ||
					operation.position + operation.count - 1 > maximum
				)
					context.addIssue({
						code: "custom",
						message: "Structural edit exceeds Excel bounds",
					});
			}),
	)
	.min(1)
	.max(100);

export type SalesOrderDocumentStructureOperation = z.infer<
	typeof salesOrderDocumentStructureOperations
>[number];

export const salesOrderDocumentTemplateStructureInput = z
	.object({
		requestId: z.uuidv4().toLowerCase(),
		templateId: z.string().min(1).max(100),
		expectedVersion: z.number().int().positive(),
		name: z.string().trim().min(1).max(200),
		operations: salesOrderDocumentStructureOperations,
		confirmRemovedBindings: z.boolean().default(false),
	})
	.strict();

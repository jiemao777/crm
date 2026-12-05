import { CUSTOMER_STAGE_COLORS } from "@crm/db/customer-fields";
import { z } from "zod";

export const customerStageListInput = z
	.object({
		q: z.string().trim().max(32).default(""),
		page: z.number().int().min(1).max(100000).default(1),
		pageSize: z.number().int().min(1).max(200).default(20),
	})
	.strict();

const fields = {
	name: z.string().trim().min(1).max(32),
	color: z.enum(CUSTOMER_STAGE_COLORS),
};

export const customerStageSaveInput = z.discriminatedUnion("mode", [
	z.object({ mode: z.literal("create"), ...fields }).strict(),
	z
		.object({
			mode: z.literal("update"),
			id: z.string().trim().min(1).max(100),
			version: z.number().int().positive(),
			...fields,
		})
		.strict(),
]);

export const customerStageDeleteInput = z
	.object({
		id: z.string().trim().min(1).max(100),
		version: z.number().int().positive(),
	})
	.strict();

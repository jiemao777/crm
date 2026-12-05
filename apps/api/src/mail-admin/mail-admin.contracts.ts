import { z } from "zod";

export const mailBindingListInput = z.object({
	page: z.number().int().min(1).max(100_000).default(1),
	q: z.string().trim().max(200).default(""),
});

export const mailBindingListOutput = z.object({
	rows: z.array(
		z.object({
			email: z.string(),
			status: z.enum(["NORMAL", "ABNORMAL"]),
			manageAccountId: z.string().optional(),
			owner: z.string(),
		}),
	),
	total: z.number().int().nonnegative(),
	pageSize: z.number().int().positive(),
});

export const mailCustomerCreationListOutput = mailBindingListOutput.extend({
	rows: z.array(
		z.object({
			email: z.string(),
			owner: z.string(),
			autoCreate: z.boolean(),
		}),
	),
});

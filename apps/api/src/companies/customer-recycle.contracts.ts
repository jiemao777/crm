import { z } from "zod";

export const customerRecyclePrepareInput = z
	.object({
		companyId: z.string().trim().min(1).max(100),
	})
	.strict();

export const customerRecycleListInput = z
	.object({
		page: z.number().int().min(1).default(1),
		pageSize: z.number().int().min(1).max(100).default(25),
		search: z.string().trim().max(200).default(""),
	})
	.strict();

export const customerRecycleTransitionInput = z
	.object({
		companyId: z.string().trim().min(1).max(100),
		requestId: z
			.string()
			.regex(
				/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
			),
		expectedVersion: z.number().int().min(1).max(2147483646),
	})
	.strict();

export const customerRecycleRestoreManyInput = z
	.object({
		items: z
			.array(customerRecycleTransitionInput)
			.min(1)
			.max(100)
			.refine(
				(items) =>
					new Set(items.map((item) => item.companyId)).size === items.length,
				"客户不能重复",
			)
			.refine(
				(items) =>
					new Set(items.map((item) => item.requestId)).size === items.length,
				"请求编号不能重复",
			),
	})
	.strict();

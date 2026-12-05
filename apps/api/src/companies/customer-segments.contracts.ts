import { z } from "zod";
import { companyListInput } from "./companies.contracts";

export const customerSegmentFilters = companyListInput
	.omit({
		page: true,
		pageSize: true,
		sort: true,
		dir: true,
		segment: true,
		view: true,
	})
	.extend({
		q: z.string().trim().max(500).default(""),
		owner: z.string().max(100).default("all"),
		industry: z.string().max(100).default("all"),
		customerType: z.string().max(100).default("all"),
		enrichment: z.string().max(100).default("all"),
		source: z.string().max(100).default("all"),
		group: z.string().max(100).default("all"),
		tag: z.string().max(100).default("all"),
	})
	.strict();

export const customerSegmentSaveInput = z
	.object({
		id: z.string().min(1).optional(),
		version: z.number().int().positive().optional(),
		name: z.string().trim().min(1).max(32),
		filters: customerSegmentFilters,
	})
	.strict()
	.superRefine((input, context) => {
		if (Boolean(input.id) !== Boolean(input.version))
			context.addIssue({
				code: "custom",
				message: "修改客群需要当前版本",
				path: ["version"],
			});
	});

export const customerSegmentDeleteInput = z
	.object({
		id: z.string().min(1),
		version: z.number().int().positive(),
	})
	.strict();

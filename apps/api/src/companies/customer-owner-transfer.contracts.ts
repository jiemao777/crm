import { z } from "zod";

const memberId = z.string().trim().min(1).max(100);

export const customerOwnerPrepareInput = z
	.object({
		mode: z.enum(["TRANSFER", "REASSIGN"]).default("TRANSFER"),
		companyIds: z.array(memberId).min(1).max(200),
	})
	.strict()
	.refine(
		(input) => new Set(input.companyIds).size === input.companyIds.length,
		"客户不能重复选择",
	);

export const customerOwnerTargetInput = z
	.object({
		mode: z.enum(["TRANSFER", "REASSIGN"]).default("TRANSFER"),
		q: z.string().trim().max(100).default(""),
		page: z.number().int().min(1).max(10000).default(1),
		pageSize: z.number().int().min(1).max(50).default(20),
	})
	.strict();

export const customerOwnerTransferInput = z
	.object({
		requestId: z.uuid(),
		retainPreviousOwnerMail: z.boolean().optional(),
		mode: z.enum(["TRANSFER", "REASSIGN"]),
		targetUserId: memberId,
		companies: z
			.array(
				z
					.object({
						id: memberId,
						ownerId: memberId.nullable(),
						updatedAt: z.iso.datetime({ offset: true }),
					})
					.strict(),
			)
			.min(1)
			.max(200),
		sharing: z
			.object({
				orders: z.boolean(),
				mail: z.boolean(),
				calendar: z.boolean(),
			})
			.strict(),
	})
	.strict()
	.superRefine((input, ctx) => {
		if (
			new Set(input.companies.map((company) => company.id)).size !==
			input.companies.length
		)
			ctx.addIssue({
				code: "custom",
				path: ["companies"],
				message: "客户不能重复选择",
			});
	});

import { z } from "zod";

export const customerGroupMoveInput = z
	.object({
		companyIds: z
			.array(z.string().trim().min(1).max(100))
			.min(1)
			.max(200)
			.refine((ids) => new Set(ids).size === ids.length),
		groupId: z.string().trim().min(1).max(100).nullable(),
	})
	.strict();

export const customerGroupSaveInput = z.object({
	id: z.string().min(1).optional(),
	version: z.number().int().nonnegative().default(0),
	name: z.string().trim().min(1).max(100),
	parentId: z.string().min(1).nullable().default(null),
	position: z.number().int().min(0).max(10000).default(0),
});

export const customerGroupDeleteInput = z.object({
	id: z.string().min(1),
	version: z.number().int().positive(),
});

export const customerGroupAssignInput = z.object({
	companyId: z.string().min(1),
	groupIds: z.array(z.string().min(1)).max(100),
	expectedGroupIds: z.array(z.string().min(1)).max(100),
});

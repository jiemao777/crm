import { z } from "zod";

const id = z.string().trim().min(1).max(100);
const version = z.number().int().nonnegative();
export const poolOrganizationOwnershipRebuildInput = z
	.object({ settingsVersion: version.min(1) })
	.strict();
export const poolOrganizationDuplicateScopeInput = z
	.object({
		settingsVersion: version.min(1),
		scope: z.enum(["COMPANY", "POOL_GROUP"]),
	})
	.strict();
export const poolOrganizationOwnershipReviewsInput = z
	.object({ page: z.number().int().min(0).max(1000).default(0) })
	.strict();
const ownershipResolveBase = z.object({
	companyId: id,
	settingsVersion: version.min(1),
	reviewVersion: version.min(1),
	companyUpdatedAt: z.iso.datetime(),
	poolVersion: version.min(1),
	followingVersion: version,
});
export const poolOrganizationOwnershipResolveInput = z.discriminatedUnion(
	"action",
	[
		ownershipResolveBase
			.extend({ action: z.literal("SET_GROUP"), groupId: id })
			.strict(),
		ownershipResolveBase
			.extend({ action: z.literal("ADD_FOLLOWERS_TO_GROUP") })
			.strict(),
		ownershipResolveBase.extend({ action: z.literal("RECHECK") }).strict(),
	],
);
const memberIds = z
	.array(id)
	.max(1000)
	.refine((ids) => new Set(ids).size === ids.length);
export const poolOrganizationGroupCreateInput = z
	.object({
		name: z.string().trim().min(1).max(50),
		userIds: memberIds,
		settingsVersion: version,
	})
	.strict();
export const poolOrganizationGroupSaveInput =
	poolOrganizationGroupCreateInput.extend({
		id,
		version: version.min(1),
	});
export const poolOrganizationGroupDeleteInput = z
	.object({
		id,
		version: version.min(1),
		settingsVersion: version,
	})
	.strict();
export const poolOrganizationConfigureInput = z
	.object({
		enabled: z.boolean(),
		defaultGroupId: id.nullable(),
		version,
	})
	.strict()
	.refine((input) => !input.enabled || input.defaultGroupId !== null, {
		message: "启用公海分组前请选择默认组",
	});

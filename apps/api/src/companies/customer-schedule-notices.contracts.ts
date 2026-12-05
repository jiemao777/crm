import { z } from "zod";

export const customerScheduleDesktopInput = z
	.object({
		startedAt: z.iso.datetime().optional(),
		after: z.iso.datetime().optional(),
		afterId: z.string().min(1).max(100).optional(),
		acknowledgedDelivery: z.boolean().optional(),
	})
	.strict()
	.refine((input) => !!input.startedAt === !!input.after)
	.refine((input) => !input.afterId || !!input.after)
	.default({});

export const customerScheduleNotificationPreferenceInput = z
	.object({
		desktopEnabled: z.boolean(),
		version: z.number().int().positive().nullable(),
	})
	.strict();

export const customerScheduleDesktopAcknowledgeInput = z
	.object({
		ids: z
			.array(z.string().trim().min(1).max(100))
			.min(1)
			.max(200)
			.refine((ids) => new Set(ids).size === ids.length),
	})
	.strict();

export const customerScheduleNoticesInput = z
	.object({
		cursor: z.string().trim().min(1).max(100).nullable().default(null),
		pageSize: z.number().int().min(1).max(50).default(6),
	})
	.strict();

export const customerScheduleNoticeReadInput = z
	.object({
		id: z.string().trim().min(1).max(100),
	})
	.strict();

import { z } from "zod";

export const scheduleMailInput = z.object({
	draftId: z.string().min(1),
	contentVersion: z.string().regex(/^[a-f0-9]{64}$/),
	attachmentIds: z.array(z.string()).max(100),
	expectedSender: z.email(),
	scheduledAt: z.iso.datetime({ offset: true }),
});

export const cancelScheduledMailInput = z.object({
	jobId: z.string().min(1),
	version: z.number().int().nonnegative(),
});

export const bulkMailInput = scheduleMailInput.extend({
	recipients: z
		.array(
			z.object({
				email: z.email(),
				name: z.string().max(200).default(""),
				company: z.string().max(200).default(""),
			}),
		)
		.min(1)
		.max(500),
	intervalSeconds: z.number().int().min(30).max(1800).default(30),
	stopOnError: z.boolean().default(true),
});

export const bulkMailActionInput = z.object({
	bulkId: z.string().min(1),
	version: z.number().int().nonnegative(),
	action: z.enum(["pause", "resume", "cancel"]),
});

export const bulkMailItemsInput = z.object({
	bulkId: z.string().min(1),
	cursor: z.string().optional(),
	limit: z.number().int().min(1).max(100).default(50),
});

export type ScheduleMailInput = z.infer<typeof scheduleMailInput>;
export type BulkMailInput = z.infer<typeof bulkMailInput>;

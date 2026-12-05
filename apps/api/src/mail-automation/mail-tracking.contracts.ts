import { z } from "zod";

export const trackingListPageInput = z
	.object({
		cursor: z.string().min(1).max(400).optional(),
		limit: z.number().int().min(1).max(100).default(20),
		opened: z.enum(["ALL", "OPENED", "UNOPENED"]).default("ALL"),
		outcome: z
			.enum([
				"ALL",
				"SUBMITTING",
				"ACCEPTED",
				"REJECTED",
				"PARTIAL",
				"UNKNOWN",
				"RELEASED",
			])
			.default("ALL"),
		openedAfter: z.iso.datetime().optional(),
		openedBefore: z.iso.datetime().optional(),
	})
	.superRefine((value, context) => {
		if (
			value.opened === "UNOPENED" &&
			(value.openedAfter || value.openedBefore)
		)
			context.addIssue({
				code: "custom",
				path: ["opened"],
				message: "Unopened tracking cannot have an opening date filter.",
			});
		if (
			value.openedAfter &&
			value.openedBefore &&
			Date.parse(value.openedAfter) >= Date.parse(value.openedBefore)
		)
			context.addIssue({
				code: "custom",
				path: ["openedBefore"],
				message: "Opening range end must be later than its start.",
			});
	});

export const trackingDetailPageInput = z.object({
	trackingId: z.string().min(1).max(100),
	cursor: z.string().min(1).max(400).optional(),
	limit: z.number().int().min(1).max(100).default(20),
});

export type TrackingListPageInput = z.input<typeof trackingListPageInput>;
export type TrackingDetailPageInput = z.input<typeof trackingDetailPageInput>;

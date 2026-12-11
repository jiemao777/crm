import { z } from "zod";

export const partnerFormOptionsInput = z.object({
	kind: z.enum(["supplier", "logistics"]),
});
export const partnerReviewListInput = z.object({
	kind: z.enum(["supplier", "logistics"]),
	status: z.enum(["pending", "approved", "rejected"]).default("pending"),
	page: z.number().int().min(1).max(100000).default(1),
});
export const partnerReviewDecisionInput = z.object({
	id: z.string().min(1).max(100),
	decision: z.enum(["approved", "rejected"]),
});

import { z } from "zod";

const cursor = z.string().min(1).max(300).optional();
export const mailInventoryInput = z
	.object({
		cursor,
		limit: z.number().int().min(1).max(50).default(25),
		memberId: z.string().min(1).max(100).optional(),
		accountCursor: cursor,
		legacyGrantCursor: cursor,
		accountGrantCursor: cursor,
		legacyShareCursor: cursor,
		googleCursor: cursor,
		detailLimit: z.number().int().min(1).max(50).default(25),
	})
	.strict();

export type MailInventoryInput = z.infer<typeof mailInventoryInput>;

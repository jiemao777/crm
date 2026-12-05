import { z } from "zod";

export const gmailSentBackfillAccountInput = z
	.object({ mailboxAccountId: z.string().min(1).max(100) })
	.strict();

export const gmailSentBackfillInput = z
	.object({
		mailboxAccountId: z.string().min(1).max(100),
		after: z.coerce.date(),
		before: z.coerce.date(),
	})
	.strict()
	.refine((value) => value.after < value.before, {
		message: "开始时间必须早于结束时间",
	});

export const gmailSentBackfillRange = z
	.object({
		after: z.coerce.date(),
		before: z.coerce.date(),
	})
	.strict()
	.refine((value) => value.after < value.before, {
		message: "开始时间必须早于结束时间",
	});

export const gmailSentBackfillCursor = z
	.object({
		after: z.coerce.date(),
		before: z.coerce.date(),
		pageToken: z.string().min(1).optional(),
		offset: z.number().int().nonnegative().optional(),
	})
	.strict()
	.refine((value) => value.after < value.before, {
		message: "开始时间必须早于结束时间",
	});

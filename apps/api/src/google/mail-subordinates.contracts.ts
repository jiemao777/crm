import { z } from "zod";
import { threadListInput } from "./google.contracts";

export const subordinateThreadsInput = threadListInput
	.omit({
		mailboxAccountId: true,
		readState: true,
		unreadOnly: true,
		scope: true,
		state: true,
	})
	.extend({
		subordinateId: z.string().trim().min(1).max(100).optional(),
		departmentId: z.string().trim().min(1).max(100).optional(),
		recentDays: z.number().int().min(1).max(365).optional(),
		recentTimeZone: z
			.string()
			.min(1)
			.max(100)
			.refine((value) => {
				try {
					new Intl.DateTimeFormat("en", { timeZone: value });
					return true;
				} catch {
					return false;
				}
			}, "Invalid timezone")
			.optional(),
		q: z.string().trim().max(200).optional(),
		cursor: z.string().min(1).max(200).optional(),
		limit: z.number().int().min(1).max(100).default(50),
	});
export const subordinateThreadInput = z
	.object({
		subordinateId: z.string().trim().min(1).max(100),
		threadId: z.string().trim().min(1).max(100),
	})
	.strict();

export const subordinateGroupsInput = subordinateThreadsInput
	.omit({ cursor: true, limit: true })
	.extend({
		recentDays: z.number().int().min(1).max(365),
	})
	.refine((input) => input.sendState !== "failed", {
		message: "最近往来分组不包含发送失败快照",
	});

export const subordinateAccountsInput = z
	.object({
		subordinateId: z.string().trim().min(1).max(100).optional(),
		departmentId: z.string().trim().min(1).max(100).optional(),
	})
	.strict();

export const subordinateFoldersInput = subordinateAccountsInput.extend({
	mailboxAccountIds: z.array(z.string().min(1).max(100)).max(20).optional(),
});

export const subordinateFailureInput = z
	.object({
		subordinateId: z.string().trim().min(1).max(100),
		attemptId: z.string().trim().min(1).max(100),
	})
	.strict();

export const subordinateFailuresInput = subordinateThreadsInput.refine(
	(input) => !input.correspondence && !input.bulkOnly && !input.excludeBulk,
	{ message: "发送失败快照不支持往来身份或群发投递分类条件" },
);

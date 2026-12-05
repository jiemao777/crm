import { z } from "zod";

export const mailAutoReplyScopeInput = z
	.object({ mailboxAccountId: z.string().trim().min(1).max(100) })
	.strict();

export const saveMailAutoReplyInput = mailAutoReplyScopeInput
	.extend({
		expectedVersion: z.number().int().positive().nullable(),
		enabled: z.boolean(),
		subject: z
			.string()
			.refine((value) => !/[\r\n\0]/.test(value))
			.trim()
			.max(255),
		body: z
			.string()
			.max(10000)
			.refine((value) => !value.includes("\0")),
	})
	.strict()
	.superRefine((input, context) => {
		if (input.enabled && (!input.subject || !input.body.trim()))
			context.addIssue({
				code: "custom",
				path: ["body"],
				message: "启用外出回复时必须填写主题和内容",
			});
	});

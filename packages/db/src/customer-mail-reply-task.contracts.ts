import { z } from "zod";
import {
	customerFollowTaskTarget,
	customerTaskExecutors,
} from "./customer-follow-task.contracts";

const id = z.string().trim().min(1).max(100);
const clockTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const duration = z
	.object({
		hours: z.number().int().nonnegative().max(35791394),
		minutes: z.number().int().min(0).max(59),
	})
	.strict()
	.superRefine((value, context) => {
		const total = value.hours * 60 + value.minutes;
		if (total === 0 || total > 2147483647)
			context.addIssue({
				code: "custom",
				path: ["minutes"],
				message: "回复截止时间须大于零且在支持范围内",
			});
	});

const rule = {
	name: z.string().trim().min(1).max(500),
	description: z.string().trim().max(10000),
	enabled: z.boolean(),
	taskType: z.literal("REPLY_EMAIL"),
	filterAutoReplies: z.boolean().default(false),
	executors: customerTaskExecutors,
	target: customerFollowTaskTarget,
	effectiveTime: z
		.object({
			timeZone: z
				.string()
				.trim()
				.min(1)
				.max(100)
				.refine((value) => {
					try {
						new Intl.DateTimeFormat("en", { timeZone: value });
						return true;
					} catch {
						return false;
					}
				}, "请选择有效时区"),
			weekdays: z
				.array(z.number().int().min(1).max(7))
				.min(1)
				.max(7)
				.refine(
					(values) => new Set(values).size === values.length,
					"生效星期不能重复",
				),
			start: clockTime,
			end: clockTime,
		})
		.strict(),
	deadline: duration,
	reminderMinutes: z.number().int().nonnegative().max(2147483647),
};

export const customerMailReplyTaskRuleSaveInput = z.discriminatedUnion("mode", [
	z.object({ mode: z.literal("create"), ...rule }).strict(),
	z
		.object({
			mode: z.literal("update"),
			id,
			version: z.number().int().positive().max(2147483647),
			...rule,
		})
		.strict(),
]);

export const customerMailReplyTaskEffectiveTime = rule.effectiveTime;

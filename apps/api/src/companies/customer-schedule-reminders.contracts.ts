import { z } from "zod";

export const customerScheduleReminder = z.discriminatedUnion("kind", [
	z
		.object({
			kind: z.literal("BEFORE_START"),
			minutes: z.number().int().nonnegative().max(525600),
		})
		.strict(),
	z
		.object({
			kind: z.literal("ALL_DAY"),
			daysBefore: z.number().int().nonnegative().max(365),
			time: z
				.string()
				.regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
				.default("09:00"),
		})
		.strict(),
	z
		.object({
			kind: z.literal("ABSOLUTE"),
			at: z.iso
				.datetime({ offset: true })
				.refine(
					(value) => Number.isFinite(new Date(value).getTime()),
					"Invalid reminder timestamp",
				)
				.transform((value) => new Date(value).toISOString()),
		})
		.strict(),
]);

export const customerScheduleReminders = z
	.array(customerScheduleReminder)
	.max(100)
	.superRefine((rules, ctx) => {
		const keys = new Set<string>();
		for (const [index, rule] of rules.entries()) {
			const key = JSON.stringify(rule);
			if (keys.has(key))
				ctx.addIssue({
					code: "custom",
					path: [index],
					message: "Duplicate schedule reminder",
				});
			keys.add(key);
		}
	});

export function validateCustomerScheduleReminders(
	rules: z.infer<typeof customerScheduleReminders>,
	isAllDay: boolean,
	ctx: z.RefinementCtx,
) {
	for (const [index, rule] of rules.entries()) {
		if (
			rule.kind !== "ABSOLUTE" &&
			(isAllDay ? rule.kind !== "ALL_DAY" : rule.kind !== "BEFORE_START")
		)
			ctx.addIssue({
				code: "custom",
				path: ["reminders", index],
				message: "Reminder kind does not match schedule timing",
			});
	}
}

export const customerScheduleReminderTiming = z
	.object({
		reminders: customerScheduleReminders,
		isAllDay: z.boolean(),
	})
	.superRefine((value, ctx) =>
		validateCustomerScheduleReminders(value.reminders, value.isAllDay, ctx),
	);

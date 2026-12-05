import { z } from "zod";

const DASHBOARD_SCOPES = ["me", "everyone"] as const;

export const dashboardSummaryInput = z.object({
	actionHub: z.boolean().optional(),
	scope: z.enum(DASHBOARD_SCOPES).default("me"),
	timeZone: z
		.string()
		.max(100)
		.refine((value) => {
			try {
				new Intl.DateTimeFormat("en", { timeZone: value });
				return true;
			} catch {
				return false;
			}
		}, "Choose a valid time zone.")
		.optional(),
});

export type DashboardSummaryInput = z.infer<typeof dashboardSummaryInput>;

export const dashboardTaskPageInput = z.object({
	actionHub: z.boolean().optional(),
	scope: z.enum(DASHBOARD_SCOPES).optional(),
	bucket: z.enum(["overdue", "today"]),
	cursor: z.object({ dueAt: z.iso.datetime(), id: z.string().min(1).max(200) }),
});
export type DashboardTaskPageInput = z.infer<typeof dashboardTaskPageInput>;

export const dashboardInsightsInput = z.object({
	actionHub: z.boolean().optional(),
	scope: z.enum(DASHBOARD_SCOPES).default("me"),
	period: z.enum(["week", "month", "30d"]).default("month"),
});

export type DashboardInsightsInput = z.infer<typeof dashboardInsightsInput>;

export const workbenchReminderKind = z.enum([
	"replyQueue",
	"replyRules",
	"followRules",
	"dueMail",
	"overdueTasks",
	"todayTasks",
]);
export const workbenchReminderSettingsInput = z
	.object({
		hidden: z
			.array(workbenchReminderKind)
			.max(workbenchReminderKind.options.length)
			.transform((items) => [...new Set(items)].sort()),
		version: z.number().int().nonnegative(),
	})
	.strict();

export const workbenchAgendaInput = z
	.object({
		from: z.iso.date(),
		to: z.iso.date(),
		timeZone: dashboardSummaryInput.shape.timeZone.unwrap(),
	})
	.strict()
	.refine((value) => {
		const days = (Date.parse(value.to) - Date.parse(value.from)) / 86400000;
		return days > 0 && days <= 42;
	}, "Choose a period of up to six weeks.");

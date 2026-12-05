import { ActivityType } from "@crm/db";
import { readMailDocument } from "@crm/db/mail-content";
import { z } from "zod";

const COMPOSABLE_TYPES = [
	ActivityType.NOTE,
	ActivityType.CALL,
	ActivityType.EMAIL,
	ActivityType.MEETING,
	ActivityType.TASK,
] as const;

const composableEnum = z.enum(COMPOSABLE_TYPES);

export const activityTemplateListInput = z.object({}).strict();

export const activityTemplateSaveInput = z
	.object({
		id: z.string().min(1).max(100).optional(),
		name: z.string().trim().min(1).max(100),
		body: z.string().trim().min(1).max(4000),
		kind: composableEnum.nullable().optional(),
	})
	.strict();

export const activityTemplateDeleteInput = z
	.object({ id: z.string().min(1).max(100) })
	.strict();

const TIMELINE_FILTERS = [
	"all",
	"history",
	"notes",
	"upcoming",
	"done",
	"email",
	"meetings",
] as const;

export type TimelineFilter = (typeof TIMELINE_FILTERS)[number];

export const timelineInput = z.object({
	companyId: z.string().optional(),
	contactId: z.string().optional(),
	dealId: z.string().optional(),
	filter: z.enum(TIMELINE_FILTERS).default("all"),
	cursor: z.string().optional(),
	limit: z.number().int().min(1).max(100).default(30),
});

export type TimelineInput = z.infer<typeof timelineInput>;

export const customerTimelineInput = z.object({
	companyId: z.string().min(1),
	filter: z
		.enum(["all", "notes", "email", "meetings", "upcoming", "done"])
		.default("all"),
	query: z.string().trim().max(200).default(""),
	order: z.enum(["newest", "oldest"]).default("newest"),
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
		})
		.default("UTC"),
	cursor: z
		.object({
			at: z.string().datetime(),
			key: z.string().max(200),
			groupingAt: z.string().datetime().optional(),
		})
		.optional(),
	limit: z.number().int().min(1).max(100).default(30),
});

export type CustomerTimelineInput = z.infer<typeof customerTimelineInput>;

export const timelineCountsInput = z.object({
	companyId: z.string().optional(),
	contactId: z.string().optional(),
	dealId: z.string().optional(),
});

export const activityCreateInput = z
	.object({
		type: composableEnum,
		subject: z.string().trim().optional(),
		body: z.string().trim().optional(),
		dueAt: z.string().nullable().optional(),
		companyId: z.string().optional(),
		contactId: z.string().optional(),
		dealId: z.string().optional(),
		mentionUserIds: z
			.array(z.string().trim().min(1).max(100))
			.max(20)
			.transform((ids) => [...new Set(ids)])
			.optional(),
		document: z
			.unknown()
			.transform((value, ctx) => {
				try {
					return readMailDocument(value);
				} catch {
					ctx.addIssue({ code: "custom", message: "跟进内容格式无效" });
					return z.NEVER;
				}
			})
			.optional(),
		attachments: z
			.array(
				z
					.object({
						documentId: z.string().trim().min(1).max(100),
						assetId: z.string().trim().min(1).max(100).optional(),
						inline: z.boolean().default(false),
					})
					.strict(),
			)
			.max(100)
			.optional(),
		emailMessageIds: z
			.array(z.string().trim().min(1).max(100))
			.max(20)
			.transform((ids) => [...new Set(ids)])
			.optional(),
		nextFollowUp: z
			.object({
				date: z.iso.date(),
				startsAt: z.iso.datetime({ offset: true }).optional(),
				endsAt: z.iso.datetime({ offset: true }).optional(),
				timezone: z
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
					}, "Invalid timezone"),
			})
			.strict()
			.refine(
				(value) =>
					(!value.startsAt && !value.endsAt) ||
					(!!value.startsAt &&
						!!value.endsAt &&
						Date.parse(value.endsAt) > Date.parse(value.startsAt)),
				"跟进时间范围无效",
			)
			.nullable()
			.optional(),
	})
	.refine((input) => input.companyId || input.contactId || input.dealId, {
		message: "An activity has to be about a company, a contact or a deal.",
	})
	.refine(
		(input) => input.type !== ActivityType.TASK || Boolean(input.subject),
		{
			message: "A task needs a subject — it is the thing to do.",
			path: ["subject"],
		},
	);

export type ActivityCreateInput = z.infer<typeof activityCreateInput>;

export const rescheduleInput = z.object({
	id: z.string().min(1),
	dueAt: z.iso.datetime({ offset: true }),
});

const taskResultInput = z.object({
	note: z.string().trim().max(4000).optional(),
	followUpDueAt: z.iso.datetime({ offset: true }).optional(),
});
export type TaskResult = z.infer<typeof taskResultInput>;

export const completeInput = z.object({
	id: z.string(),
	completed: z.boolean().default(true),
	result: taskResultInput.optional(),
});

export const myTasksInput = z.object({
	window: z.enum(["overdue", "upcoming", "all"]).default("all"),
	limit: z.number().int().min(1).max(100).default(25),
});

export type MyTasksInput = z.infer<typeof myTasksInput>;

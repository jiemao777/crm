import { z } from "zod";
import {
	customerScheduleRecurrence,
	validateCustomerScheduleRecurrence,
} from "./customer-schedule-recurrence.contracts";
import {
	customerScheduleReminders,
	validateCustomerScheduleReminders,
} from "./customer-schedule-reminders.contracts";

export const customerScheduleDetailInput = z
	.object({
		companyId: z.string().trim().min(1).max(100),
		scheduleId: z.string().trim().min(1).max(100),
	})
	.strict();

export const customerScheduleCancelInput = customerScheduleDetailInput.extend({
	version: z.number().int().positive(),
	occurrenceIndex: z
		.number()
		.int()
		.nonnegative()
		.max(Number.MAX_SAFE_INTEGER - 1)
		.optional(),
});

export const customerScheduleCompleteInput = customerScheduleDetailInput
	.extend({
		version: z.number().int().positive(),
	})
	.strict();

export const customerScheduleOccurrencesInput = customerScheduleDetailInput
	.extend({
		from: z.iso.datetime({ offset: true }),
		to: z.iso.datetime({ offset: true }),
		pageSize: z.number().int().min(1).max(100).default(10),
		expectedVersion: z.number().int().positive().nullable().default(null),
		cursor: z
			.number()
			.int()
			.nonnegative()
			.max(Number.MAX_SAFE_INTEGER - 1)
			.nullable()
			.default(null),
	})
	.superRefine((value, ctx) => {
		if (value.cursor !== null && value.expectedVersion === null)
			ctx.addIssue({
				code: "custom",
				path: ["expectedVersion"],
				message: "Continuing a page requires the schedule version",
			});
		const duration =
			new Date(value.to).getTime() - new Date(value.from).getTime();
		if (duration <= 0 || duration > 366 * 86400000)
			ctx.addIssue({
				code: "custom",
				path: ["to"],
				message: "Occurrence range must be positive and at most 366 days",
			});
	});

export const customerScheduleHistoryInput = z
	.object({
		companyId: z.string().trim().min(1).max(100),
		status: z.enum(["ALL", "COMPLETED", "CANCELED"]).default("ALL"),
		cursor: z.string().min(1).max(100).nullable().default(null),
		pageSize: z.number().int().min(1).max(50).default(10),
	})
	.strict();

export const customerScheduleParticipantsInput = z
	.object({
		companyId: z.string().trim().min(1).max(100).optional(),
		search: z.string().trim().max(100).default(""),
		cursor: z.string().min(1).max(100).nullable().default(null),
	})
	.strict();

const customerScheduleFields = z
	.object({
		companyId: z.string().trim().min(1).max(100),
		title: z.string().trim().min(1).max(500),
		description: z.string().trim().max(20000).nullable().default(null),
		recurrence: customerScheduleRecurrence.nullable().optional(),
		reminders: customerScheduleReminders.optional(),
		documentIds: z
			.array(z.string().trim().min(1).max(100))
			.max(100)
			.refine(
				(ids) => new Set(ids).size === ids.length,
				"Duplicate schedule attachment",
			)
			.optional(),
		startsAt: z.iso.datetime({ offset: true }),
		endsAt: z.iso.datetime({ offset: true }),
		isAllDay: z.boolean().default(true),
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
		participantIds: z
			.array(z.string().trim().min(1).max(100))
			.min(1)
			.max(100)
			.refine(
				(ids) => new Set(ids).size === ids.length,
				"Duplicate participants",
			),
	})
	.strict();

function validateScheduleDates(
	value: Omit<z.infer<typeof customerScheduleFields>, "companyId">,
	ctx: z.RefinementCtx,
) {
	const start = new Date(value.startsAt);
	const end = new Date(value.endsAt);
	if (value.reminders !== undefined)
		validateCustomerScheduleReminders(value.reminders, value.isAllDay, ctx);
	if (value.recurrence !== undefined)
		validateCustomerScheduleRecurrence(
			value.recurrence,
			value.startsAt,
			value.isAllDay,
			value.timezone,
			ctx,
		);
	if (end <= start)
		ctx.addIssue({
			code: "custom",
			path: ["endsAt"],
			message: "End must follow start",
		});
	if (
		value.isAllDay &&
		[start, end].some((date) => date.getTime() % 86400000 !== 0)
	)
		ctx.addIssue({
			code: "custom",
			path: ["startsAt"],
			message: "All-day dates require UTC day boundaries",
		});
}

export const customerScheduleCreateInput = customerScheduleFields
	.extend({
		companyId: customerScheduleFields.shape.companyId.optional(),
		requestId: z.uuid(),
	})
	.superRefine(validateScheduleDates);
export const customerScheduleUpdateInput = customerScheduleFields
	.extend({
		scheduleId: z.string().trim().min(1).max(100),
		version: z.number().int().positive(),
		occurrenceIndex: z
			.number()
			.int()
			.nonnegative()
			.max(Number.MAX_SAFE_INTEGER - 1)
			.optional(),
		requestId: z.uuidv4().toLowerCase().optional(),
	})
	.superRefine(validateScheduleDates)
	.superRefine((value, ctx) => {
		if (
			(value.occurrenceIndex !== undefined) !==
			(value.requestId !== undefined)
		)
			ctx.addIssue({
				code: "custom",
				path: ["requestId"],
				message:
					"Single occurrence edits require an index and request identifier",
			});
		if (
			value.occurrenceIndex !== undefined &&
			value.recurrence !== undefined &&
			value.recurrence !== null
		)
			ctx.addIssue({
				code: "custom",
				path: ["recurrence"],
				message: "A single occurrence cannot have its own recurrence rule",
			});
	});

export const customerSchedulesInput = z
	.object({
		companyId: z.string().trim().min(1).max(100),
		cursor: z
			.object({
				startsAt: z.iso.datetime(),
				source: z.enum(["NATIVE", "SYNCED"]),
				id: z.string().min(1).max(100),
			})
			.strict()
			.nullable()
			.default(null),
		pageSize: z.number().int().min(1).max(50).default(5),
	})
	.strict();

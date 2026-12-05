import { z } from "zod";

export const customerScheduleRecurrence = z
	.object({
		unit: z.enum(["DAY", "WEEK", "MONTH"]),
		interval: z.number().int().min(1).max(365),
		until: z.iso.date().nullable().default(null),
	})
	.strict();

export function validateCustomerScheduleRecurrence(
	recurrence: z.infer<typeof customerScheduleRecurrence> | null,
	startsAt: string,
	isAllDay: boolean,
	timezone: string,
	ctx: z.RefinementCtx,
) {
	if (!recurrence?.until) return;
	const start = new Date(startsAt);
	if (!Number.isFinite(start.getTime())) return;
	let formatter: Intl.DateTimeFormat;
	try {
		formatter = new Intl.DateTimeFormat("en-CA", {
			timeZone: timezone,
			year: "numeric",
			month: "2-digit",
			day: "2-digit",
		});
	} catch {
		return;
	}
	const startDate = isAllDay
		? start.toISOString().slice(0, 10)
		: formatter
				.formatToParts(start)
				.filter((part) => ["year", "month", "day"].includes(part.type));
	const date =
		typeof startDate === "string"
			? startDate
			: ["year", "month", "day"]
					.map((type) => startDate.find((part) => part.type === type)?.value)
					.join("-");
	if (recurrence.until < date)
		ctx.addIssue({
			code: "custom",
			path: ["recurrence", "until"],
			message: "Recurrence end date must not precede the first occurrence",
		});
}

export const customerScheduleRecurrenceTiming = z
	.object({
		recurrence: customerScheduleRecurrence.nullable(),
		startsAt: z.iso.datetime({ offset: true }),
		isAllDay: z.boolean(),
		timezone: z.string().refine((value) => {
			try {
				new Intl.DateTimeFormat("en", { timeZone: value });
				return true;
			} catch {
				return false;
			}
		}),
	})
	.superRefine((value, ctx) =>
		validateCustomerScheduleRecurrence(
			value.recurrence,
			value.startsAt,
			value.isAllDay,
			value.timezone,
			ctx,
		),
	);

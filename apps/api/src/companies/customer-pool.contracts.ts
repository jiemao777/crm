import { z } from "zod";
import { companyUpdateArgs } from "./companies.contracts";
import { customerTimelineCursor } from "./customer-timeline";

const id = z.string().trim().min(1).max(100);
const version = z.number().int().positive().max(2147483647);
const days = z.number().int().positive().max(2147483647);

export const customerPoolDetailInput = z.object({ companyId: id }).strict();
export const customerPoolProfileFields = companyUpdateArgs.shape.data
	.pick({
		name: true,
		shortName: true,
		address: true,
		fax: true,
		website: true,
		description: true,
		industry: true,
		city: true,
		country: true,
		phone: true,
		email: true,
		linkedinUrl: true,
		language: true,
		timezone: true,
	})
	.extend({
		timezone: z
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
			}, "时区无效")
			.nullable()
			.optional(),
	})
	.strict()
	.refine(
		(value) => Object.values(value).some((entry) => entry !== undefined),
		"请提供需要修改的资料",
	);
export const customerPoolProfileUpdateInput = customerPoolDetailInput
	.extend({
		version,
		duplicateConfirmation:
			companyUpdateArgs.shape.data.shape.duplicateConfirmation,
		expectedUpdatedAt: z.string().datetime({ offset: true }),
		data: customerPoolProfileFields,
	})
	.strict();
export const customerPoolTimelineInput = customerPoolDetailInput
	.extend({
		pageSize: z.number().int().min(1).max(200).default(20),
		cursor: customerTimelineCursor.nullable().optional(),
	})
	.strict();

export const customerPoolConfigListInput = z
	.object({
		q: z.string().trim().max(50).default(""),
		page: z.number().int().min(1).max(100000).default(1),
		pageSize: z.number().int().min(1).max(200).default(20),
	})
	.strict();

export const customerPoolContactsInput = customerPoolConfigListInput
	.pick({ page: true, pageSize: true })
	.extend({ companyId: id })
	.strict();

export const customerPoolFollowupsInput = customerPoolContactsInput
	.extend({ kind: z.enum(["all", "NOTE", "CALL", "MEETING"]).default("all") })
	.strict();

export const customerPoolMailInput = customerPoolContactsInput
	.extend({ direction: z.enum(["all", "INBOUND", "OUTBOUND"]).default("all") })
	.strict();

export const customerPoolHistoryInput = customerPoolContactsInput
	.extend({
		kind: z.enum(["all", "RELEASE", "CLAIM", "AUTO_RELEASE"]).default("all"),
	})
	.strict();

export const customerPoolChangesInput = customerPoolConfigListInput
	.pick({ page: true, pageSize: true })
	.extend({ companyId: id })
	.strict();

export const customerPoolListInput = customerPoolConfigListInput
	.extend({
		scope: z.enum(["all", "followed"]).default("all"),
		contactWindow: z
			.enum(["all", "last7days", "inquiries7days"])
			.default("all"),
		entryMethod: z
			.enum(["MANUAL", "RULE", "WORKFLOW", "CUSTOMER_CONNECT"])
			.nullable()
			.optional(),
		sort: z.enum(["releasedAt", "name", "country", "source"]).optional(),
		direction: z.enum(["asc", "desc"]).optional(),
		countryCode: z
			.string()
			.trim()
			.regex(/^[A-Z]{2}$/)
			.optional(),
		stageId: id.nullable().optional(),
	})
	.strict();

export const customerPoolFollowInput = z
	.object({ companyId: id, followed: z.boolean() })
	.strict();

export const customerPoolWhitelistInput = z
	.object({
		mode: z.enum(["add", "remove"]),
		userIds: z
			.array(id)
			.min(1)
			.max(200)
			.refine((values) => new Set(values).size === values.length),
	})
	.strict();

export const customerPoolClaimPeriod = z.enum(["DAY", "WEEK", "MONTH", "YEAR"]);

export const customerPoolSettingsSaveInput = z
	.object({
		version: version.nullable(),
		cooldownEnabled: z.boolean(),
		cooldownDays: days.nullable(),
		showHistoricalDealsAfterClaim: z.boolean(),
		showContactsInPool: z.boolean(),
		releaseReasonRequired: z.boolean(),
		notificationLeadDays: z.number().int().min(1).max(30).nullable(),
		hideDisabledWhitelistMembers: z.boolean(),
		timezone: z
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
			}),
	})
	.strict()
	.refine((value) => !value.cooldownEnabled || value.cooldownDays !== null, {
		message: "领取限制启用时需要设置天数",
		path: ["cooldownDays"],
	});

const reason = { name: z.string().trim().min(1).max(50) };
export const customerPoolReasonSaveInput = z.discriminatedUnion("mode", [
	z.object({ mode: z.literal("create"), ...reason }).strict(),
	z.object({ mode: z.literal("update"), id, version, ...reason }).strict(),
]);
export const customerPoolVersionedId = z.object({ id, version }).strict();

export const customerPoolClaimLimitSaveInput = z.discriminatedUnion("mode", [
	z
		.object({
			mode: z.literal("create"),
			userIds: z
				.array(id)
				.min(1)
				.max(200)
				.refine((values) => new Set(values).size === values.length),
			quantity: z.number().int().positive().max(2147483647),
			period: customerPoolClaimPeriod,
		})
		.strict(),
	z
		.object({
			mode: z.literal("update"),
			id,
			version,
			quantity: z.number().int().positive().max(2147483647),
			period: customerPoolClaimPeriod,
		})
		.strict(),
]);

export const customerPoolClaimInput = z
	.object({
		companyId: id,
		version,
		requestId: z.string().uuid(),
	})
	.strict();

export const customerPoolReleaseInput = customerPoolClaimInput
	.extend({
		reasonId: id.nullable(),
	})
	.strict();

import { CUSTOMER_ANNUAL_PURCHASE_BANDS } from "@crm/db/customer-fields";
import { z } from "zod";

const ids = z.array(z.string().trim().min(1).max(200)).max(50).default([]);
const tri = z.enum(["all", "yes", "no"]).default("all");
const date = z.iso.date().optional();
export const mailCustomerFilters = z
	.object({
		stages: ids,
		tags: ids,
		tagMode: z.enum(["any", "all", "none"]).default("any"),
		groups: ids,
		ratings: z.array(z.number().int().min(1).max(5)).max(5).default([]),
		countries: ids,
		following: tri,
		duplicate: tri,
		primary: tri,
		contactDays: z.number().int().min(1).max(36500).optional(),
		contacted: z.boolean().default(false),
		sentDays: z.number().int().min(1).max(36500).optional(),
		sent: z.boolean().default(false),
		poolSoon: tri,
		businessTypes: ids,
		leadSource: z.string().max(100).default(""),
		sourceDetails: ids,
		owners: ids,
		followCount: z.enum(["all", "one", "multiple"]).default("all"),
		followFrom: date,
		followTo: date,
		scheduleFrom: date,
		scheduleTo: date,
		createdFrom: date,
		createdTo: date,
		sources: z
			.array(z.enum(["MANUAL", "EMAIL", "CALENDAR", "IMPORT"]))
			.max(4)
			.default([]),
		purchaseIntent: z
			.enum(["all", "UNKNOWN", "LOW", "MEDIUM", "HIGH"])
			.default("all"),
		annualPurchaseBand: z
			.enum(["all", ...CUSTOMER_ANNUAL_PURCHASE_BANDS])
			.default("all"),
		products: ids,
		custom: z
			.array(
				z.object({
					id: z.string().max(100),
					value: z.string().trim().min(1).max(200),
				}),
			)
			.max(20)
			.default([]),
	})
	.strict()
	.superRefine((value, ctx) => {
		for (const [from, to] of [
			[value.followFrom, value.followTo],
			[value.scheduleFrom, value.scheduleTo],
			[value.createdFrom, value.createdTo],
		])
			if (from && to && from > to)
				ctx.addIssue({ code: "custom", message: "结束日期不能早于开始日期" });
	});
export type MailCustomerFilters = z.infer<typeof mailCustomerFilters>;
export const mailContactListInput = z
	.object({
		source: z.enum(["customer", "lead", "personal", "team"]),
		q: z.string().trim().max(120).default(""),
		page: z.number().int().min(1).max(100000).default(1),
		pageSize: z.number().int().min(1).max(100).default(30),
		group: z.string().trim().max(100).default("all"),
		filters: mailCustomerFilters.optional(),
	})
	.strict();
export type MailContactListInput = z.infer<typeof mailContactListInput>;
export const mailAddressBookSaveInput = z
	.object({
		phoneCode: z.string().trim().max(16).optional(),
		phone: z.string().trim().max(80).optional(),
		notes: z.string().trim().max(4000).optional(),
		id: z.string().min(1).optional(),
		version: z.number().int().min(1).optional(),
		scope: z.enum(["PERSONAL", "TEAM"]),
		name: z.string().trim().min(1).max(200),
		email: z
			.email()
			.max(320)
			.transform((value) => value.trim().toLowerCase()),
		groupName: z.string().trim().max(100).default(""),
	})
	.strict()
	.refine((value) => !value.id || value.version !== undefined, {
		message: "修改联系人需要版本号",
	});
export const mailAddressBookRemoveInput = z
	.object({ id: z.string().min(1), version: z.number().int().min(1) })
	.strict();

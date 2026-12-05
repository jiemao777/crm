import { SalesOrderStatus } from "@crm/db";
import { z } from "zod";

export const customerSalesAnalyticsInput = z
	.object({
		companyId: z.string().trim().min(1).max(100),
		from: z.iso.datetime(),
		until: z.iso.datetime(),
		period: z.enum(["WEEK", "MONTH", "QUARTER", "YEAR"]),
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
			}),
		weekStartsOn: z.number().int().min(0).max(6),
		statuses: z
			.array(z.enum(SalesOrderStatus))
			.min(1)
			.refine((values) => new Set(values).size === values.length),
		page: z.number().int().min(1).max(100000).default(1),
		pageSize: z.number().int().min(1).max(200).default(20),
	})
	.strict()
	.refine((value) => new Date(value.from) < new Date(value.until), {
		message: "结束时间必须晚于开始时间",
		path: ["until"],
	});

export const customerProductTrendsInput = z
	.object({
		...customerSalesAnalyticsInput.shape,
		products: z
			.array(
				z
					.object({
						sku: z.string().nullable(),
						description: z.string(),
						currency: z.string().min(1),
					})
					.strict(),
			)
			.min(1)
			.max(20)
			.refine(
				(values) =>
					new Set(
						values.map((value) =>
							JSON.stringify([value.sku, value.description, value.currency]),
						),
					).size === values.length,
			),
	})
	.strict()
	.refine((value) => new Date(value.from) < new Date(value.until), {
		message: "结束时间必须晚于开始时间",
		path: ["until"],
	});

import { ActivityType } from "@crm/db";
import { z } from "zod";
import { customerSalesAnalyticsInput } from "./customer-sales-analytics.contracts";

export const customerCommunicationAnalyticsInput = z
	.object({
		companyId: customerSalesAnalyticsInput.shape.companyId,
		from: customerSalesAnalyticsInput.shape.from,
		until: customerSalesAnalyticsInput.shape.until,
		period: customerSalesAnalyticsInput.shape.period,
		timezone: customerSalesAnalyticsInput.shape.timezone,
		weekStartsOn: customerSalesAnalyticsInput.shape.weekStartsOn,
		activityTypes: z
			.array(z.enum(ActivityType))
			.min(1)
			.refine((values) => new Set(values).size === values.length),
	})
	.strict()
	.refine((value) => new Date(value.from) < new Date(value.until), {
		message: "结束时间必须晚于开始时间",
		path: ["until"],
	});

export const customerCommunicationReportInput = z
	.object({
		...customerCommunicationAnalyticsInput.shape,
		companyId: customerSalesAnalyticsInput.shape.companyId.optional(),
		scope: z.enum(["CUSTOMER", "ALL"]).default("CUSTOMER"),
	})
	.strict()
	.refine((value) => new Date(value.from) < new Date(value.until), {
		message: "结束时间必须晚于开始时间",
		path: ["until"],
	})
	.refine(
		(value) =>
			value.scope === "CUSTOMER"
				? !!value.companyId
				: value.companyId === undefined,
		{
			message: "当前客户范围需要客户编号，所有范围不得指定客户编号",
			path: ["companyId"],
		},
	);

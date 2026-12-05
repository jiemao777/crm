import { CUSTOMER_PURCHASE_INTENTS } from "@crm/db/customer-field-options";
import { CUSTOMER_ANNUAL_PURCHASE_BANDS } from "@crm/db/customer-fields";
import { z } from "zod";
import { companyListInput } from "./companies.contracts";
import { customerExportInput } from "./customer-export.contracts";
import { customerSegmentFilters } from "./customer-segments.contracts";

const exportDateRange = z
	.object({
		from: z.iso.datetime().optional(),
		before: z.iso.datetime().optional(),
	})
	.strict()
	.refine(
		(value) =>
			!value.from ||
			!value.before ||
			new Date(value.from).getTime() < new Date(value.before).getTime(),
		"开始时间必须早于结束时间",
	);

export const customerExportFilters = customerSegmentFilters
	.extend({
		keywordMode: z.enum(["words", "prefix"]).optional(),
		mainProductIds: z
			.array(z.string().trim().min(1).max(160))
			.max(100)
			.optional(),
		view: companyListInput.shape.view,
		segment: z.string().trim().min(1).max(100).default("all"),
		createdAt: exportDateRange.optional(),
		updatedAt: exportDateRange.optional(),
		starRatings: z
			.array(z.number().int().min(1).max(5))
			.max(5)
			.refine(
				(values) => new Set(values).size === values.length,
				"星级不能重复",
			)
			.optional(),
		includeUnrated: z.boolean().optional(),
		purchaseIntents: z
			.array(z.enum(CUSTOMER_PURCHASE_INTENTS))
			.max(4)
			.refine(
				(values) => new Set(values).size === values.length,
				"采购意向不能重复",
			)
			.optional(),
		annualPurchaseBands: z
			.array(z.enum(CUSTOMER_ANNUAL_PURCHASE_BANDS))
			.max(CUSTOMER_ANNUAL_PURCHASE_BANDS.length)
			.refine(
				(values) => new Set(values).size === values.length,
				"采购额不能重复",
			)
			.optional(),
		ownerIds: z
			.array(z.string().trim().min(1).max(100))
			.max(100)
			.refine((ids) => new Set(ids).size === ids.length, "跟进人不能重复")
			.optional(),
		includeUnassignedOwner: z.boolean().optional(),
		tagMatch: z
			.object({
				mode: z.enum(["any", "all", "not_all"]),
				ids: z
					.array(z.string().trim().min(1).max(100))
					.min(1)
					.max(100)
					.refine((ids) => new Set(ids).size === ids.length, "标签不能重复"),
			})
			.strict()
			.optional(),
	})
	.strict();
export const customerExportFilteredPreviewInput = z
	.object({ filters: customerExportFilters })
	.strict();
export const customerExportFilteredStartInput = z
	.object({
		requestId: z.string().trim().min(1).max(100),
		name: z.string().trim().min(1).max(100),
		columns: customerExportInput.shape.columns,
		language: customerExportInput.shape.language,
		filters: customerExportFilters,
		expectedCount: z.number().int().min(1).max(100000),
	})
	.strict();

export const customerExportJobStartInput = z
	.object({
		requestId: z.string().trim().min(1).max(100),
		name: z.string().trim().min(1).max(100),
		ids: z
			.array(z.string().trim().min(1).max(100))
			.min(1)
			.max(100000)
			.refine((ids) => new Set(ids).size === ids.length, "客户不能重复选择"),
		columns: customerExportInput.shape.columns,
		language: customerExportInput.shape.language,
	})
	.strict();

export const customerExportJobIdInput = z
	.object({
		jobId: z.string().trim().min(1).max(100),
	})
	.strict();

export const customerExportJobHistoryInput = z
	.object({
		page: z.number().int().min(1).max(10000).default(1),
		limit: z.number().int().min(1).max(100).default(25),
	})
	.strict();

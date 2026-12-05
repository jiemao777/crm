import { customerDuplicateConfirmation } from "@crm/db/customer-duplicate-policy";
import { z } from "zod";
import {
	customerAnnualPurchaseBandInput,
	customerPurchaseIntentInput,
	customerStarRatingInput,
} from "./companies.contracts";

export const customerBulkPoolGroupOptionsInput = z
	.object({
		companyIds: z.array(z.string().trim().min(1).max(100)).min(1).max(200),
	})
	.strict()
	.refine(
		(input) => new Set(input.companyIds).size === input.companyIds.length,
		{ message: "客户不能重复选择" },
	);

export const customerBulkFieldInput = z
	.discriminatedUnion("field", [
		z
			.object({
				companyIds: z.array(z.string().trim().min(1).max(100)).min(1).max(200),
				field: z.literal("poolGroupId"),
				value: z.string().trim().min(1).max(100),
				confirmations: z
					.array(
						z
							.object({
								companyId: z.string().trim().min(1).max(100),
								confirmation: customerDuplicateConfirmation,
							})
							.strict(),
					)
					.max(200)
					.optional(),
			})
			.strict(),
		z
			.object({
				companyIds: z.array(z.string().trim().min(1).max(100)).min(1).max(200),
				field: z.literal("customerStageId"),
				value: z.string().trim().min(1).max(100),
			})
			.strict(),
		z
			.object({
				companyIds: z.array(z.string().trim().min(1).max(100)).min(1).max(200),
				field: z.literal("businessTypeId"),
				value: z.string().trim().min(1).max(100),
			})
			.strict(),
		z
			.object({
				companyIds: z.array(z.string().trim().min(1).max(100)).min(1).max(200),
				field: z.literal("customerStarRating"),
				value: customerStarRatingInput.unwrap(),
			})
			.strict(),
		z
			.object({
				companyIds: z.array(z.string().trim().min(1).max(100)).min(1).max(200),
				field: z.literal("purchaseIntent"),
				value: customerPurchaseIntentInput.unwrap(),
			})
			.strict(),
		z
			.object({
				companyIds: z.array(z.string().trim().min(1).max(100)).min(1).max(200),
				field: z.literal("annualPurchaseBand"),
				value: customerAnnualPurchaseBandInput.unwrap(),
			})
			.strict(),
	])
	.refine(
		(input) => new Set(input.companyIds).size === input.companyIds.length,
		{ message: "客户不能重复选择" },
	)
	.refine(
		(input) =>
			input.field !== "poolGroupId" ||
			!input.confirmations ||
			(new Set(input.confirmations.map((item) => item.companyId)).size ===
				input.confirmations.length &&
				input.confirmations.every((item) =>
					input.companyIds.includes(item.companyId),
				)),
		{ message: "确认凭据必须对应本批所选客户且不能重复" },
	);

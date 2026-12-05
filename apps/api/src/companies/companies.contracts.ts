import { CUSTOMER_CONTINENTS } from "@crm/db/customer-country-regions";
import { customerDuplicateConfirmation } from "@crm/db/customer-duplicate-policy";
import { CUSTOMER_ANNUAL_PURCHASE_BANDS } from "@crm/db/customer-fields";
import { z } from "zod";
import {
	contactGenderInput,
	contactNotesInput,
} from "../contacts/contact-details.input";
import { listInput } from "../trpc/list-input";
import { COMPANY_MERGE_FIELDS } from "./company-merge-fields";
import { customerCriteria } from "./customer-criteria";
import { requireCustomerMainProductSelection } from "./customer-main-products.catalog";

export const customerMainProductSelectionInput = z
	.array(z.string().min(1).max(200))
	.max(20_000)
	.refine((values) => {
		try {
			requireCustomerMainProductSelection(values);
			return true;
		} catch {
			return false;
		}
	}, "主营产品分类不存在或重复，请重新选择");

export const customerPurchaseIntentInput = z
	.enum(["UNKNOWN", "LOW", "MEDIUM", "HIGH"])
	.nullable();

export const customerAnnualPurchaseBandInput = z
	.enum(CUSTOMER_ANNUAL_PURCHASE_BANDS)
	.nullable();

export const customerStarRatingInput = z
	.number()
	.int()
	.min(1)
	.max(5)
	.nullable();

export const companyListInput = listInput.extend({
	view: z
		.enum([
			"all",
			"poolSoon",
			"FOLLOW_UP",
			"NEGOTIATING",
			"PROFILE_CHANGED",
			"DORMANT",
			"QUOTE",
			"BLOCKED",
			"HIGH",
			"MEDIUM",
			"LOW",
			"NONE",
		])
		.optional(),
	scope: z.enum(["all", "mine", "followed"]).default("all"),
	owner: z.string().default("all"),
	industry: z.string().default("all"),
	country: z.string().trim().max(100).default("all"),
	continent: z.enum(["all", ...CUSTOMER_CONTINENTS]).default("all"),
	contactWindow: z
		.enum(["all", "last7days", "last14days", "last30days", "last90days"])
		.default("all"),
	name: z.string().trim().max(100).default(""),
	email: z.string().trim().max(100).default(""),
	following: z.enum(["all", "true", "false"]).default("all"),
	customerType: z.string().default("all"),
	businessType: z.string().trim().min(1).max(100).default("all"),
	customerStage: z.string().trim().min(1).max(100).default("all"),
	rating: z
		.string()
		.default("all")
		.refine(
			(value) =>
				value === "all" ||
				value === "unassigned" ||
				["1", "2", "3", "4", "5"].includes(value),
			"Invalid rating filter",
		),
	enrichment: z.string().default("all"),
	source: z.string().default("all"),
	leadSource: z.string().trim().max(100).default("all"),
	group: z.string().default("all"),
	tag: z.string().default("all"),
	criteria: customerCriteria.optional(),
	segment: z.string().min(1).max(100).default("all"),
});

export const aiExtractInput = z.object({
	text: z.string().min(1).max(10_000),
});

export type CompanyListInput = z.infer<typeof companyListInput>;

const additionalLeadSourcesInput = z
	.array(z.string().trim().min(1).max(100))
	.max(99);

const companyContactInput = z.object({
	firstName: z.string().trim().min(1),
	lastName: z.string().trim().optional(),
	nickname: z.string().trim().max(100).optional(),
	title: z.string().trim().max(200).optional(),
	seniority: z.string().trim().max(200).optional(),
	birthday: z.iso.date().optional(),
	gender: contactGenderInput.optional(),
	notes: contactNotesInput.optional(),
	imageUrl: z
		.string()
		.max(48_000)
		.regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/)
		.optional(),
	email: z
		.string()
		.trim()
		.email("That is not an email address.")
		.optional()
		.or(z.literal("")),
	phone: z.string().trim().optional(),
	linkedinUrl: z.string().trim().max(500).optional(),
	facebookUrl: z.string().trim().max(500).optional(),
	twitterUrl: z.string().trim().max(500).optional(),
});

export const companyCreateInput = z.object({
	mailContext: z
		.object({
			threadId: z.string().min(1).max(100),
			rebuildHistory: z.boolean(),
			source: z
				.object({
					messageId: z.string().min(1).max(100),
					email: z.email(),
				})
				.optional(),
		})
		.optional(),
	poolGroupId: z.string().trim().min(1).max(100).nullable().optional(),
	duplicateConfirmation: customerDuplicateConfirmation.optional(),
	fax: z.string().trim().max(200).nullable().optional(),
	shortName: z.string().trim().max(200).nullable().optional(),
	customerNumber: z.string().trim().max(100).nullable().optional(),
	address: z.string().trim().max(2000).nullable().optional(),
	industry: z.string().trim().max(100).nullable().optional(),
	phone: z.string().trim().max(100).nullable().optional(),
	country: z.string().trim().max(100).nullable().optional(),
	city: z.string().trim().max(100).nullable().optional(),
	name: z.string().trim().min(1, "A customer needs a name."),
	domain: z.string().trim().optional(),
	ownerId: z.string().nullable().optional(),
	customerType: z
		.enum(["LEAD", "BUYER", "DISTRIBUTOR", "AGENT", "CUSTOMER"])
		.optional(),
	customerLevel: z.string().trim().max(20).nullable().optional(),
	customerStarRating: customerStarRatingInput.optional(),
	businessTypeId: z.string().trim().min(1).max(100).nullable().optional(),
	customerStageId: z.string().trim().min(1).max(100).nullable().optional(),
	leadSource: z.string().trim().max(100).nullable().optional(),
	additionalLeadSources: additionalLeadSourcesInput.optional(),
	tagIds: z.array(z.string().min(1).max(100)).max(100).optional(),
	productInterest: z.string().trim().max(500).nullable().optional(),
	mainProductCategoryIds: customerMainProductSelectionInput.optional(),
	purchaseIntent: customerPurchaseIntentInput.optional(),
	annualPurchaseBand: customerAnnualPurchaseBandInput.optional(),
	customFields: z
		.record(
			z.string().min(1).max(100),
			z.union([z.string().max(10000), z.number(), z.null()]),
		)
		.optional(),
	contact: companyContactInput.optional(),
	contacts: z.array(companyContactInput).max(20).optional(),
});

export const companyCreationPoolGroupsInput = z
	.object({
		ownerId: z.string().nullable().optional(),
	})
	.strict();

export type CompanyCreateInput = z.infer<typeof companyCreateInput>;

const companyUpdateInput = z.object({
	poolGroupId: z.string().trim().min(1).max(100).optional(),
	duplicateConfirmation: customerDuplicateConfirmation.optional(),
	fax: z.string().trim().max(200).nullable().optional(),
	shortName: z.string().trim().max(200).nullable().optional(),
	customerNumber: z.string().trim().max(100).nullable().optional(),
	address: z.string().trim().max(2000).nullable().optional(),
	name: z.string().trim().min(1).optional(),
	domain: z.string().optional(),
	website: z.string().optional(),
	description: z.string().optional(),
	industry: z.string().optional(),
	customerType: z
		.enum(["LEAD", "BUYER", "DISTRIBUTOR", "AGENT", "CUSTOMER"])
		.optional(),
	customerLevel: z.string().trim().max(20).nullable().optional(),
	customerStarRating: customerStarRatingInput.optional(),
	businessTypeId: z.string().trim().min(1).max(100).nullable().optional(),
	customerStageId: z.string().trim().min(1).max(100).nullable().optional(),
	leadSource: z.string().trim().max(100).nullable().optional(),
	additionalLeadSources: additionalLeadSourcesInput.optional(),
	productInterest: z.string().trim().max(500).nullable().optional(),
	mainProductCategoryIds: customerMainProductSelectionInput.optional(),
	purchaseIntent: customerPurchaseIntentInput.optional(),
	annualPurchaseBand: customerAnnualPurchaseBandInput.optional(),
	targetMarkets: z.string().trim().max(500).nullable().optional(),
	language: z.string().trim().max(100).nullable().optional(),
	timezone: z.string().trim().max(100).nullable().optional(),
	city: z.string().optional(),
	stateCode: z.string().optional(),
	country: z.string().optional(),
	phone: z.string().optional(),
	email: z.string().optional(),
	linkedinUrl: z.string().optional(),
	ownerId: z.string().nullable().optional(),
	customFields: z
		.record(
			z.string().min(1).max(100),
			z.union([z.string().max(10000), z.number(), z.null()]),
		)
		.optional(),
});

export type CompanyUpdateInput = z.infer<typeof companyUpdateInput>;

export const companyUpdateArgs = z.object({
	id: z.string(),
	data: companyUpdateInput,
});

export const companyIdInput = z.object({ id: z.string() });

export const companyFollowInput = z.object({
	id: z.string().min(1),
	followed: z.boolean(),
});

export const companyBulkFollowInput = z
	.object({
		ids: z.array(z.string().trim().min(1).max(100)).min(1).max(200),
		followed: z.boolean(),
	})
	.strict()
	.refine((input) => new Set(input.ids).size === input.ids.length, {
		message: "客户不能重复选择",
	});

export const companyMergeInput = z
	.object({
		keepId: z.string(),
		mergeId: z.string(),
		fields: z
			.array(
				z
					.object({
						field: z.enum(COMPANY_MERGE_FIELDS),
						source: z.enum(["KEEP", "MERGE"]),
					})
					.strict(),
			)
			.max(COMPANY_MERGE_FIELDS.length)
			.refine(
				(fields) =>
					new Set(fields.map((entry) => entry.field)).size === fields.length,
				{ message: "合并字段不能重复选择" },
			)
			.optional(),
		expected: z
			.object({
				keepUpdatedAt: z.coerce.date(),
				mergeUpdatedAt: z.coerce.date(),
			})
			.strict()
			.optional(),
		addFollowersToPoolGroup: z.boolean().optional(),
	})
	.strict();

export const companyMergeBatchPreviewInput = z
	.object({
		keepId: z.string().min(1).max(100),
		mergeIds: z.array(z.string().min(1).max(100)).min(1).max(99),
	})
	.strict()
	.refine(
		(input) =>
			new Set([input.keepId, ...input.mergeIds]).size ===
			input.mergeIds.length + 1,
		{ message: "客户不能重复选择" },
	);

export const companyMergeBatchInput = z
	.object({
		keepId: z.string().min(1).max(100),
		mergeIds: z.array(z.string().min(1).max(100)).min(1).max(99),
		expected: z
			.array(
				z
					.object({
						companyId: z.string().min(1).max(100),
						updatedAt: z.coerce.date(),
					})
					.strict(),
			)
			.min(2)
			.max(100),
		fields: z
			.array(
				z
					.object({
						field: z.enum(COMPANY_MERGE_FIELDS),
						sourceId: z.string().min(1).max(100),
					})
					.strict(),
			)
			.max(COMPANY_MERGE_FIELDS.length),
		addFollowersToPoolGroup: z.boolean().optional(),
	})
	.strict()
	.superRefine((input, context) => {
		const ids = [input.keepId, ...input.mergeIds];
		if (
			new Set(ids).size !== ids.length ||
			input.expected.length !== ids.length ||
			new Set(input.expected.map((entry) => entry.companyId)).size !==
				ids.length ||
			input.expected.some((entry) => !ids.includes(entry.companyId)) ||
			input.fields.some((entry) => !ids.includes(entry.sourceId)) ||
			new Set(input.fields.map((entry) => entry.field)).size !==
				input.fields.length
		)
			context.addIssue({
				code: "custom",
				message: "客户、版本或字段来源选择无效",
			});
	});

export const setPrimaryContactInput = z.object({
	companyId: z.string(),
	contactId: z.string().nullable(),
});

export const companyOptionsInput = z.object({
	q: z.string().default(""),
});

export const companyLookupInput = z
	.object({
		ids: z
			.array(z.string().trim().min(1).max(100))
			.min(1)
			.max(200)
			.refine((ids) => new Set(ids).size === ids.length, "客户不能重复"),
	})
	.strict();

export type CompanyLookupInput = z.infer<typeof companyLookupInput>;

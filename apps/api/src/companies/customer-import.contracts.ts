import { customerDuplicateConfirmation } from "@crm/db/customer-duplicate-policy";
import { z } from "zod";
import {
	customerFieldSnapshot,
	customFieldColumn,
} from "./customer-field-transfer";
export const customerImportInspectInput = z
	.object({
		csv: z.string().min(1).max(5_000_000).optional(),
		file: z
			.object({
				name: z.string().min(1).max(255),
				base64: z.string().min(1).max(6_666_668),
			})
			.optional(),
	})
	.refine(
		(input) =>
			Number(input.csv !== undefined) + Number(input.file !== undefined) === 1,
		"请选择一个导入文件",
	);

const builtinCustomerImportField = z.enum([
	"name",
	"shortName",
	"customerNumber",
	"address",
	"tagNames",
	"poolGroupName",
	"domain",
	"leadSource",
	"customerType",
	"customerLevel",
	"customerStageName",
	"industry",
	"productInterest",
	"website",
	"country",
	"phone",
	"fax",
	"description",
	"contactFirstName",
	"contactLastName",
	"contactEmail",
	"contactPhone",
	"contactTitle",
	"contactLinkedinUrl",
	"contactTwitterUrl",
	"contactFacebookUrl",
	"contactGender",
	"contactNotes",
]);
export const customerImportField = z.union([
	builtinCustomerImportField,
	customFieldColumn,
]);
export const customerImportInput = customerImportInspectInput.safeExtend({
	poolGroupId: z.string().trim().min(1).max(100).nullable().optional(),
	target: z.enum(["PRIVATE", "PUBLIC"]).optional(),
	mapping: z
		.array(
			z.object({
				column: z.number().int().min(0).max(49),
				field: customerImportField,
			}),
		)
		.min(1)
		.max(50)
		.refine(
			(items) => items.some((item) => item.field === "name"),
			"必须映射客户名称",
		)
		.refine(
			(items) =>
				new Set(items.map((item) => item.field)).size === items.length &&
				new Set(items.map((item) => item.column)).size === items.length,
			"映射列和字段不能重复",
		),
});

export const customerImportStartInput = customerImportInput.safeExtend({
	expectedCustomFieldDefinitions: z
		.array(customerFieldSnapshot)
		.max(1000)
		.optional(),
	expectedOrganizationPoolSelection: z
		.object({
			groupId: z.string().min(1).max(100),
			settingsVersion: z.number().int().positive(),
			groupVersion: z.number().int().positive(),
		})
		.strict()
		.nullable()
		.optional(),
	requestId: z.string().uuid(),
	expectedValidRecordNumbers: z
		.array(z.number().int().min(2))
		.min(1)
		.max(10000)
		.refine(
			(values) => new Set(values).size === values.length,
			"预览记录号不能重复",
		),
});
export const customerImportJobInput = z.object({ jobId: z.string().min(1) });
export const customerImportRemainingPreviewInput = customerImportJobInput
	.extend({
		poolGroupId: z.string().trim().min(1).max(100).nullable().optional(),
	})
	.strict();
export const customerImportRemainingApplyInput =
	customerImportRemainingPreviewInput
		.extend({
			requestId: z.string().uuid(),
			previewToken: z.string().regex(/^[a-f0-9]{64}$/),
			expectedValidRowIds: z
				.array(z.string().min(1).max(100))
				.min(1)
				.max(10000)
				.refine((ids) => new Set(ids).size === ids.length),
		})
		.strict();
export const customerImportPoolGroupsInput = z
	.object({ target: z.enum(["PRIVATE", "PUBLIC"]).optional() })
	.strict();
export const customerImportRunInput = customerImportJobInput.extend({
	duplicateConfirmation: z
		.strictObject({
			rowId: z.string().min(1).max(100),
			confirmation: customerDuplicateConfirmation,
		})
		.optional(),
});
export const customerImportHistoryInput = z.object({
	page: z.number().int().min(1).max(100000).default(1),
	pageSize: z.number().int().min(1).max(100).default(20),
});

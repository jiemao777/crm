import { z } from "zod";
import { CUSTOMER_ANNUAL_PURCHASE_BANDS } from "./customer-fields";
import { parseCustomerTaskExpression } from "./customer-task-expression";

const id = z.string().trim().min(1).max(100);
const version = z.number().int().positive().max(2147483647);
export const customerFollowTaskCondition = z
	.object({
		field: z.enum([
			"customerStageId",
			"customerLevel",
			"website",
			"country",
			"leadSource",
			"customerType",
			"businessTypeId",
			"purchaseIntent",
			"annualPurchaseBand",
			"customerStarRating",
		]),
		operator: z.enum([
			"eq",
			"ne",
			"contains",
			"not_contains",
			"in",
			"not_in",
			"gt",
			"gte",
			"lt",
			"lte",
			"is_empty",
			"is_not_empty",
		]),
		value: id.nullable(),
		values: z
			.array(id)
			.min(1)
			.max(100)
			.refine(
				(values) => new Set(values).size === values.length,
				"集合匹配值不能重复",
			)
			.optional(),
	})
	.strict()
	.superRefine((condition, context) => {
		if (
			condition.field === "customerStarRating" &&
			condition.value !== null &&
			!["1", "2", "3", "4", "5"].includes(condition.value)
		)
			context.addIssue({
				code: "custom",
				path: ["value"],
				message: "客户星级须为1至5星",
			});
		if (
			["gt", "gte", "lt", "lte"].includes(condition.operator) &&
			(condition.field !== "customerStarRating" || condition.value === null)
		)
			context.addIssue({
				code: "custom",
				path: ["operator"],
				message: "大小比较仅支持客户星级且必须选择星级",
			});
		const enumValues =
			condition.field === "purchaseIntent"
				? ["UNKNOWN", "LOW", "MEDIUM", "HIGH"]
				: condition.field === "annualPurchaseBand"
					? [...CUSTOMER_ANNUAL_PURCHASE_BANDS]
					: condition.field === "customerType"
						? ["LEAD", "BUYER", "DISTRIBUTOR", "AGENT", "CUSTOMER"]
						: null;
		if (
			enumValues &&
			((condition.value !== null && !enumValues.includes(condition.value)) ||
				condition.values?.some((value) => !enumValues.includes(value)))
		)
			context.addIssue({
				code: "custom",
				path: ["value"],
				message: "请选择有效字段选项",
			});
		if (
			condition.field === "customerType" &&
			(condition.operator === "eq" || condition.operator === "ne") &&
			condition.value === null
		)
			context.addIssue({
				code: "custom",
				path: ["value"],
				message: "请选择有效客户类型",
			});
		const collection =
			condition.operator === "in" || condition.operator === "not_in";
		if (
			collection
				? ![
						"country",
						"leadSource",
						"purchaseIntent",
						"annualPurchaseBand",
						"customerType",
						"businessTypeId",
					].includes(condition.field) ||
					condition.value !== null ||
					!condition.values
				: condition.values !== undefined
		)
			context.addIssue({
				code: "custom",
				path: ["values"],
				message: "该字段不支持集合匹配或缺少独立匹配值列表",
			});
		if (
			(condition.operator === "contains" ||
				condition.operator === "not_contains") &&
			(condition.field !== "website" || condition.value === null)
		)
			context.addIssue({
				code: "custom",
				path: ["operator"],
				message: "包含条件仅支持网站且必须填写匹配值",
			});
		if (
			(condition.operator === "is_empty" ||
				condition.operator === "is_not_empty") &&
			condition.value !== null
		)
			context.addIssue({
				code: "custom",
				path: ["value"],
				message: "空值条件不能包含匹配值",
			});
	});

const conditions = z.array(customerFollowTaskCondition).min(1).max(128);
export const customerFollowTaskTarget = z.discriminatedUnion("mode", [
	z.object({ mode: z.literal("ALL") }).strict(),
	z.object({ mode: z.literal("AND"), conditions }).strict(),
	z.object({ mode: z.literal("OR"), conditions }).strict(),
	z
		.object({
			mode: z.literal("CUSTOM"),
			conditions,
			expression: z.string().trim().min(1).max(2000),
		})
		.strict()
		.superRefine((input, context) => {
			try {
				parseCustomerTaskExpression(input.expression, input.conditions.length);
			} catch (error) {
				context.addIssue({
					code: "custom",
					path: ["expression"],
					message:
						error instanceof Error ? error.message : "任务条件表达式无效",
				});
			}
		}),
]);

const rule = {
	name: z.string().trim().min(1).max(500),
	description: z.string().trim().max(10000),
	enabled: z.boolean(),
	taskType: z.literal("FOLLOW_CUSTOMER"),
	executors: z.discriminatedUnion("mode", [
		z
			.object({
				mode: z.literal("ROLE"),
				roleIds: z
					.array(id)
					.min(1)
					.max(1000)
					.refine(
						(ids) => new Set(ids).size === ids.length,
						"执行人角色不能重复",
					),
			})
			.strict(),
		z
			.object({
				mode: z.literal("MEMBER"),
				memberIds: z
					.array(id)
					.min(1)
					.max(1000)
					.refine(
						(ids) => new Set(ids).size === ids.length,
						"执行人同事不能重复",
					),
			})
			.strict(),
	]),
	target: customerFollowTaskTarget,
	days: z.number().int().positive().max(2147483647),
	reminderDays: z.number().int().nonnegative().max(2147483647),
};

export const customerTaskExecutors = rule.executors;

export const customerFollowTaskRuleSaveInput = z.discriminatedUnion("mode", [
	z.object({ mode: z.literal("create"), ...rule }).strict(),
	z.object({ mode: z.literal("update"), id, version, ...rule }).strict(),
]);

export const customerFollowTaskRuleDeleteInput = z
	.object({ id, version })
	.strict();
export const customerFollowTaskRuleListInput = z
	.object({
		q: z.string().trim().max(500).default(""),
		page: z.number().int().min(1).max(100000).default(1),
		pageSize: z.number().int().min(1).max(200).default(50),
	})
	.strict();

export const customerFollowTaskListInput = z
	.object({
		q: z.string().trim().max(500).default(""),
		status: z.enum(["PENDING", "COMPLETED", "CANCELED"]).optional(),
		page: z.number().int().min(1).max(100000).default(1),
		pageSize: z.number().int().min(1).max(200).default(50),
	})
	.strict();

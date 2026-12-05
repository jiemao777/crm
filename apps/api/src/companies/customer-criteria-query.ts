import type { Prisma } from "@crm/db";
import {
	type CustomerCriteriaFieldId,
	customerCriteriaFieldKind,
	isCustomerCriteriaField,
} from "@crm/db/customer-criteria-fields";
import { BadRequestException } from "@nestjs/common";
import type { CustomerCriteria } from "./customer-criteria";
import { compileCustomerCriteria } from "./customer-criteria";

type Condition = Extract<CustomerCriteria, { kind: "condition" }>;
type Where = Prisma.CompanyWhereInput;
type TagRelation = NonNullable<Prisma.CustomerTagAssignmentWhereInput["tag"]>;
type Context = {
	userId?: string;
	tagWhere?: (condition: Condition) => TagRelation;
};

const TEXT_MODE = "insensitive" as const;

export function customerCriteriaWhere(
	input: unknown,
	context: Context = {},
): Where {
	return compileCustomerCriteria<Where>(input, (condition) =>
		resolveCondition(condition, context),
	);
}

function resolveCondition(condition: Condition, context: Context): Where {
	if (!isCustomerCriteriaField(condition.field))
		throw new BadRequestException(`客群字段尚未支持：${condition.field}`);
	const field = condition.field;
	const kind = customerCriteriaFieldKind(field);
	if (kind === "date") return dateCondition(field, condition);
	if (kind === "boolean") return booleanCondition(field, condition, context);
	if (field === "tag") return tagCondition(condition, context);
	if (field === "country") return countryCondition(condition);
	if (field === "source") return sourceCondition(condition);
	if (field === "name" || field === "email")
		return textCondition(field, condition);
	if (field === "rating") return ratingCondition(condition);
	if (field === "group") return groupCondition(condition);
	if (field === "customerStage") return stageCondition(condition);
	const value = condition.value ?? "";
	return condition.operator === "is_null"
		? { [field]: null }
		: { [field]: { not: null } };
}

function textMode() {
	return TEXT_MODE;
}

function containsText(value: string) {
	return { contains: value, mode: textMode() };
}

function textCondition(field: "name" | "email", condition: Condition): Where {
	if (field === "name") return nameCondition(condition);
	return emailCondition(condition);
}

function nameCondition(condition: Condition): Where {
	const raw = condition.value?.trim() ?? "";
	if (condition.operator === "contains") {
		const tokens = raw.split(/\s+/).filter(Boolean);
		return tokens.length > 1
			? { AND: tokens.map((token) => ({ name: containsText(token) })) }
			: { name: containsText(raw) };
	}
	if (condition.operator === "not_contains")
		return { NOT: { name: containsText(raw) } };
	if (condition.operator === "equals")
		return { name: { equals: raw, mode: textMode() } };
	return { NOT: { name: { equals: raw, mode: textMode() } } };
}

function emailCondition(condition: Condition): Where {
	const raw = condition.value?.trim() ?? "";
	const companyEmail = containsText(raw);
	const contactEmail = { contacts: { some: { email: companyEmail } } };
	switch (condition.operator) {
		case "contains":
			return { OR: [{ email: companyEmail }, contactEmail] };
		case "not_contains":
			return {
				AND: [
					{ OR: [{ email: null }, { NOT: { email: companyEmail } }] },
					{ contacts: { none: { email: companyEmail } } },
				],
			};
		case "equals":
			return {
				OR: [
					{ email: { equals: raw, mode: textMode() } },
					{ contacts: { some: { email: { equals: raw, mode: textMode() } } } },
				],
			};
		case "not_equals":
			return {
				AND: [
					{
						OR: [
							{ email: null },
							{ NOT: { email: { equals: raw, mode: textMode() } } },
						],
					},
					{
						contacts: {
							none: { email: { equals: raw, mode: textMode() } },
						},
					},
				],
			};
		case "is_null":
			return { email: null, contacts: { none: { email: { not: null } } } };
		default:
			return {
				OR: [
					{ email: { not: null } },
					{ contacts: { some: { email: { not: null } } } },
				],
			};
	}
}

function tagCondition(condition: Condition, context: Context): Where {
	const tag = context.tagWhere?.(condition) ?? {};
	const values = condition.values ?? [];
	if (condition.operator === "has_any")
		return { customerTags: { some: { tagId: { in: values }, tag } } };
	if (condition.operator === "none_of")
		return { customerTags: { none: { tagId: { in: values }, tag } } };
	return {
		AND: values.map((tagId) => ({ customerTags: { some: { tagId, tag } } })),
	};
}

function groupCondition(condition: Condition): Where {
	const values = condition.values ?? [];
	switch (condition.operator) {
		case "equals":
			return { customerGroups: { some: { groupId: condition.value } } };
		case "not_equals":
			return { customerGroups: { none: { groupId: condition.value } } };
		case "in":
			return { customerGroups: { some: { groupId: { in: values } } } };
		case "not_in":
			return { customerGroups: { none: { groupId: { in: values } } } };
		case "is_null":
			return { customerGroups: { none: {} } };
		default:
			return { customerGroups: { some: {} } };
	}
}

function stageCondition(condition: Condition): Where {
	const values = condition.values ?? [];
	switch (condition.operator) {
		case "equals":
			return { customerStageId: condition.value };
		case "not_equals":
			return {
				OR: [
					{ customerStageId: null },
					{ customerStageId: { not: condition.value } },
				],
			};
		case "in":
			return { customerStageId: { in: values } };
		case "not_in":
			return {
				OR: [{ customerStageId: null }, { customerStageId: { notIn: values } }],
			};
		case "is_null":
			return { customerStageId: null };
		default:
			return { customerStageId: { not: null } };
	}
}

function ratingCondition(condition: Condition): Where {
	const unassigned = (condition.value ?? "").toLowerCase() === "unassigned";
	const numeric = Number(condition.value);
	const value = unassigned ? null : Number.isFinite(numeric) ? numeric : null;
	switch (condition.operator) {
		case "equals":
			return { customerStarRating: value };
		case "not_equals":
			return value === null
				? { customerStarRating: { not: null } }
				: {
						OR: [
							{ customerStarRating: null },
							{ customerStarRating: { not: value } },
						],
					};
		default:
			return condition.operator === "is_null"
				? { customerStarRating: null }
				: { customerStarRating: { not: null } };
	}
}

function countryCondition(condition: Condition): Where {
	if (condition.operator === "is_null") return { country: null };
	if (condition.operator === "not_null") return { country: { not: null } };
	const values =
		condition.operator === "in"
			? (condition.values ?? [])
			: [condition.value ?? ""].filter(Boolean);
	const matches = values.flatMap((value) => [
		{ country: { equals: value, mode: textMode() } },
		{ countryCode: { equals: value, mode: textMode() } },
	]);
	return { OR: matches };
}

function sourceCondition(condition: Condition): Where {
	const value = condition.value as Prisma.CompanyWhereInput["source"];
	if (condition.operator === "equals") return { source: value };
	return { source: { not: value } };
}

function booleanCondition(
	field: CustomerCriteriaFieldId,
	condition: Condition,
	context: Context,
): Where {
	if (field !== "following")
		throw new BadRequestException(`客群字段尚未支持：${field}`);
	if (!context.userId)
		throw new BadRequestException("关注状态条件需要当前用户身份");
	return condition.operator === "is_true"
		? { customerFollows: { some: { userId: context.userId } } }
		: { customerFollows: { none: { userId: context.userId } } };
}

function dateCondition(
	field: CustomerCriteriaFieldId,
	condition: Condition,
): Where {
	const from = condition.from ? parseDate(condition.from) : null;
	const to = condition.to ? parseDate(condition.to) : null;
	const where: Record<string, unknown> = {};
	if (condition.operator === "before") where[field] = { lt: from };
	else if (condition.operator === "after") where[field] = { gt: from };
	else if (condition.operator === "between")
		where[field] = { gte: from, lte: to };
	else if (condition.operator === "is_null") where[field] = null;
	else where[field] = { not: null };
	return where as Where;
}

function parseDate(value: string): Date {
	const date = new Date(value);
	if (Number.isNaN(date.getTime()))
		throw new BadRequestException(`日期格式无效：${value}`);
	return date;
}

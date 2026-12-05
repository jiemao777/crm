export const CUSTOMER_CRITERIA_OPERATORS = [
	"contains",
	"not_contains",
	"equals",
	"not_equals",
	"in",
	"not_in",
	"has_any",
	"has_all",
	"none_of",
	"before",
	"after",
	"between",
	"is_null",
	"not_null",
	"is_true",
	"is_false",
] as const;

export type CustomerCriteriaOperator =
	(typeof CUSTOMER_CRITERIA_OPERATORS)[number];

export const CUSTOMER_CRITERIA_FIELD_IDS = [
	"name",
	"email",
	"tag",
	"group",
	"rating",
	"customerStage",
	"country",
	"source",
	"lastActivityAt",
	"createdAt",
	"poolEnteredAt",
	"following",
	"industry",
	"leadSource",
	"timezone",
	"website",
	"phone",
	"description",
	"customerLevel",
	"productInterest",
] as const;

export type CustomerCriteriaFieldId =
	(typeof CUSTOMER_CRITERIA_FIELD_IDS)[number];

export type CustomerCriteriaFieldKind =
	| "text"
	| "tags"
	| "select"
	| "number"
	| "country"
	| "source"
	| "date"
	| "boolean";

const EMPTY_OPERATORS = ["is_null", "not_null"] as const;

const FIELD_KINDS: Record<
	CustomerCriteriaFieldKind,
	readonly CustomerCriteriaOperator[]
> = {
	text: [
		"contains",
		"not_contains",
		"equals",
		"not_equals",
		"is_null",
		"not_null",
	],
	tags: ["has_any", "has_all", "none_of"],
	select: ["equals", "not_equals", "in", "not_in", "is_null", "not_null"],
	number: ["equals", "not_equals", "is_null", "not_null"],
	country: ["equals", "in", "is_null", "not_null"],
	source: ["equals", "not_equals"],
	date: ["before", "after", "between", "is_null", "not_null"],
	boolean: ["is_true", "is_false"],
};

export const CUSTOMER_CRITERIA_FIELD_KINDS: Record<
	CustomerCriteriaFieldId,
	CustomerCriteriaFieldKind
> = {
	name: "text",
	email: "text",
	tag: "tags",
	group: "select",
	rating: "number",
	customerStage: "select",
	country: "country",
	source: "source",
	lastActivityAt: "date",
	createdAt: "date",
	poolEnteredAt: "date",
	following: "boolean",
	industry: "text",
	leadSource: "text",
	timezone: "text",
	website: "text",
	phone: "text",
	description: "text",
	customerLevel: "text",
	productInterest: "text",
};

const LEGACY_NULLABLE_FIELDS = new Set<CustomerCriteriaFieldId>([
	"industry",
	"leadSource",
	"timezone",
	"website",
	"phone",
	"description",
	"customerLevel",
	"productInterest",
]);

const REQUIRED_FIELDS = new Set<CustomerCriteriaFieldId>(["name"]);

export const ADVANCED_CUSTOMER_CRITERIA_FIELDS: readonly CustomerCriteriaFieldId[] =
	[
		"name",
		"email",
		"tag",
		"group",
		"rating",
		"customerStage",
		"country",
		"source",
		"lastActivityAt",
		"createdAt",
		"poolEnteredAt",
		"following",
	];

export function isCustomerCriteriaField(
	value: string,
): value is CustomerCriteriaFieldId {
	return (CUSTOMER_CRITERIA_FIELD_IDS as readonly string[]).includes(value);
}

export function customerCriteriaOperators(
	field: string,
): readonly CustomerCriteriaOperator[] | null {
	if (!isCustomerCriteriaField(field)) return null;
	if (LEGACY_NULLABLE_FIELDS.has(field)) return EMPTY_OPERATORS;
	const operators = FIELD_KINDS[CUSTOMER_CRITERIA_FIELD_KINDS[field]];
	return REQUIRED_FIELDS.has(field)
		? operators.filter(
				(operator) => operator !== "is_null" && operator !== "not_null",
			)
		: operators;
}

export function customerCriteriaFieldKind(
	field: CustomerCriteriaFieldId,
): CustomerCriteriaFieldKind {
	return CUSTOMER_CRITERIA_FIELD_KINDS[field];
}

export function isCustomerCriteriaOperator(
	value: string,
): value is CustomerCriteriaOperator {
	return (CUSTOMER_CRITERIA_OPERATORS as readonly string[]).includes(value);
}

export function customerCriteriaNeedsValue(
	operator: CustomerCriteriaOperator,
): boolean {
	return ["contains", "not_contains", "equals", "not_equals"].includes(
		operator,
	);
}

export function customerCriteriaNeedsValues(
	operator: CustomerCriteriaOperator,
): boolean {
	return ["in", "not_in", "has_any", "has_all", "none_of"].includes(operator);
}

export function customerCriteriaNeedsRange(
	operator: CustomerCriteriaOperator,
): boolean {
	return (
		operator === "before" || operator === "after" || operator === "between"
	);
}

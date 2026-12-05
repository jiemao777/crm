import type {
	CustomerFilterCondition,
	CustomerFilterGroup,
} from "@crm/ui/components/customer-filter-advanced";

const NO_FILTER = "all";

const OPERATOR_KEYS = new Set([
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
]);

function isCondition(value: unknown): value is CustomerFilterCondition {
	if (!value || typeof value !== "object") return false;
	const entry = value as Record<string, unknown>;
	return (
		typeof entry.field === "string" &&
		entry.field.length > 0 &&
		typeof entry.operator === "string" &&
		OPERATOR_KEYS.has(entry.operator)
	);
}

export function parseCustomerFilterCriteria(
	value: string | undefined,
): CustomerFilterGroup | null {
	if (!value || value === NO_FILTER) return null;
	try {
		const parsed = JSON.parse(value) as Partial<CustomerFilterGroup>;
		const conditions = Array.isArray(parsed.conditions)
			? parsed.conditions.filter(isCondition)
			: [];
		if (conditions.length === 0) return null;
		return {
			conjunction: parsed.conjunction === "or" ? "or" : "and",
			conditions: conditions.slice(0, 32).map((condition) => ({
				field: condition.field,
				operator: condition.operator,
				...(condition.value ? { value: condition.value } : {}),
				...(condition.values?.length ? { values: condition.values } : {}),
				...(condition.from ? { from: condition.from } : {}),
				...(condition.to ? { to: condition.to } : {}),
			})),
		};
	} catch {
		return null;
	}
}

export function serializeCustomerFilterCriteria(
	group: CustomerFilterGroup | null,
): string {
	if (!group || group.conditions.length === 0) return NO_FILTER;
	return JSON.stringify({
		conjunction: group.conjunction,
		conditions: group.conditions,
	});
}

const NEEDS_VALUE = new Set([
	"contains",
	"not_contains",
	"equals",
	"not_equals",
]);
const NEEDS_VALUES = new Set(["in", "not_in", "has_any", "has_all", "none_of"]);
const NEEDS_RANGE = new Set(["before", "after", "between"]);

function isCompleteCondition(condition: CustomerFilterCondition): boolean {
	if (NEEDS_VALUE.has(condition.operator))
		return Boolean(condition.value?.trim());
	if (NEEDS_VALUES.has(condition.operator))
		return (condition.values?.length ?? 0) > 0;
	if (NEEDS_RANGE.has(condition.operator))
		return (
			Boolean(condition.from) &&
			(condition.operator !== "between" || Boolean(condition.to))
		);
	return true;
}

export function customerFilterApiCriteria(group: CustomerFilterGroup | null) {
	if (!group) return undefined;
	const conditions = group.conditions.filter(isCompleteCondition);
	if (conditions.length === 0) return undefined;
	return {
		kind: "group" as const,
		conjunction: group.conjunction,
		children: conditions.map((condition) => ({
			kind: "condition" as const,
			field: condition.field,
			operator: condition.operator as never,
			...(condition.value ? { value: condition.value } : {}),
			...(condition.values?.length ? { values: condition.values } : {}),
			...(condition.from ? { from: condition.from } : {}),
			...(condition.to ? { to: condition.to } : {}),
		})),
	};
}

export function customerFilterConditionCount(
	value: string | undefined,
): number {
	return parseCustomerFilterCriteria(value)?.conditions.length ?? 0;
}

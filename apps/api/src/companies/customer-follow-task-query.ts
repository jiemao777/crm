import type { Prisma } from "@crm/db";
import { customerFollowTaskTarget } from "./customer-follow-task.contracts";
import {
	compileCustomerTaskExpression,
	parseCustomerTaskExpression,
} from "./customer-task-expression";

export function customerFollowTaskTargetWhere(
	raw: unknown,
): Prisma.CompanyWhereInput {
	const target = customerFollowTaskTarget.parse(raw);
	if (target.mode === "ALL") return {};
	const clauses: Prisma.CompanyWhereInput[] = target.conditions.map(
		(condition) => {
			if (
				condition.field === "customerType" &&
				(condition.operator === "is_empty" ||
					condition.operator === "is_not_empty")
			)
				return condition.operator === "is_empty" ? { id: { in: [] } } : {};
			if (
				condition.operator === "gt" ||
				condition.operator === "gte" ||
				condition.operator === "lt" ||
				condition.operator === "lte"
			)
				return {
					customerStarRating: { [condition.operator]: Number(condition.value) },
				};
			if (condition.operator === "in" || condition.operator === "not_in") {
				const collection: Prisma.CompanyWhereInput = {
					[condition.field]: { in: condition.values ?? [] },
				};
				return condition.operator === "in" ? collection : { NOT: collection };
			}
			if (
				condition.operator === "contains" ||
				condition.operator === "not_contains"
			) {
				const contains: Prisma.CompanyWhereInput = {
					website: { contains: condition.value ?? "" },
				};
				return condition.operator === "contains" ? contains : { NOT: contains };
			}
			const exact: Prisma.CompanyWhereInput = {
				[condition.field]:
					condition.field === "customerStarRating" && condition.value !== null
						? Number(condition.value)
						: condition.value,
			};
			return condition.operator === "eq" || condition.operator === "is_empty"
				? exact
				: { NOT: exact };
		},
	);
	if (target.mode === "AND") return { AND: clauses };
	if (target.mode === "OR") return { OR: clauses };
	return compileCustomerTaskExpression(
		parseCustomerTaskExpression(target.expression, clauses.length),
		clauses,
	);
}

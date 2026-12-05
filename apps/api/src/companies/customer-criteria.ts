import {
	CUSTOMER_CRITERIA_OPERATORS,
	type CustomerCriteriaOperator,
	customerCriteriaNeedsRange,
	customerCriteriaNeedsValue,
	customerCriteriaNeedsValues,
	customerCriteriaOperators,
} from "@crm/db/customer-criteria-fields";
import { z } from "zod";

export type CustomerCriteria =
	| {
			kind: "condition";
			field: string;
			operator: CustomerCriteriaOperator;
			value?: string;
			values?: string[];
			from?: string;
			to?: string;
	  }
	| { kind: "group"; conjunction: "and" | "or"; children: CustomerCriteria[] };

const text = z.string().trim().min(1).max(200);

const condition = z
	.object({
		kind: z.literal("condition"),
		field: z.string().trim().min(1).max(100),
		operator: z.enum(CUSTOMER_CRITERIA_OPERATORS),
		value: text.optional(),
		values: z.array(text).min(1).max(50).optional(),
		from: z.string().trim().min(4).max(40).optional(),
		to: z.string().trim().min(4).max(40).optional(),
	})
	.strict()
	.superRefine((entry, context) => {
		const allowed = customerCriteriaOperators(entry.field);
		if (!allowed) return;
		if (!allowed.includes(entry.operator)) {
			context.addIssue({
				code: "custom",
				path: ["operator"],
				message: `该字段不支持此操作符：${entry.operator}`,
			});
			return;
		}
		if (customerCriteriaNeedsValue(entry.operator) && !entry.value) {
			context.addIssue({
				code: "custom",
				path: ["value"],
				message: "条件值不能为空",
			});
		}
		if (
			customerCriteriaNeedsValues(entry.operator) &&
			!(entry.values?.length ?? 0)
		) {
			context.addIssue({
				code: "custom",
				path: ["values"],
				message: "至少需要选择一个值",
			});
		}
		if (customerCriteriaNeedsRange(entry.operator)) {
			if (!entry.from) {
				context.addIssue({
					code: "custom",
					path: ["from"],
					message: "需要开始时间",
				});
			}
			if (entry.operator === "between") {
				if (!entry.to) {
					context.addIssue({
						code: "custom",
						path: ["to"],
						message: "需要结束时间",
					});
				} else if (entry.from && entry.to < entry.from) {
					context.addIssue({
						code: "custom",
						path: ["to"],
						message: "结束时间不能早于开始时间",
					});
				}
			}
		}
	});

const tree: z.ZodType<CustomerCriteria> = z.lazy(() =>
	z.discriminatedUnion("kind", [
		condition,
		z
			.object({
				kind: z.literal("group"),
				conjunction: z.enum(["and", "or"]),
				children: z.array(tree).min(1).max(32),
			})
			.strict(),
	]),
);

export const customerCriteria = z
	.unknown()
	.superRefine((value, context) => {
		const pending = [{ value, depth: 0 }];
		const seen = new Set<object>();
		let count = 0;
		while (pending.length) {
			const next = pending.pop();
			if (!next) break;
			count += 1;
			if (count > 128 || next.depth > 8) {
				context.addIssue({ code: "custom", message: "客群条件最多128项、8层" });
				return;
			}
			if (!next.value || typeof next.value !== "object") continue;
			if (seen.has(next.value)) {
				context.addIssue({ code: "custom", message: "客群条件不能循环引用" });
				return;
			}
			seen.add(next.value);
			if ("children" in next.value && Array.isArray(next.value.children)) {
				if (next.value.children.length > 32) {
					context.addIssue({ code: "custom", message: "每个条件组最多32项" });
					return;
				}
				for (const child of next.value.children)
					pending.push({ value: child, depth: next.depth + 1 });
			}
		}
	})
	.pipe(tree);

export type CustomerCriteriaQuery<T> =
	| T
	| { AND: CustomerCriteriaQuery<T>[] }
	| { OR: CustomerCriteriaQuery<T>[] };

export function compileCustomerCriteria<T>(
	input: unknown,
	resolve: (condition: Extract<CustomerCriteria, { kind: "condition" }>) => T,
): CustomerCriteriaQuery<T> {
	const parsed = customerCriteria.parse(input);
	const visit = (node: CustomerCriteria): CustomerCriteriaQuery<T> => {
		if (node.kind === "condition") return resolve(node);
		const children = node.children.map(visit);
		return node.conjunction === "and" ? { AND: children } : { OR: children };
	};
	return visit(parsed);
}

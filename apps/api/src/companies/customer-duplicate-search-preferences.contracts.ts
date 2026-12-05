import { z } from "zod";

export const customerDuplicateSearchColumns = [
	"number",
	"stage",
	"name",
	"shortName",
	"contactName",
	"email",
	"phone",
	"source",
	"country",
	"owner",
	"previousOwner",
	"createdAt",
	"social",
] as const;

const legacyColumns = [
	"number",
	"stage",
	"name",
	"shortName",
	"country",
	"owner",
	"source",
	"createdAt",
] as const;

export function normalizeCustomerDuplicateSearchPreference(value: {
	columnOrder: string[];
	visibleColumns: string[];
}) {
	const contactColumns = customerDuplicateSearchColumns.filter(
		(id) => id !== "previousOwner",
	);
	if (
		value.columnOrder.length === contactColumns.length &&
		value.columnOrder[0] === "number" &&
		new Set(value.columnOrder).size === contactColumns.length &&
		value.columnOrder.every((id) =>
			contactColumns.some((column) => column === id),
		) &&
		value.visibleColumns.includes("number") &&
		new Set(value.visibleColumns).size === value.visibleColumns.length &&
		value.visibleColumns.every((id) =>
			contactColumns.some((column) => column === id),
		)
	)
		return customerDuplicateSearchPreference.parse({
			...value,
			columnOrder: [...value.columnOrder, "previousOwner"],
		});
	if (
		value.columnOrder.length === legacyColumns.length &&
		value.columnOrder[0] === "number" &&
		new Set(value.columnOrder).size === legacyColumns.length &&
		value.columnOrder.every((id) =>
			legacyColumns.some((column) => column === id),
		) &&
		value.visibleColumns.includes("number") &&
		new Set(value.visibleColumns).size === value.visibleColumns.length &&
		value.visibleColumns.every((id) =>
			legacyColumns.some((column) => column === id),
		)
	)
		return customerDuplicateSearchPreference.parse({
			...value,
			columnOrder: [
				...value.columnOrder,
				...customerDuplicateSearchColumns.filter(
					(id) => !value.columnOrder.includes(id),
				),
			],
		});
	return customerDuplicateSearchPreference.parse(value);
}

const column = z.enum(customerDuplicateSearchColumns);
export const customerDuplicateSearchPreference = z
	.object({
		columnOrder: z.array(column).length(customerDuplicateSearchColumns.length),
		visibleColumns: z
			.array(column)
			.min(1)
			.max(customerDuplicateSearchColumns.length),
	})
	.strict()
	.refine(
		(value) =>
			value.columnOrder[0] === "number" &&
			new Set(value.columnOrder).size ===
				customerDuplicateSearchColumns.length &&
			value.visibleColumns.includes("number") &&
			new Set(value.visibleColumns).size === value.visibleColumns.length,
		"列设置必须包含固定编号，且不能有重复字段",
	);

export const customerDuplicateSearchPreferenceInput = z
	.object({
		columnOrder: z.array(column),
		visibleColumns: z.array(column),
		version: z.number().int().positive().nullable(),
	})
	.strict()
	.superRefine((value, context) => {
		const parsed = customerDuplicateSearchPreference.safeParse({
			columnOrder: value.columnOrder,
			visibleColumns: value.visibleColumns,
		});
		if (!parsed.success)
			context.addIssue({ code: "custom", message: "无效的查重列设置" });
	});

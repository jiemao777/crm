export type CustomerFieldDefinitionRow = {
	id: string;
	name: string;
	type: "TEXT" | "NUMBER" | "DATE";
	required: boolean;
};

export type CustomerFieldValue = string | number | null;

export class CustomerFieldValueError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "CustomerFieldValueError";
	}
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function blank(value: CustomerFieldValue | undefined): boolean {
	return value === undefined || value === null || value === "";
}

function normaliseValue(
	definition: CustomerFieldDefinitionRow,
	value: CustomerFieldValue | undefined,
): CustomerFieldValue {
	if (blank(value)) return null;
	if (definition.type === "TEXT") {
		const text = String(value).trim();
		if (text.length > 10000)
			throw new CustomerFieldValueError(
				`「${definition.name}」最多 10000 个字符`,
			);
		return text;
	}
	if (definition.type === "NUMBER") {
		const parsed = typeof value === "number" ? value : Number(value);
		if (!Number.isFinite(parsed))
			throw new CustomerFieldValueError(`「${definition.name}」需要一个数字`);
		return parsed;
	}
	const text = String(value).trim();
	if (
		!DATE_PATTERN.test(text) ||
		Number.isNaN(Date.parse(`${text}T00:00:00Z`)) ||
		new Date(`${text}T00:00:00Z`).toISOString().slice(0, 10) !== text
	)
		throw new CustomerFieldValueError(`「${definition.name}」需要一个日期`);
	return text;
}

export function validateCustomFieldValues(
	definitions: readonly CustomerFieldDefinitionRow[],
	values: Record<string, CustomerFieldValue>,
): Record<string, CustomerFieldValue> {
	const byId = new Map(
		definitions.map((definition) => [definition.id, definition]),
	);
	for (const key of Object.keys(values))
		if (!byId.has(key)) throw new CustomerFieldValueError("未知字段");
	const next: Record<string, CustomerFieldValue> = {};
	for (const definition of definitions) {
		if (!(definition.id in values)) continue;
		next[definition.id] = normaliseValue(definition, values[definition.id]);
	}
	return next;
}

export function assertRequiredCustomFieldValues(
	definitions: readonly CustomerFieldDefinitionRow[],
	values: Record<string, CustomerFieldValue>,
) {
	for (const definition of definitions) {
		if (!definition.required) continue;
		if (blank(values[definition.id]))
			throw new CustomerFieldValueError(`「${definition.name}」为必填`);
	}
}

export function mergeCustomFieldValues(
	existing: unknown,
	values: Record<string, CustomerFieldValue>,
): Record<string, CustomerFieldValue> {
	const base =
		existing && typeof existing === "object" && !Array.isArray(existing)
			? (existing as Record<string, CustomerFieldValue>)
			: {};
	return { ...base, ...values };
}

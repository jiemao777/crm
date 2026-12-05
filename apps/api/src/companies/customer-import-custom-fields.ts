import { BadRequestException } from "@nestjs/common";
import type { CustomerFieldSnapshot } from "./customer-field-transfer";
import {
	assertRequiredCustomFieldValues,
	CustomerFieldValueError,
	validateCustomFieldValues,
} from "./customer-field-values";

export function importCustomFieldValues(
	fields: CustomerFieldSnapshot[],
	values: Record<string, string | number | null>,
) {
	for (const field of fields) {
		const value = values[field.id];
		if (
			field.type === "TEXT" &&
			typeof value === "string" &&
			value.trim().length > 500
		)
			throw new CustomerFieldValueError(`「${field.name}」最多 500 个字符`);
	}
	const parsed = validateCustomFieldValues(fields, values);
	assertRequiredCustomFieldValues(fields, parsed);
	return parsed;
}

export function assertImportFieldSnapshot(
	current: CustomerFieldSnapshot[],
	expected: CustomerFieldSnapshot[] | undefined,
) {
	if (JSON.stringify(current) !== JSON.stringify(expected ?? []))
		throw new BadRequestException("自定义字段配置已变化，请重新预览导入");
}

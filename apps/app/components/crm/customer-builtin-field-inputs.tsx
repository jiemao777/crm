"use client";

import { COMPANY_FIELD_CATALOG } from "@crm/db/customer-field-access";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { useId } from "react";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";
import { useCustomerFields } from "@/lib/use-customer-fields";

export function RequiredBuiltinInputs<T extends string>({
	fields,
	prefix = "",
	values,
	onChange,
}: {
	fields: readonly T[];
	prefix?: string;
	values: Partial<Record<T, string>>;
	onChange: (key: T, value: string) => void;
}) {
	const { language } = useLanguage();
	const fieldPolicy = useCustomerFields();
	const id = useId();
	return fields.map((key) => {
		const qualified = `${prefix}${key}`;
		const field = COMPANY_FIELD_CATALOG.find(([entry]) => entry === qualified);
		if (
			!field ||
			!fieldPolicy.required(qualified) ||
			!fieldPolicy.can(qualified, "create")
		)
			return null;
		const input = `${id}-${key}`;
		return (
			<Field key={key}>
				<FieldLabel htmlFor={input}>
					{localizeUiText(language, field[1], field[2])} *
				</FieldLabel>
				<Input
					id={input}
					value={values[key] ?? ""}
					onChange={(event) => onChange(key, event.target.value)}
				/>
			</Field>
		);
	});
}

export function BuiltinFieldNotice({
	fields,
	editing = false,
}: {
	fields: ReadonlyArray<readonly [string, string, string]>;
	editing?: boolean;
}) {
	const { language } = useLanguage();
	if (!fields.length) return null;
	const names = fields
		.map(([, zh, en]) => localizeUiText(language, zh, en))
		.join(language === "en" ? ", " : "、");
	const label = editing
		? localizeUiText(
				language,
				"历史记录缺少当前必填项",
				"Current required fields missing from this record",
			)
		: localizeUiText(language, "请填写必填字段", "Fill in required fields");
	return (
		<p role="status" className="text-muted-foreground text-sm">
			{label} · {names}
		</p>
	);
}

import { PdfFieldSelect } from "@crm/ui/components/pdf-field-frame";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
	FieldLegend,
	FieldSet,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { RadioGroup, RadioGroupItem } from "@crm/ui/components/radio-group";
import { Textarea } from "@crm/ui/components/textarea";
import { useId } from "react";
import { useLanguage } from "@/lib/i18n";
import { fieldLimit, fieldValue } from "./pdf-field-state";
import type { FormField, FormFields, FormValues } from "./phase-four-client";

function fieldControlId(name: string, page: number) {
	return JSON.stringify(["pdf-field", page, name]);
}

export function focusField(field: FormField, page: number) {
	const id = fieldControlId(field.name, page);
	const target =
		document.getElementById(id + "-label") ?? document.getElementById(id);
	const radio =
		target?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') ??
		target?.querySelector<HTMLElement>('[role="radio"]');
	(radio ?? target)?.focus();
}

function FieldControl({
	field,
	page,
	value,
	onChange,
	onChoose,
}: {
	field: FormField;
	page: number;
	value: FormField["value"] | undefined;
	onChange: (value: FormValues[string]) => void;
	onChoose: () => void;
}) {
	const { t } = useLanguage();
	const id = fieldControlId(field.name, page);
	const readOnly =
		field.readOnly || field.type === "signature" || field.type === "button";
	const label = [
		field.name,
		field.required && t("pdfEditor.required"),
		readOnly && t("pdfEditor.readOnly"),
	]
		.filter(Boolean)
		.join(" · ");
	const props = {
		id,
		disabled: readOnly,
		"aria-label": label,
		"aria-required": field.required,
	};
	const options = field.options ?? [];
	const multiple = field.type === "list" && Array.isArray(field.value);
	return (
		<Field
			orientation={field.type === "checkbox" ? "horizontal" : "vertical"}
			onFocus={onChoose}
			onClick={onChoose}
		>
			<FieldLabel
				id={readOnly ? id + "-label" : undefined}
				tabIndex={readOnly ? 0 : undefined}
				htmlFor={id}
			>
				{label}
			</FieldLabel>
			{field.type === "text" &&
				(field.multiline ? (
					<Textarea
						{...props}
						maxLength={fieldLimit(field)}
						value={String(value ?? "")}
						onChange={(e) => onChange(e.target.value)}
					/>
				) : (
					<Input
						{...props}
						maxLength={fieldLimit(field)}
						value={String(value ?? "")}
						onChange={(e) => onChange(e.target.value)}
					/>
				))}
			{field.type === "checkbox" && (
				<Checkbox
					{...props}
					checked={value === true}
					onCheckedChange={(checked) => onChange(checked === true)}
				/>
			)}
			{field.type === "radio" && (
				<RadioGroup
					{...props}
					tabIndex={-1}
					value={typeof value === "string" ? value : ""}
					onValueChange={onChange}
				>
					{options.map((option, i) => (
						<Field key={option} orientation="horizontal">
							<RadioGroupItem
								id={id + "-opt-" + i}
								value={option}
								aria-label={option}
							/>
							<FieldLabel htmlFor={id + "-opt-" + i}>{option}</FieldLabel>
						</Field>
					))}
				</RadioGroup>
			)}
			{(field.type === "dropdown" || field.type === "list") && (
				<PdfFieldSelect
					{...props}
					multiple={multiple}
					value={
						multiple
							? Array.isArray(value)
								? value
								: value
									? [String(value)]
									: []
							: String(value ?? "")
					}
					onChange={(e) =>
						onChange(
							multiple
								? Array.from(e.currentTarget.selectedOptions, (o) => o.value)
								: e.target.value,
						)
					}
				>
					{!multiple && (
						<option value="" disabled>
							{t("pdfEditor.chooseOption")}
						</option>
					)}
					{options.map((option) => (
						<option key={option} value={option}>
							{option}
						</option>
					))}
				</PdfFieldSelect>
			)}
		</Field>
	);
}

export function FormPanel({
	form,
	values,
	flatten,
	busy,
	onChange,
	onFlatten,
	onChoose,
}: {
	form: FormFields;
	values: FormValues;
	flatten: boolean;
	busy: boolean;
	onChange: (field: FormField, value: FormValues[string]) => void;
	onFlatten: (checked: boolean) => void;
	onChoose: (name: string, page: number) => void;
}) {
	const { t } = useLanguage();
	const id = useId();
	if (
		(!form.supported && form.reason !== "xfa") ||
		(form.supported && !form.fields.length)
	)
		return null;
	const groups = new Map<number, FormField[]>();
	for (const field of form.fields) {
		for (const page of new Set(
			field.widgets.length ? field.widgets.map((w) => w.page) : [-1],
		)) {
			const group = groups.get(page) ?? [];
			group.push(field);
			groups.set(page, group);
		}
	}
	return (
		<FieldSet disabled={busy} aria-label={t("pdfEditor.forms")}>
			<FieldLegend variant="section">{t("pdfEditor.forms")}</FieldLegend>
			{!form.supported ? (
				<p role="status">{t("pdfEditor.xfa")}</p>
			) : (
				<>
					{Array.from(groups)
						.sort(([a], [b]) => a - b)
						.map(([page, fields]) => (
							<FieldSet key={page}>
								<FieldLegend>
									{page < 0
										? t("pdfEditor.unplaced")
										: t("pdfEditor.page", { page: page + 1 })}
								</FieldLegend>
								<FieldGroup>
									{fields.map((field) => (
										<FieldControl
											key={field.name}
											field={field}
											page={page}
											value={fieldValue(field, values)}
											onChange={(v) => onChange(field, v)}
											onChoose={() => onChoose(field.name, page)}
										/>
									))}
								</FieldGroup>
							</FieldSet>
						))}
					<Field orientation="horizontal">
						<Checkbox
							id={id}
							checked={flatten}
							aria-label={t("pdfEditor.flatten")}
							aria-describedby={id + "-hint"}
							onCheckedChange={(v) => onFlatten(v === true)}
						/>
						<FieldLabel htmlFor={id}>{t("pdfEditor.flatten")}</FieldLabel>
					</Field>
					<FieldDescription id={id + "-hint"}>
						{t("pdfEditor.flattenHint")}
					</FieldDescription>
				</>
			)}
		</FieldSet>
	);
}

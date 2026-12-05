"use client";

import {
	type CustomerDuplicateField,
	type CustomerDuplicatePolicy,
	customerDuplicateEmailMode,
	customerDuplicateFields,
	customerDuplicateMode,
	customerDuplicatePolicy,
	leadDuplicateFields,
} from "@crm/db/customer-duplicate-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Label } from "@crm/ui/components/label";
import { RadioGroup, RadioGroupItem } from "@crm/ui/components/radio-group";
import { SettingsActionBar } from "@crm/ui/components/settings-page";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { useId, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";

const labels: Record<CustomerDuplicateField, [string, string]> = {
	customerNumber: ["客户编号", "Customer number"],
	name: ["公司名称", "Company name"],
	shortName: ["公司简称", "Short name"],
	website: ["公司网址", "Website"],
	fax: ["传真", "Fax"],
	email: ["邮箱", "Email"],
	phone: ["座机", "Telephone"],
	address: ["地址", "Address"],
	contactPhone: ["联系电话", "Contact phone"],
	socialPlatform: ["社交平台", "Social platform"],
};
type Props = {
	matrix?: boolean;
	policy: CustomerDuplicatePolicy;
	canManage: boolean;
	onSave: (policy: CustomerDuplicatePolicy) => Promise<CustomerDuplicatePolicy>;
};

export function CustomerDuplicateSettings(props: Props) {
	return (
		<PolicyForm
			key={`${props.policy.scenario}:${props.policy.version}`}
			{...props}
		/>
	);
}

function PolicyForm({ policy, canManage, onSave, matrix = false }: Props) {
	const id = useId();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [draft, setDraft] = useState(policy);
	const [saved, setSaved] = useState(policy);
	const [editing, setEditing] = useState(false);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const savingRef = useRef(false);
	const disabled = !editing || saving || !canManage;
	const fields =
		policy.scenario === "CUSTOMER"
			? customerDuplicateFields
			: leadDuplicateFields;
	async function save() {
		if (disabled || savingRef.current) return;
		savingRef.current = true;
		setSaving(true);
		setError(null);
		try {
			const submitted = customerDuplicatePolicy.parse(draft);
			const result = customerDuplicatePolicy.parse(await onSave(submitted));
			if (result.scenario !== submitted.scenario)
				throw Error(
					zh
						? localizeUiText(language, "保存结果不一致，请重新加载")
						: "Unexpected save result. Reload settings.",
				);
			setDraft(result);
			setSaved(result);
			setEditing(false);
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
		} finally {
			savingRef.current = false;
			setSaving(false);
		}
	}
	const modes = [
		{
			mode: "WARN",
			label: localizeUiText(
				language,
				"判重且允许提交保存",
				"Warn and allow confirmation",
			),
		},
		{
			mode: "BLOCK",
			label: localizeUiText(
				language,
				"判重且不允许提交保存",
				"Block duplicates",
			),
		},
		{
			mode: "IGNORE",
			label: localizeUiText(language, "不判重", "Ignore duplicates"),
		},
	] as const;

	function fieldModes(field: CustomerDuplicateField) {
		const fieldLabel = labels[field][zh ? 0 : 1];
		return (
			<RadioGroup
				aria-label={fieldLabel}
				className={matrix ? "grid-cols-3 gap-0" : undefined}
				value={draft.rules[field as keyof typeof draft.rules]}
				disabled={disabled}
				onValueChange={(value) => {
					const mode = customerDuplicateMode.parse(value);
					setDraft((current) =>
						customerDuplicatePolicy.parse({
							...current,
							rules: { ...current.rules, [field]: mode },
						}),
					);
				}}
			>
				{modes.map(({ mode, label }) => (
					<Label key={mode} htmlFor={`${id}-${field}-${mode}`}>
						<RadioGroupItem id={`${id}-${field}-${mode}`} value={mode} />
						<span className={matrix ? "sr-only" : undefined}>{label}</span>
					</Label>
				))}
			</RadioGroup>
		);
	}

	const actions =
		canManage &&
		(editing ? (
			<>
				<Button disabled={saving} onClick={() => void save()}>
					{saving
						? zh
							? localizeUiText(language, "保存中…")
							: "Saving…"
						: zh
							? localizeUiText(language, "保存")
							: "Save"}
				</Button>
				<Button
					variant="outline"
					disabled={saving}
					onClick={() => {
						setDraft(saved);
						setEditing(false);
						setError(null);
					}}
				>
					{zh ? localizeUiText(language, "取消") : "Cancel"}
				</Button>
			</>
		) : (
			<Button
				onClick={() => {
					setEditing(true);
					setError(null);
				}}
			>
				{zh ? localizeUiText(language, "编辑") : "Edit"}
			</Button>
		));
	return (
		<section className="flex min-w-0 flex-col gap-4">
			<SettingsActionBar actions={matrix && actions}>
				<h2>
					{matrix
						? localizeUiText(language, "判重字段设置", "Duplicate field rules")
						: policy.scenario === "CUSTOMER"
							? localizeUiText(
									language,
									"新建客户与已建档客户判重",
									"New customers against registered customers",
								)
							: localizeUiText(
									language,
									"新建线索与已建档客户判重",
									"New leads against registered customers",
								)}
				</h2>
			</SettingsActionBar>
			{error && (
				<Alert>
					<AlertDescription>{error}</AlertDescription>
				</Alert>
			)}
			{matrix ? (
				<Table density="settings" layout="fixed" surface className="min-w-2xl">
					<TableHeader>
						<TableRow>
							<TableHead scope="col">
								{localizeUiText(language, "可判重字段", "Field")}
							</TableHead>
							{modes.map(({ mode, label }) => (
								<TableHead key={mode} scope="col">
									{label}
								</TableHead>
							))}
						</TableRow>
					</TableHeader>
					<TableBody>
						{fields.map((field) => (
							<TableRow key={field}>
								<TableHead scope="row" className="font-normal">
									{labels[field][zh ? 0 : 1]}
								</TableHead>
								<TableCell colSpan={3}>{fieldModes(field)}</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			) : (
				fields.map((field) => (
					<fieldset key={field} disabled={disabled}>
						<legend>{labels[field][zh ? 0 : 1]}</legend>
						{fieldModes(field)}
					</fieldset>
				))
			)}
			<fieldset
				disabled={disabled}
				className={matrix ? "flex min-w-0 flex-col gap-2" : undefined}
			>
				<legend className={matrix ? "mb-2 text-sm font-semibold" : undefined}>
					{zh ? localizeUiText(language, "邮箱判重方式") : "Email matching"}
				</legend>
				<RadioGroup
					className={matrix ? "flex flex-wrap gap-x-6 gap-y-2" : undefined}
					aria-label={
						zh ? localizeUiText(language, "邮箱判重方式") : "Email matching"
					}
					value={draft.emailMode}
					disabled={disabled}
					onValueChange={(value) =>
						setDraft((current) => ({
							...current,
							emailMode: customerDuplicateEmailMode.parse(value),
						}))
					}
				>
					{(["FULL", "SUFFIX"] as const).map((mode) => (
						<Label key={mode} htmlFor={`${id}-${mode}`}>
							<RadioGroupItem id={`${id}-${mode}`} value={mode} />
							{mode === "FULL"
								? zh
									? localizeUiText(language, "邮箱全称重复时才判重")
									: "Match full email address"
								: zh
									? localizeUiText(language, "邮箱后缀重复就判重")
									: "Match email domain"}
						</Label>
					))}
				</RadioGroup>
			</fieldset>
			{!matrix && <SettingsActionBar actions={actions} />}
		</section>
	);
}

"use client";

import {
	partnerDocumentOptions,
	supplierBusinessCategoryOptions,
} from "@crm/db/partner-field-options";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Card, CardHeader, CardTitle } from "@crm/ui/components/card";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Field,
	FieldDescription,
	FieldError,
	FieldLabel,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Textarea } from "@crm/ui/components/textarea";
import { CheckCircle2, ChevronRight, Circle, LoaderCircle } from "lucide-react";
import { type FormEvent, type ReactNode, useId, useRef, useState } from "react";
import {
	countries,
	currencies,
	terms,
} from "@/components/partner-profile-form";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { SupplierAttachment } from "./supplier-attachment";
import {
	attachmentIssue,
	bankFields,
	bankIssues,
	basicFields,
	contactFields,
	countMoreFields,
	moreFields,
	requiredSupplierIssues,
	requiredSupplierKeys,
	type SupplierErrors,
	type SupplierFieldDefinition,
	type SupplierFieldKey,
	type SupplierValues,
	supplierReadiness,
} from "./supplier-create-fields";
import { SupplierCreateSidebar } from "./supplier-create-sidebar";
import { SupplierPasteDialog } from "./supplier-paste-dialog";

type FormOptions = RouterOutputs["partnerReviews"]["formOptions"];
type SaveInput = RouterInputs["suppliers"]["save"];
type Choice = { value: string; label: string };
const unselected = "__unassigned__";
const defaultDocumentType = "business_license";
const moreDescription = moreFields.map(({ label }) => label).join("、");

function SupplierSection({
	title,
	hint,
	children,
}: {
	title: string;
	hint: string;
	children: ReactNode;
}) {
	return (
		<Card variant="workbench">
			<CardHeader>
				<div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
					<CardTitle>
						<h2>{title}</h2>
					</CardTitle>
					<p className="text-xs text-muted-foreground">{hint}</p>
				</div>
			</CardHeader>
			<div className="grid gap-4 sm:grid-cols-2">{children}</div>
		</Card>
	);
}

function SupplierSelect({
	id,
	name,
	value,
	options,
	emptyLabel,
	disabled,
	error,
	describedBy,
	onChange,
}: {
	id: string;
	name: string;
	value: string;
	options: readonly Choice[];
	emptyLabel?: string;
	disabled: boolean;
	error?: string;
	describedBy?: string;
	onChange: (value: string) => void;
}) {
	return (
		<Select
			name={name}
			value={value || unselected}
			disabled={disabled}
			onValueChange={(next) => onChange(next === unselected ? "" : next)}
		>
			<SelectTrigger
				id={id}
				aria-invalid={Boolean(error)}
				aria-describedby={describedBy}
			>
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				{emptyLabel ? (
					<SelectItem value={unselected}>{emptyLabel}</SelectItem>
				) : null}
				{options.map(({ value, label }) => (
					<SelectItem key={value} value={value}>
						{label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

async function uploadAttachment(file: File, type: string) {
	const body = new FormData();
	body.append("file", file);
	const response = await fetch(
		`/api/partner-attachments/supplier?type=${encodeURIComponent(type)}`,
		{
			method: "POST",
			headers: { "x-partner-upload": "1" },
			body,
		},
	);
	if (!response.ok)
		throw new Error(
			(await response.json().catch(() => null))?.message || "附件上传失败",
		);
	const result: { id: string } = await response.json();
	return result.id;
}

export function SupplierCreateForm({
	options,
	reviewEnabled,
	cancel,
	save,
}: {
	options: FormOptions;
	reviewEnabled: boolean | undefined;
	cancel: () => void;
	save: (input: SaveInput) => Promise<void>;
}) {
	const prefix = useId();
	const defaultSalesperson = options.members.some(
		({ id }) => id === options.currentUserId,
	)
		? options.currentUserId
		: "";
	const [values, setValues] = useState<SupplierValues>({
		businessCategory: "domestic",
		salespersonId: defaultSalesperson,
	});
	const [contactIsPrimary, setContactIsPrimary] = useState(true);
	const [file, setFile] = useState<File | null>(null);
	const [documentType, setDocumentType] = useState(defaultDocumentType);
	const [errors, setErrors] = useState<SupplierErrors>({});
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const submitting = useRef(false);
	const requestId = useRef<string | undefined>(undefined);
	const ticket = useRef<{ file: File; type: string; id: string } | null>(null);
	const { canAttachBank, attachmentsEnabled, members } = options;
	const fileIssue = attachmentIssue(file);
	const currentBankIssues = canAttachBank ? bankIssues(values) : {};
	const needsCorrection =
		Boolean(attachmentsEnabled && fileIssue) ||
		Object.values(currentBankIssues).some(Boolean) ||
		Object.values(errors).some(Boolean);
	const readiness = supplierReadiness(
		values,
		options,
		Boolean(file && !fileIssue),
	);
	const moreCount = countMoreFields(values);
	const choices: Partial<Record<SupplierFieldKey, readonly Choice[]>> = {
		businessCategory: supplierBusinessCategoryOptions,
		salespersonId: members.map(({ id, name }) => ({ value: id, label: name })),
		countryCode: countries,
		defaultCurrency: currencies,
		incoterm: terms,
	};

	function update(next: SupplierValues) {
		setValues((current) => ({ ...current, ...next }));
		setErrors((current) => {
			const remaining = { ...current };
			for (const key of Object.keys(next) as SupplierFieldKey[])
				delete remaining[key];
			return remaining;
		});
	}

	function focusField(key: string) {
		const target = document.getElementById(`${prefix}-${key}`);
		if (!target) return false;
		const details = target.closest("details");
		if (details) details.open = true;
		target.focus({ preventScroll: true });
		target.scrollIntoView({ block: "center" });
		return true;
	}

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (submitting.current) return;
		const form = event.currentTarget;
		const {
			name = "",
			businessCategory,
			paymentNetDays,
			number,
			bankName,
			swiftCode,
			bankNotes,
			...profile
		} = values;
		const bank = { number, bankName, swiftCode, bankNotes };
		const issues: SupplierErrors = { ...requiredSupplierIssues(values) };
		for (const key of ["email", "paymentNetDays"] as const) {
			const input = form.elements.namedItem(key);
			if (input instanceof HTMLInputElement && !input.validity.valid)
				issues[key] =
					key === "email"
						? "请输入有效的邮箱地址"
						: "账期须为 0 至 3650 的整数";
		}
		Object.assign(issues, currentBankIssues);
		if (attachmentsEnabled && fileIssue) issues.file = fileIssue;
		setErrors(issues);
		setError("");
		const first = Object.keys(issues)[0];
		if (first) {
			focusField(first);
			return;
		}

		submitting.current = true;
		setBusy(true);
		let saved = false;
		try {
			requestId.current ??= Array.from(
				crypto.getRandomValues(new Uint8Array(16)),
				(byte) => byte.toString(16).padStart(2, "0"),
			).join("");
			const input: SaveInput = {
				...profile,
				name,
				businessCategory:
					businessCategory === "domestic" || businessCategory === "overseas"
						? businessCategory
						: undefined,
				contactIsPrimary,
				paymentNetDays: paymentNetDays ? Number(paymentNetDays) : null,
				requestId: requestId.current,
				...(canAttachBank && Object.values(bank).some(Boolean) ? bank : {}),
			};
			if (attachmentsEnabled && file) {
				if (
					ticket.current?.file !== file ||
					ticket.current.type !== documentType
				) {
					try {
						ticket.current = {
							file,
							type: documentType,
							id: await uploadAttachment(file, documentType),
						};
					} catch (cause) {
						setErrors({
							file: cause instanceof Error ? cause.message : "附件上传失败",
						});
						requestAnimationFrame(() => focusField("file"));
						return;
					}
				}
				input.attachmentId = ticket.current.id;
			}
			await save(input);
			saved = true;
		} catch (cause) {
			const message =
				cause instanceof Error ? cause.message : "保存失败，请重试";
			const data =
				cause && typeof cause === "object" && "data" in cause
					? cause.data
					: null;
			const field =
				data && typeof data === "object" && "invalidField" in data
					? data.invalidField
					: null;
			if (
				typeof field === "string" &&
				document.getElementById(`${prefix}-${field}`)
			) {
				setErrors({ [field]: message });
				requestAnimationFrame(() => focusField(field));
			} else setError(message);
		} finally {
			if (!saved) {
				submitting.current = false;
				setBusy(false);
			}
		}
	}

	function renderField({
		key,
		label,
		max,
		hint,
		type = "text",
		wide,
		pattern,
	}: SupplierFieldDefinition) {
		const id = `${prefix}-${key}`;
		const value = values[key] ?? "";
		const error = errors[key];
		const describedBy =
			[hint ? `${id}-hint` : "", error ? `${id}-error` : ""]
				.filter(Boolean)
				.join(" ") || undefined;
		const common = {
			id,
			name: key,
			value,
			"aria-invalid": Boolean(error),
			"aria-describedby": describedBy,
			onChange: (
				event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
			) => {
				const next = event.target.value;
				update({
					[key]: key === "swiftCode" ? next.toUpperCase().slice(0, max) : next,
				});
			},
		};
		const options = choices[key];
		const isRequired = requiredSupplierKeys.has(key);
		return (
			<Field key={key} className={wide ? "sm:col-span-2" : undefined}>
				<FieldLabel htmlFor={id}>
					{label}
					{isRequired ? (
						<span className="text-destructive" aria-hidden="true">
							*
						</span>
					) : null}
				</FieldLabel>
				{options ? (
					<SupplierSelect
						id={id}
						name={key}
						value={value}
						options={options}
						emptyLabel={
							key === "businessCategory"
								? undefined
								: key === "salespersonId"
									? "请选择业务员"
									: "未选择"
						}
						disabled={busy}
						error={error}
						describedBy={describedBy}
						onChange={(next) => update({ [key]: next })}
					/>
				) : type === "textarea" ? (
					<Textarea {...common} required={isRequired} maxLength={max} />
				) : (
					<Input
						{...common}
						type={type}
						maxLength={max}
						min={type === "number" ? 0 : undefined}
						max={type === "number" ? 3650 : undefined}
						required={isRequired}
						pattern={pattern}
					/>
				)}
				{hint ? (
					<FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>
				) : null}
				{error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
			</Field>
		);
	}

	return (
		<form
			noValidate
			onSubmit={submit}
			className="flex min-w-0 flex-1 flex-col gap-4"
		>
			<div className="mx-auto grid w-full max-w-[1120px] min-w-0 gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
				<fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
					<SupplierPasteDialog
						canAttachBank={canAttachBank}
						values={values}
						apply={update}
						disabled={busy}
					/>
					<SupplierSection
						title="基础信息"
						hint="带 * 为必填项，业务类别默认「国内」"
					>
						{basicFields.map(renderField)}
					</SupplierSection>
					<SupplierSection
						title="主联系人"
						hint="建档时同步创建供应商主联系人，以下均为必填项"
					>
						{contactFields.map(renderField)}
						<div className="flex items-center gap-2 sm:col-span-2">
							<Checkbox
								id={`${prefix}-contactIsPrimary`}
								checked={contactIsPrimary}
								disabled={busy}
								onCheckedChange={(checked) =>
									setContactIsPrimary(checked === true)
								}
							/>
							<FieldLabel htmlFor={`${prefix}-contactIsPrimary`}>
								是否主联系人
								<span className="text-destructive" aria-hidden="true">
									*
								</span>
							</FieldLabel>
						</div>
					</SupplierSection>
					{canAttachBank ? (
						<SupplierSection
							title="收款银行信息（可选）"
							hint="设为默认收款账号，供请款单带出"
						>
							{bankFields.map(renderField)}
						</SupplierSection>
					) : null}
					{attachmentsEnabled ? (
						<SupplierSection
							title="资质附件（可选）"
							hint="可随档案提交一份资质文件"
						>
							<Field>
								<FieldLabel htmlFor={`${prefix}-documentType`}>
									文件类型
								</FieldLabel>
								<SupplierSelect
									id={`${prefix}-documentType`}
									name="documentType"
									value={documentType}
									options={partnerDocumentOptions}
									disabled={busy}
									onChange={(next) => {
										setDocumentType(next);
										setErrors((current) => ({ ...current, file: undefined }));
									}}
								/>
							</Field>
							<SupplierAttachment
								id={`${prefix}-file`}
								file={file}
								typeLabel={
									partnerDocumentOptions.find(
										({ value }) => value === documentType,
									)?.label ?? "其他"
								}
								error={fileIssue || errors.file}
								invalidFile={Boolean(fileIssue)}
								disabled={busy}
								onFile={(next) => {
									setFile(next);
									setErrors((current) => ({ ...current, file: undefined }));
								}}
							/>
						</SupplierSection>
					) : null}
					<Card variant="workbench">
						<details className="group/more">
							<summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-2 gap-y-1 [&::-webkit-details-marker]:hidden">
								<ChevronRight
									className="size-4 shrink-0 text-muted-foreground group-open/more:rotate-90"
									aria-hidden="true"
								/>
								<span className="font-semibold text-base">更多信息</span>
								<span className="order-last w-full text-xs text-muted-foreground sm:order-none sm:w-auto sm:min-w-0 sm:flex-1">
									{moreDescription}
								</span>
								<span className="ms-auto">
									<Badge variant="outline">
										已填 {moreCount} / {moreFields.length}
									</Badge>
								</span>
							</summary>
							<div className="mt-4 grid gap-4 border-t pt-4 sm:grid-cols-2">
								{moreFields.map(renderField)}
							</div>
						</details>
					</Card>
				</fieldset>
				<SupplierCreateSidebar
					name={values.name ?? ""}
					shortName={values.shortName ?? ""}
					readiness={readiness}
					canAttachBank={canAttachBank}
					attachmentsEnabled={attachmentsEnabled}
					reviewEnabled={reviewEnabled}
				/>
			</div>
			<footer className="sticky -bottom-4 z-10 -mx-4 -mb-4 mt-auto border-t bg-card px-4 py-3 md:[[data-ui-style=lark]_&]:-bottom-5 md:[[data-ui-style=lark]_&]:-mx-6 md:[[data-ui-style=lark]_&]:-mb-5 md:[[data-ui-style=lark]_&]:px-6">
				<div className="mx-auto flex w-full max-w-[1120px] flex-wrap items-center justify-between gap-x-4 gap-y-2">
					{error ? (
						<Alert variant="destructive">
							<AlertDescription>{error}</AlertDescription>
						</Alert>
					) : null}
					<p
						role="status"
						className="flex items-center gap-2 text-xs text-muted-foreground"
					>
						{busy ? (
							<LoaderCircle
								className="size-4 animate-spin"
								aria-hidden="true"
							/>
						) : readiness.required && !needsCorrection ? (
							<CheckCircle2
								className="size-4 text-primary"
								aria-hidden="true"
							/>
						) : (
							<Circle className="size-4" aria-hidden="true" />
						)}
						资料完整度 {readiness.score} / 3 ·{" "}
						{busy
							? "正在提交"
							: !readiness.required
								? `还有 ${readiness.missingCount} 项必填未填`
								: needsCorrection
									? "有资料待修正"
									: readiness.score === 3
										? "已准备就绪"
										: "必填项已就绪"}
					</p>
					<div className="ml-auto flex flex-wrap justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={busy}
							onClick={cancel}
						>
							取消
						</Button>
						<Button type="submit" disabled={busy}>
							{busy ? "正在提交…" : "提交新建供应商"}
						</Button>
					</div>
				</div>
			</footer>
		</form>
	);
}

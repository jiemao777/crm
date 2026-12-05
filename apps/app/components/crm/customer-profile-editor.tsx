"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@crm/ui/components/alert-dialog";
import { Button } from "@crm/ui/components/button";
import {
	Field,
	FieldGroup,
	FieldLabel,
	FieldLegend,
	FieldSet,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
} from "@crm/ui/components/sheet";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { CustomerCountrySelect } from "@/components/crm/customer-country-select";
import {
	type CustomerProfileCompanySource,
	type CustomerProfileCustomField,
	type CustomerProfileDraft,
	customerProfileCustomPatch,
	customerProfileCustomValues,
	customerProfileDraft,
	customerProfileFields,
	customerProfileIsDirty,
	customerProfileTypeOptions,
	customerProfileUpdate,
} from "@/lib/customer-profile-edit";
import {
	clearProfileEditSession,
	profileEditSignature,
	readProfileEditSession,
	writeProfileEditSession,
} from "@/lib/customer-profile-edit-session";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess, useRecordAccess } from "@/lib/use-access";
import {
	CustomerFieldGate,
	useCustomerFields,
} from "@/lib/use-customer-fields";
import { BuiltinFieldNotice } from "./customer-builtin-field-inputs";
import { CustomerBusinessTypePicker } from "./customer-business-type-picker";
import { useCustomerDuplicateConfirmation } from "./customer-duplicate-confirmation";
import { CustomerSourceMultiSelect } from "./customer-source-multi-select";
import { CustomerStagePicker } from "./customer-stage-picker";

type EditableCompany = CustomerProfileCompanySource & { id: string };

const UNSET_OWNER = "__unset_owner__";

export function CustomerProfileEditor({
	company,
}: {
	company: EditableCompany;
}) {
	const access = useAccess();
	const record = useRecordAccess("company", company.id);
	if (
		access.pending ||
		!access.can("company", "read") ||
		!record.can("read") ||
		!record.can("update")
	)
		return null;
	return (
		<AllowedEditor
			key={JSON.stringify([company.id, access.permission])}
			company={company}
			canAssignOwner={record.can("assign")}
		/>
	);
}

function AllowedEditor({
	company,
	canAssignOwner,
}: {
	company: EditableCompany;
	canAssignOwner: boolean;
}) {
	const signature = profileEditSignature(customerProfileDraft(company));
	const [open, setOpen] = useState(
		() => readProfileEditSession(company.id, signature) !== null,
	);
	const { language } = useLanguage();
	const start = () => {
		writeProfileEditSession({
			companyId: company.id,
			signature,
			initial: customerProfileDraft(company),
			draft: customerProfileDraft(company),
			customEdits: {},
		});
		setOpen(true);
	};
	return (
		<>
			<Button variant="outline" onClick={start}>
				{localizeUiText(language, "编辑", "Edit")}
			</Button>
			{open ? (
				<ProfileForm
					company={company}
					canAssignOwner={canAssignOwner}
					onClose={() => setOpen(false)}
				/>
			) : null}
		</>
	);
}

function ProfileForm({
	company,
	canAssignOwner,
	onClose,
}: {
	company: EditableCompany;
	canAssignOwner: boolean;
	onClose: () => void;
}) {
	const { language, t } = useLanguage();
	const fieldPolicy = useCustomerFields("company");
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const id = useId();
	const signature = profileEditSignature(customerProfileDraft(company));
	const [initial] = useState(() => {
		return (
			readProfileEditSession(company.id, signature)?.initial ??
			customerProfileDraft(company)
		);
	});
	const [draft, setDraft] = useState(() => {
		return (
			readProfileEditSession(company.id, signature)?.draft ??
			customerProfileDraft(company)
		);
	});
	const [error, setError] = useState<string | null>(null);
	const [discard, setDiscard] = useState(false);
	const trpc = useTRPC();
	const cache = useCrmCache();
	const users = useQuery({
		...trpc.users.list.queryOptions(),
		enabled: canAssignOwner,
	});
	const definitions = useQuery(
		trpc.customerFields.list.queryOptions({ page: 1, pageSize: 200, q: "" }),
	);
	const customFields: CustomerProfileCustomField[] = definitions.isError
		? []
		: (definitions.data?.rows ?? []).filter(
				(row) => row.visible && row.editable,
			);
	const customValues = useQuery({
		...trpc.customerFields.values.queryOptions({
			target: "COMPANY",
			id: company.id,
		}),
		enabled: customFields.length > 0,
	});
	const customInitial = customerProfileCustomValues(
		customValues.data?.values,
		customFields,
	);
	const [customEdits, setCustomEdits] = useState<Record<string, string>>(() => {
		return readProfileEditSession(company.id, signature)?.customEdits ?? {};
	});
	const customDraft = { ...customInitial, ...customEdits };
	const remember = (
		nextDraft: CustomerProfileDraft,
		nextEdits: Record<string, string>,
	) =>
		writeProfileEditSession({
			companyId: company.id,
			signature,
			initial,
			draft: nextDraft,
			customEdits: nextEdits,
		});
	const duplicate = useCustomerDuplicateConfirmation<
		RouterInputs["companies"]["update"]
	>((input, duplicateConfirmation) =>
		mutation.mutate({
			...input,
			data: { ...input.data, duplicateConfirmation },
		}),
	);
	const mutation = useMutation(
		trpc.companies.update.mutationOptions({
			onSuccess: async () => {
				clearProfileEditSession(company.id);
				await cache.company(company.id, { settle: "record" });
				onClose();
			},
			onError: (failure, input) => {
				if (!duplicate.handle(failure, input)) setError(failure.message);
			},
		}),
	);
	const missingBuiltin = fieldPolicy.missingBuiltin("company", {
		...company,
		...draft,
	});
	const baseDirty = customerProfileIsDirty(initial, draft, { canAssignOwner });
	const customChanged = Object.keys(customEdits).some(
		(key) => (customEdits[key] ?? "") !== (customInitial[key] ?? ""),
	);
	const dirty = baseDirty || customChanged;
	const update = <Key extends keyof CustomerProfileDraft>(
		key: Key,
		value: CustomerProfileDraft[Key],
	) =>
		setDraft((previous) => {
			const next = { ...previous, [key]: value };
			remember(next, customEdits);
			return next;
		});
	const updateCustom = (fieldId: string, value: string) =>
		setCustomEdits((previous) => {
			const next = { ...previous, [fieldId]: value };
			remember(draft, next);
			return next;
		});
	const close = () => {
		if (!mutation.isPending) {
			if (dirty) setDiscard(true);
			else {
				duplicate.clear();
				clearProfileEditSession(company.id);
				onClose();
			}
		}
	};
	const ownerOptions = [
		{ value: UNSET_OWNER, label: text("未分配", "Unassigned") },
		...(users.data ?? []).map((user) => ({
			value: user.id,
			label: user.name,
		})),
	];
	return (
		<>
			<Sheet
				open
				onOpenChange={(open) => {
					if (!open) close();
				}}
			>
				<SheetContent
					size="customer-create"
					surface="customer"
					data-customer-edit
					showCloseButton={!mutation.isPending}
				>
					<SheetHeader>
						<SheetTitle>
							{text("编辑客户资料", "Edit customer profile")}
						</SheetTitle>
						<SheetDescription className="sr-only">
							{text(
								"统一保存公司资料、客户分类、地区、自定义字段，以及有权限时的负责人。取消不会保存。",
								"Save company details, classification, location, custom fields and, when permitted, the owner together. Cancelling does not save.",
							)}
						</SheetDescription>
					</SheetHeader>
					<BuiltinFieldNotice fields={missingBuiltin} editing />
					<form
						onSubmit={(event) => {
							event.preventDefault();
							if (mutation.isPending || !dirty) return;
							setError(null);
							if (!draft.name.trim()) {
								setError(text("请填写公司名称", "Company name is required"));
								return;
							}
							let custom: ReturnType<typeof customerProfileCustomPatch> = {};
							try {
								custom = customerProfileCustomPatch(
									customInitial,
									customDraft,
									customFields,
								);
							} catch (cause) {
								setError(customFieldErrorMessage(text, cause));
								return;
							}
							const payload = customerProfileUpdate(initial, draft, {
								canAssignOwner,
							});
							if (Object.keys(custom).length) payload.customFields = custom;
							mutation.mutate({
								id: company.id,
								data: fieldPolicy.filterPatch(payload, "update"),
							});
						}}
					>
						<div data-slot="customer-edit-layout">
							<FieldSet>
								<FieldLegend>{text("公司资料", "Company details")}</FieldLegend>
								<FieldGroup>
									{customerProfileFields.map((field) => (
										<CustomerFieldGate
											key={field.key}
											field={field.key}
											object="company"
											action="update"
										>
											<Field key={field.key} data-disabled={mutation.isPending}>
												<FieldLabel htmlFor={`${id}-${field.key}`}>
													{text(field.zh, field.en)}
													{field.key === "name" ? " *" : ""}
												</FieldLabel>
												{field.key === "description" ? (
													<Textarea
														id={`${id}-${field.key}`}
														value={draft[field.key]}
														disabled={mutation.isPending}
														onChange={(event) =>
															update(field.key, event.target.value)
														}
													/>
												) : (
													<Input
														id={`${id}-${field.key}`}
														type={field.key === "email" ? "email" : "text"}
														required={field.key === "name"}
														maxLength={
															"maxLength" in field ? field.maxLength : undefined
														}
														value={draft[field.key]}
														disabled={mutation.isPending}
														onChange={(event) =>
															update(field.key, event.target.value)
														}
													/>
												)}
											</Field>
										</CustomerFieldGate>
									))}
								</FieldGroup>
							</FieldSet>
							<FieldSet>
								<FieldLegend>{text("分类", "Classification")}</FieldLegend>
								<FieldGroup>
									<CustomerFieldGate
										field={"customerType"}
										object="company"
										action="update"
									>
										<Field data-disabled={mutation.isPending}>
											<FieldLabel htmlFor={`${id}-customerType`}>
												{text("客户分类", "Classification")}
											</FieldLabel>
											<Select
												value={draft.customerType}
												disabled={mutation.isPending}
												onValueChange={(value) =>
													update(
														"customerType",
														value as CustomerProfileDraft["customerType"],
													)
												}
											>
												<SelectTrigger id={`${id}-customerType`}>
													<SelectValue />
												</SelectTrigger>
												<SelectContent>
													{customerProfileTypeOptions.map((option) => (
														<SelectItem key={option} value={option}>
															{customerTypeLabel(t, option)}
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										</Field>
									</CustomerFieldGate>
									<CustomerFieldGate field="businessTypeId" object="company">
										<Field data-disabled={mutation.isPending}>
											<FieldLabel htmlFor={`${id}-businessType`}>
												{text("客户类型", "Business type")}
											</FieldLabel>
											<CustomerBusinessTypePicker
												id={`${id}-businessType`}
												value={
													draft.businessTypeId
														? {
																id: draft.businessTypeId,
																name:
																	company.businessType?.id ===
																	draft.businessTypeId
																		? company.businessType.name
																		: "",
															}
														: null
												}
												disabled={mutation.isPending}
												onChange={(value) =>
													update("businessTypeId", value?.id ?? "")
												}
											/>
										</Field>
									</CustomerFieldGate>
									<CustomerFieldGate field="customerStageId" object="company">
										<Field data-disabled={mutation.isPending}>
											<FieldLabel htmlFor={`${id}-customerStage`}>
												{text("客户阶段", "Customer stage")}
											</FieldLabel>
											<CustomerStagePicker
												id={`${id}-customerStage`}
												value={
													draft.customerStageId
														? {
																id: draft.customerStageId,
																name:
																	company.customerStage?.id ===
																	draft.customerStageId
																		? company.customerStage.name
																		: "",
																color:
																	company.customerStage?.id ===
																	draft.customerStageId
																		? company.customerStage.color
																		: "",
															}
														: null
												}
												disabled={mutation.isPending}
												onChange={(value) =>
													update("customerStageId", value?.id ?? "")
												}
											/>
										</Field>
									</CustomerFieldGate>
									<CustomerFieldGate
										field={"leadSource"}
										object="company"
										action="update"
									>
										<Field data-disabled={mutation.isPending}>
											<FieldLabel htmlFor={`${id}-leadSource`}>
												{text("客户来源", "Lead source")}
											</FieldLabel>
											<CustomerSourceMultiSelect
												id={`${id}-leadSource`}
												target={
													draft.customerType === "LEAD" ? "LEAD" : "CUSTOMER"
												}
												value={
													draft.leadSource
														? [draft.leadSource, ...draft.additionalLeadSources]
														: []
												}
												preserveCurrent
												disabled={mutation.isPending}
												onChange={([leadSource, ...additionalLeadSources]) => {
													const next = {
														...draft,
														leadSource: leadSource ?? "",
														additionalLeadSources,
													};
													setDraft(next);
													remember(next, customEdits);
												}}
											/>
										</Field>
									</CustomerFieldGate>
								</FieldGroup>
							</FieldSet>
							<FieldSet>
								<FieldLegend>{text("地区", "Location")}</FieldLegend>
								<FieldGroup>
									<CustomerFieldGate
										field={"country"}
										object="company"
										action="update"
									>
										<Field data-disabled={mutation.isPending}>
											<FieldLabel htmlFor={`${id}-country`}>
												{text("国家/地区", "Country")}
											</FieldLabel>
											<CustomerCountrySelect
												id={`${id}-country`}
												value={draft.country}
												disabled={mutation.isPending}
												onChange={(value) => update("country", value)}
											/>
										</Field>
									</CustomerFieldGate>
									<CustomerFieldGate
										field={"city"}
										object="company"
										action="update"
									>
										<Field data-disabled={mutation.isPending}>
											<FieldLabel htmlFor={`${id}-city`}>
												{text("城市", "City")}
											</FieldLabel>
											<Input
												id={`${id}-city`}
												value={draft.city}
												disabled={mutation.isPending}
												onChange={(event) => update("city", event.target.value)}
											/>
										</Field>
									</CustomerFieldGate>
								</FieldGroup>
							</FieldSet>
							{canAssignOwner ? (
								<FieldSet>
									<FieldLegend>{text("负责人", "Owner")}</FieldLegend>
									<FieldGroup>
										<CustomerFieldGate
											field={"ownerId"}
											object="company"
											action="update"
										>
											<Field data-disabled={mutation.isPending}>
												<FieldLabel htmlFor={`${id}-owner`}>
													{text("负责人", "Owner")}
												</FieldLabel>
												<Select
													value={draft.ownerId || UNSET_OWNER}
													disabled={mutation.isPending}
													onValueChange={(value) =>
														update(
															"ownerId",
															value === UNSET_OWNER ? "" : value,
														)
													}
												>
													<SelectTrigger id={`${id}-owner`}>
														<SelectValue />
													</SelectTrigger>
													<SelectContent>
														{ownerOptions.map((option) => (
															<SelectItem
																key={option.value}
																value={option.value}
															>
																{option.label}
															</SelectItem>
														))}
													</SelectContent>
												</Select>
											</Field>
										</CustomerFieldGate>
									</FieldGroup>
								</FieldSet>
							) : null}
							{customFields.length ? (
								<FieldSet>
									<FieldLegend>
										{text("自定义字段", "Custom fields")}
									</FieldLegend>
									<FieldGroup>
										{customFields.map((field) => (
											<CustomerFieldGate
												key={field.id}
												field={`custom_${field.id}`}
												object="company"
												action="update"
											>
												<Field
													key={field.id}
													data-disabled={mutation.isPending}
												>
													<FieldLabel htmlFor={`${id}-custom-${field.id}`}>
														{field.name}
														{field.required ? " *" : ""}
													</FieldLabel>
													<Input
														id={`${id}-custom-${field.id}`}
														inputMode={
															field.type === "NUMBER" ? "decimal" : "text"
														}
														placeholder={
															field.type === "DATE"
																? text(
																		"例如 2026-12-31",
																		"For example 2026-12-31",
																	)
																: undefined
														}
														value={customDraft[field.id] ?? ""}
														disabled={mutation.isPending}
														onChange={(event) =>
															updateCustom(field.id, event.target.value)
														}
													/>
												</Field>
											</CustomerFieldGate>
										))}
									</FieldGroup>
								</FieldSet>
							) : null}
						</div>
						{error ? (
							<Alert variant="destructive">
								<AlertDescription>{error}</AlertDescription>
							</Alert>
						) : null}
						<SheetFooter>
							<Button
								type="button"
								variant="outline"
								disabled={mutation.isPending}
								onClick={close}
							>
								{text("取消", "Cancel")}
							</Button>
							<Button type="submit" disabled={!dirty || mutation.isPending}>
								{mutation.isPending
									? text("正在保存…", "Saving…")
									: text("保存修改", "Save changes")}
							</Button>
						</SheetFooter>
					</form>
				</SheetContent>
			</Sheet>
			{duplicate.dialog}
			<AlertDialog open={discard} onOpenChange={setDiscard}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{text("放弃未保存的修改？", "Discard unsaved changes?")}
						</AlertDialogTitle>
						<AlertDialogDescription>
							{text(
								"这些修改尚未保存，放弃后不能恢复。",
								"These changes have not been saved and cannot be restored after discarding.",
							)}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>
							{text("继续编辑", "Keep editing")}
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={() => {
								duplicate.clear();
								clearProfileEditSession(company.id);
								onClose();
							}}
						>
							{text("放弃修改", "Discard changes")}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

function customFieldErrorMessage(
	text: (zh: string, en: string) => string,
	cause: unknown,
) {
	const message = cause instanceof Error ? cause.message : String(cause);
	const separator = message.indexOf(":");
	if (separator > 0) {
		const code = message.slice(0, separator);
		const name = message.slice(separator + 1);
		if (code === "REQUIRED")
			return text(`「${name}」为必填`, `${name} is required`);
		if (code === "NUMBER")
			return text(`「${name}」需要一个数字`, `${name} needs a number`);
	}
	return message;
}

type CustomerTypeKey =
	| "company.type.lead"
	| "company.type.buyer"
	| "company.type.distributor"
	| "company.type.agent"
	| "company.type.customer";

function customerTypeLabel(
	t: (key: CustomerTypeKey) => string,
	value: (typeof customerProfileTypeOptions)[number],
) {
	const keys: Record<
		(typeof customerProfileTypeOptions)[number],
		CustomerTypeKey
	> = {
		LEAD: "company.type.lead",
		BUYER: "company.type.buyer",
		DISTRIBUTOR: "company.type.distributor",
		AGENT: "company.type.agent",
		CUSTOMER: "company.type.customer",
	};
	return t(keys[value]);
}

"use client";

import { contactDisplayName } from "@crm/db/contact-display-name";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { z } from "zod";
import { useCustomerDuplicateConfirmation } from "@/components/crm/customer-duplicate-confirmation";
import { useLanguage } from "@/lib/i18n";
import { splitLeadPhone } from "@/lib/parse-lead";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useRecordAccess } from "@/lib/use-access";
import { useCustomerFields } from "@/lib/use-customer-fields";
import { MailPhoneFields } from "./mail-phone-fields";

type Contact = RouterOutputs["contacts"]["byId"];
type ContactUpdate = RouterInputs["contacts"]["update"];
const basicFields = [
	["nickname", "昵称", "Nickname"],
	["email", "邮箱", "Email"],
] as const;
const socialFields = [
	["linkedinUrl", "LinkedIn", "LinkedIn"],
	["facebookUrl", "Facebook", "Facebook"],
	["twitterUrl", "X / Twitter", "X / Twitter"],
] as const;
const optionalFields = [
	["title", "职位", "Job title"],
	["gender", "性别", "Gender"],
	["notes", "联系人备注", "Contact notes"],
] as const;
const contactFields = [...basicFields, ...socialFields, ...optionalFields];
const emailSchema = z.email();

export function MailContactCard({
	contactId,
	onSaved,
}: {
	contactId: string;
	onSaved: () => Promise<unknown>;
}) {
	const { language, t } = useLanguage();
	const trpc = useTRPC();
	const [open, setOpen] = useState(false);
	const [editing, setEditing] = useState<Contact | null>(null);
	const editingRef = useRef(false);
	const trigger = useRef<HTMLButtonElement>(null);
	const access = useRecordAccess("contact", contactId, open || !!editing);
	const contact = useQuery({
		...trpc.contacts.byId.queryOptions({ id: contactId }),
		enabled: (open || !!editing) && access.can("read"),
	});
	const fields = useCustomerFields(
		contact.data?.company?.poolState === "PUBLIC" ? "customer_pool" : "company",
	);
	const record =
		access.can("read") && !contact.isError ? contact.data : undefined;
	const label = localizeUiText(language, "查看联系人", "View contact");
	const name =
		record &&
		contactDisplayName({
			firstName: fields.can("contact.firstName") ? record.firstName : "",
			lastName: fields.can("contact.lastName") ? record.lastName : null,
			nickname: fields.can("contact.nickname") ? record.nickname : null,
		});

	return (
		<>
			<Popover open={open} onOpenChange={setOpen}>
				<PopoverTrigger asChild>
					<button
						ref={trigger}
						type="button"
						className="cursor-pointer rounded-sm text-primary hover:underline focus-visible:outline-2 focus-visible:outline-ring"
					>
						{label}
					</button>
				</PopoverTrigger>
				<PopoverContent
					aria-label={label}
					align="end"
					sideOffset={6}
					className="w-64 max-w-[calc(100vw-2rem)] gap-2 p-3"
					onCloseAutoFocus={(event) => {
						if (editingRef.current) event.preventDefault();
					}}
				>
					{record ? (
						<>
							<div className="flex items-center justify-between gap-2">
								<span className="text-xs text-muted-foreground">
									{localizeUiText(language, "已匹配联系人", "Matched contact")}
								</span>
								{access.can("update") && (
									<Button
										type="button"
										size="xs"
										variant="outline"
										onClick={() => {
											editingRef.current = true;
											setEditing(record);
											setOpen(false);
										}}
									>
										{t("common.edit")}
									</Button>
								)}
							</div>
							<strong className="wrap-anywhere text-sm">
								{name || t("contact.title")}
							</strong>
							{fields.can("contact.email") && record.email && (
								<div className="flex gap-2 text-xs">
									<span className="shrink-0 text-muted-foreground">
										{t("contact.email")}
									</span>
									<span className="wrap-anywhere">{record.email}</span>
								</div>
							)}
						</>
					) : (
						<p role="status" className="text-xs text-muted-foreground">
							{!access.can("read")
								? localizeUiText(
										language,
										access.reason,
										"Unable to read the contact with the current permissions.",
									)
								: contact.isError
									? contact.error.message
									: t("common.loading")}
						</p>
					)}
				</PopoverContent>
			</Popover>
			{editing && (
				<MailContactEditor
					contact={editing}
					canUpdate={access.can("read") && access.can("update")}
					onSaved={onSaved}
					onReturnFocus={() => trigger.current?.focus({ preventScroll: true })}
					onClose={() => {
						editingRef.current = false;
						setEditing(null);
					}}
				/>
			)}
		</>
	);
}

function MailContactEditor({
	contact,
	canUpdate,
	onSaved,
	onReturnFocus,
	onClose,
}: {
	contact: Contact;
	canUpdate: boolean;
	onSaved: () => Promise<unknown>;
	onReturnFocus: () => void;
	onClose: () => void;
}) {
	const { language, t } = useLanguage();
	const trpc = useTRPC();
	const cache = useCrmCache();
	const fields = useCustomerFields(
		contact.company?.poolState === "PUBLIC" ? "customer_pool" : "company",
	);
	const formId = useId();
	const initialPhone = splitLeadPhone(contact.phone ?? "");
	const [code, setCode] = useState(initialPhone?.phoneCode ?? "");
	const [phone, setPhone] = useState(
		initialPhone?.phone ?? contact.phone ?? "",
	);
	const [expanded, setExpanded] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const duplicate = useCustomerDuplicateConfirmation<ContactUpdate>(
		(input, duplicateConfirmation) => {
			if (canUpdate && !update.isPending)
				update.mutate({
					...input,
					data: { ...input.data, duplicateConfirmation },
				});
		},
	);
	const editLabel = localizeUiText(language, "编辑联系人", "Edit contact");
	const update = useMutation(
		trpc.contacts.update.mutationOptions({
			onSuccess: async () => {
				await Promise.all([cache.contact(contact.id), onSaved()]);
				toast.success(
					localizeUiText(language, "联系人资料已保存", "Contact saved"),
				);
				onClose();
			},
			onError: (failure, input) => {
				if (!duplicate.handle(failure, input)) setError(failure.message);
			},
		}),
	);
	const renderField = ([name, zh, en]: (typeof contactFields)[number]) => {
		const key = `contact.${name}`;
		if (!fields.can(key)) return null;
		const id = `${formId}-${name}`;
		const props = {
			id,
			name,
			defaultValue: contact[name] ?? "",
			readOnly: !fields.can(key, "update"),
		};
		return (
			<Field key={name} className="min-w-0 gap-1.5">
				<FieldLabel htmlFor={id}>{localizeUiText(language, zh, en)}</FieldLabel>
				{name === "notes" ? (
					<Textarea {...props} rows={3} />
				) : (
					<Input
						{...props}
						inputMode={name === "email" ? "email" : undefined}
					/>
				)}
			</Field>
		);
	};
	const pending = update.isPending;
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !pending) onClose();
			}}
		>
			<DialogContent
				size="matching"
				scrollable
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					onReturnFocus();
				}}
			>
				<DialogHeader>
					<DialogTitle>{editLabel}</DialogTitle>
					<DialogDescription className="sr-only">
						{localizeUiText(
							language,
							"更新这封邮件已匹配的联系人资料。",
							"Update the contact matched to this email.",
						)}
					</DialogDescription>
				</DialogHeader>
				<form
					id={formId}
					onSubmit={(event) => {
						event.preventDefault();
						if (!canUpdate || pending) return;
						const values = new FormData(event.currentTarget);
						const data: ContactUpdate["data"] = {};
						for (const [name] of contactFields) {
							const value = values.get(name);
							if (
								typeof value === "string" &&
								fields.can(`contact.${name}`, "update") &&
								value.trim() !== (contact[name] ?? "").trim()
							) {
								data[name] = value.trim();
							}
						}
						if (data.email && !emailSchema.safeParse(data.email).success) {
							setError(
								localizeUiText(
									language,
									"请输入有效的邮箱地址。",
									"Enter a valid email address.",
								),
							);
							return;
						}
						if (
							fields.can("contact.phone", "update") &&
							(phone !== (initialPhone?.phone ?? contact.phone ?? "") ||
								code !== (initialPhone?.phoneCode ?? ""))
						) {
							const number = phone.trim();
							data.phone =
								number && code && !/^(\+|00)/.test(number)
									? `${code} ${number}`
									: number;
						}
						if (!Object.keys(data).length) {
							onClose();
							return;
						}
						setError(null);
						update.mutate({ id: contact.id, data });
					}}
				>
					<fieldset disabled={!canUpdate || pending} className="grid gap-3">
						{basicFields.map(renderField)}
						{socialFields.some(([field]) => fields.can(`contact.${field}`)) && (
							<fieldset className="grid gap-2 rounded-md border px-3 pt-1 pb-3 sm:grid-cols-3">
								<legend className="px-1 text-xs text-muted-foreground">
									{localizeUiText(language, "社交平台", "Social profiles")}
								</legend>
								{socialFields.map(renderField)}
							</fieldset>
						)}
						{fields.can("contact.phone") && (
							<fieldset
								disabled={!fields.can("contact.phone", "update")}
								className="grid min-w-0 gap-1.5"
							>
								<FieldLabel htmlFor={`${formId}-phone`}>
									{localizeUiText(language, "联系电话", "Contact phone")}
								</FieldLabel>
								<MailPhoneFields
									className="grid grid-cols-[auto_minmax(0,1fr)] gap-2"
									id={`${formId}-phone`}
									code={code}
									phone={phone}
									onCode={setCode}
									onPhone={setPhone}
									disabled={
										pending ||
										!canUpdate ||
										!fields.can("contact.phone", "update")
									}
								/>
							</fieldset>
						)}
						<Button
							type="button"
							variant="ghost"
							size="sm"
							aria-expanded={expanded}
							className="justify-self-start"
							onClick={() => setExpanded(!expanded)}
						>
							{expanded
								? localizeUiText(language, "收起", "Collapse")
								: localizeUiText(
										language,
										"展开全部（选填）",
										"Show all optional fields",
									)}
						</Button>
						<div hidden={!expanded} className="space-y-3">
							{optionalFields.map(renderField)}
						</div>
					</fieldset>
				</form>
				{error && (
					<Alert variant="destructive">
						<AlertDescription>{error}</AlertDescription>
					</Alert>
				)}
				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						disabled={pending}
						onClick={onClose}
					>
						{t("common.cancel")}
					</Button>
					<Button
						type="submit"
						form={formId}
						disabled={!canUpdate || pending || fields.pending || fields.failed}
					>
						{pending ? t("common.loading") : t("common.confirm")}
					</Button>
				</DialogFooter>
				{duplicate.dialog}
			</DialogContent>
		</Dialog>
	);
}

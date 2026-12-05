"use client";

import Add from "@carbon/icons-react/es/Add";
import { contactDisplayName } from "@crm/db/contact-display-name";
import { Button } from "@crm/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Icon } from "@crm/ui/components/icon";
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
	SheetClose,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
	SheetTrigger,
} from "@crm/ui/components/sheet";
import { Spinner } from "@crm/ui/components/spinner";
import { useMutation, useQuery } from "@tanstack/react-query";
import { parseAsBoolean, useQueryState } from "nuqs";
import { useId, useState } from "react";
import { toast } from "sonner";
import {
	BuiltinFieldNotice,
	RequiredBuiltinInputs,
} from "@/components/crm/customer-builtin-field-inputs";
import { useCustomerDuplicateConfirmation } from "@/components/crm/customer-duplicate-confirmation";
import { useOpenRecord } from "@/components/crm/record-sheet/record-stack";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs } from "@/lib/trpc/types";
import { useAccess } from "@/lib/use-access";
import {
	CustomerFieldGate,
	useCustomerFields,
} from "@/lib/use-customer-fields";

const NONE = "none";

export function CreateContactSheet({
	companyId,
	companyName,
	icon = false,
}: {
	companyId?: string;
	companyName?: string;
	icon?: boolean;
}) {
	const access = useAccess();
	const fields = useCustomerFields();
	const { t } = useLanguage();
	const openRecord = useOpenRecord();
	const trpc = useTRPC();
	const cache = useCrmCache();

	const [open, setOpen] = useQueryState(
		"new",
		parseAsBoolean.withDefault(false),
	);
	const [firstName, setFirstName] = useState("");
	const [nickname, setNickname] = useState<string>();
	const [lastName, setLastName] = useState("");
	const [email, setEmail] = useState("");
	const [title, setTitle] = useState("");
	const [extra, setExtra] = useState<
		Partial<
			Record<"phone" | "linkedinUrl" | "facebookUrl" | "twitterUrl", string>
		>
	>({});
	const [company, setCompany] = useState(companyId ?? NONE);
	const [ownerId, setOwnerId] = useState(NONE);

	const firstNameId = useId();
	const nicknameId = useId();
	const lastNameId = useId();
	const emailId = useId();
	const titleId = useId();
	const missingBuiltin = fields.missingBuiltin("contact", {
		...extra,
		nickname,
		lastName,
		email,
		title,
	});

	const users = useQuery(trpc.users.list.queryOptions());
	const companies = useQuery(trpc.companies.options.queryOptions({ q: "" }));
	const preselectedCompany =
		companyId &&
		companyName &&
		!(companies.data ?? []).some((option) => option.id === companyId)
			? { id: companyId, name: companyName }
			: null;

	const duplicate = useCustomerDuplicateConfirmation<
		RouterInputs["contacts"]["create"]
	>((input, duplicateConfirmation) =>
		create.mutate({ ...input, duplicateConfirmation }),
	);
	const create = useMutation(
		trpc.contacts.create.mutationOptions({
			onSuccess: async (contact) => {
				duplicate.clear();
				await cache.contact(contact.id);
				toast.success(
					t("common.added", {
						name: contactDisplayName(contact) || email,
					}),
				);
				await setOpen(null);
				setFirstName("");
				setNickname(undefined);
				setLastName("");
				setEmail("");
				setTitle("");
				setExtra({});
				openRecord({ kind: "contact", id: contact.id });
			},
			onError: (error, input) => {
				if (!duplicate.handle(error, input)) toast.error(error.message);
			},
		}),
	);

	return (
		<Sheet
			open={open}
			onOpenChange={(next) => {
				if (!next) duplicate.clear();
				void setOpen(next || null);
			}}
		>
			<SheetTrigger asChild>
				<Button
					variant={icon ? "ghost" : "default"}
					size={icon ? "icon-sm" : "default"}
					disabled={!access.can("contact", "create")}
					title={
						!access.can("contact", "create")
							? access.reason
							: icon
								? t("contact.add")
								: undefined
					}
					aria-label={icon ? t("contact.add") : undefined}
				>
					{icon ? (
						<Icon icon={Add} />
					) : (
						<>
							<Icon icon={Add} data-icon="inline-start" />
							{t("contact.new")}
						</>
					)}
				</Button>
			</SheetTrigger>
			<SheetContent side="right" closeLabel={t("common.close")}>
				{duplicate.dialog}
				<SheetHeader>
					<SheetTitle>{t("contact.new")}</SheetTitle>
					<SheetDescription>{t("contact.description")}</SheetDescription>
				</SheetHeader>

				<form
					id="create-contact"
					className="flex-1 overflow-y-auto px-4"
					onSubmit={(event) => {
						event.preventDefault();
						if (fields.pending || fields.failed || missingBuiltin.length)
							return;
						create.mutate({
							...Object.fromEntries(
								Object.entries(extra).filter(
									([key]) =>
										fields.can(`contact.${key}`, "create") &&
										fields.required(`contact.${key}`),
								),
							),
							firstName,
							nickname: fields.can("contact.nickname", "create")
								? nickname
								: undefined,
							lastName: fields.can("contact.lastName", "create")
								? lastName || undefined
								: undefined,
							email: fields.can("contact.email", "create")
								? email || undefined
								: undefined,
							title: fields.can("contact.title", "create")
								? title || undefined
								: undefined,
							companyId: company === NONE ? null : company,
							ownerId: ownerId === NONE ? null : ownerId,
						});
					}}
				>
					<FieldGroup>
						<CustomerFieldGate field="contact.nickname" action="create">
							<Field>
								<FieldLabel htmlFor={nicknameId}>
									{t("contact.nickname")}
								</FieldLabel>
								<Input
									id={nicknameId}
									value={nickname ?? ""}
									onChange={(event) => setNickname(event.target.value)}
									autoComplete="off"
									maxLength={200}
								/>
							</Field>
						</CustomerFieldGate>
						<Field>
							<FieldLabel htmlFor={firstNameId}>
								{t("contact.firstName")}
							</FieldLabel>
							<Input
								id={firstNameId}
								value={firstName}
								onChange={(event) => setFirstName(event.target.value)}
								autoComplete="off"
							/>
						</Field>

						<CustomerFieldGate field="contact.lastName" action="create">
							<Field>
								<FieldLabel htmlFor={lastNameId}>
									{t("contact.lastName")}
								</FieldLabel>
								<Input
									id={lastNameId}
									value={lastName}
									onChange={(event) => setLastName(event.target.value)}
									autoComplete="off"
								/>
							</Field>
						</CustomerFieldGate>

						<CustomerFieldGate field="contact.email" action="create">
							<Field>
								<FieldLabel htmlFor={emailId}>{t("contact.email")}</FieldLabel>
								<Input
									id={emailId}
									type="email"
									required={
										!firstName.trim() || fields.required("contact.email")
									}
									value={email}
									onChange={(event) => setEmail(event.target.value)}
									autoComplete="off"
								/>
							</Field>
						</CustomerFieldGate>

						<CustomerFieldGate field="contact.title" action="create">
							<Field>
								<FieldLabel htmlFor={titleId}>
									{t("contact.titleField")}
								</FieldLabel>
								<Input
									id={titleId}
									value={title}
									onChange={(event) => setTitle(event.target.value)}
									placeholder="Head of Security"
									autoComplete="off"
								/>
							</Field>
						</CustomerFieldGate>

						<RequiredBuiltinInputs
							fields={
								["phone", "linkedinUrl", "facebookUrl", "twitterUrl"] as const
							}
							prefix="contact."
							values={extra}
							onChange={(key, value) =>
								setExtra((current) => ({ ...current, [key]: value }))
							}
						/>
						<BuiltinFieldNotice fields={missingBuiltin} />
						<Field>
							<FieldLabel htmlFor="create-contact-company">
								{t("contact.company")}
							</FieldLabel>
							<Select value={company} onValueChange={setCompany}>
								<SelectTrigger id="create-contact-company">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value={NONE}>{t("common.noCompany")}</SelectItem>
									{preselectedCompany ? (
										<SelectItem value={preselectedCompany.id}>
											{preselectedCompany.name}
										</SelectItem>
									) : null}
									{(companies.data ?? []).map((option) => (
										<SelectItem key={option.id} value={option.id}>
											{option.name}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>

						<Field>
							<FieldLabel htmlFor="create-contact-owner">
								{t("contact.owner")}
							</FieldLabel>
							<Select value={ownerId} onValueChange={setOwnerId}>
								<SelectTrigger id="create-contact-owner">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value={NONE}>{t("common.unassigned")}</SelectItem>
									{(users.data ?? []).map((user) => (
										<SelectItem key={user.id} value={user.id}>
											{user.name}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
					</FieldGroup>
				</form>

				<SheetFooter>
					<Button
						type="submit"
						form="create-contact"
						disabled={
							!access.can("contact", "create") ||
							create.isPending ||
							fields.pending ||
							fields.failed ||
							missingBuiltin.length > 0 ||
							(firstName.trim() === "" &&
								(!fields.can("contact.email", "create") || email.trim() === ""))
						}
					>
						{create.isPending ? <Spinner /> : null}
						{t("contact.add")}
					</Button>
					<SheetClose asChild>
						<Button variant="outline">{t("common.cancel")}</Button>
					</SheetClose>
				</SheetFooter>
			</SheetContent>
		</Sheet>
	);
}

"use client";

import { Button } from "@crm/ui/components/button";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { MailPhoneFields } from "./mail-customer-research";

export type AddressBookRow = {
	phoneCode?: string;
	phone?: string;
	notes?: string;
	id: string;
	name: string;
	email: string;
	groupName: string;
	version: number;
	scope: "PERSONAL" | "TEAM";
};

export function MailAddressBookEditor({
	scope,
	initial,
	onSaved,
	onCancel,
}: {
	scope: "PERSONAL" | "TEAM";
	initial?: AddressBookRow;
	onSaved: () => void;
	onCancel: () => void;
}) {
	const { language } = useLanguage();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const id = useId();
	const [name, setName] = useState(initial?.name ?? "");
	const [email, setEmail] = useState(initial?.email ?? "");
	const [groupName, setGroup] = useState(initial?.groupName ?? "");
	const [phoneCode, setPhoneCode] = useState(initial?.phoneCode ?? "");
	const [phone, setPhone] = useState(initial?.phone ?? "");
	const [notes, setNotes] = useState(initial?.notes ?? "");
	const save = useMutation(
		trpc.mailContacts.save.mutationOptions({ onSuccess: onSaved }),
	);
	return (
		<fieldset
			data-slot="mail-address-editor"
			aria-label={text("通讯录联系人", "Address book contact")}
		>
			<Field>
				<FieldLabel htmlFor={`${id}-name`}>
					{text("昵称", "Nickname")}
				</FieldLabel>
				<Input
					id={`${id}-name`}
					value={name}
					onChange={(e) => setName(e.target.value)}
					maxLength={200}
				/>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${id}-email`}>{text("邮箱", "Email")}</FieldLabel>
				<Input
					id={`${id}-email`}
					type="email"
					value={email}
					onChange={(e) => setEmail(e.target.value)}
					maxLength={320}
				/>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${id}-group`}>{text("分组", "Group")}</FieldLabel>
				<Input
					id={`${id}-group`}
					value={groupName}
					onChange={(e) => setGroup(e.target.value)}
					maxLength={100}
				/>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${id}-phone`}>{text("电话", "Phone")}</FieldLabel>
				<MailPhoneFields
					id={`${id}-phone`}
					code={phoneCode}
					phone={phone}
					onCode={setPhoneCode}
					onPhone={setPhone}
				/>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${id}-notes`}>{text("备注", "Notes")}</FieldLabel>
				<Textarea
					id={`${id}-notes`}
					maxLength={4000}
					value={notes}
					onChange={(event) => setNotes(event.target.value)}
				/>
			</Field>
			{save.isError ? <p role="alert">{save.error.message}</p> : null}
			<div data-slot="mail-contact-filter-actions">
				<Button
					type="button"
					variant="outline"
					disabled={save.isPending}
					onClick={onCancel}
				>
					{text("取消编辑", "Cancel editing")}
				</Button>
				<Button
					type="button"
					disabled={save.isPending || !name.trim() || !email.trim()}
					onClick={() =>
						save.mutate({
							scope,
							name,
							email,
							groupName,
							phoneCode,
							phone,
							notes,
							...(initial ? { id: initial.id, version: initial.version } : {}),
						})
					}
				>
					{text("保存联系人", "Save contact")}
				</Button>
			</div>
		</fieldset>
	);
}

"use client";

import { PartnerProfileForm } from "@/components/partner-profile-form";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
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
	SheetBody,
	SheetContent,
	SheetFooter,
	SheetHeader,
	SheetTitle,
} from "@crm/ui/components/sheet";
import { Textarea } from "@crm/ui/components/textarea";
import { type ReactNode, useId, useState } from "react";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";

export const supplierStatuses = [
	["lead", "线索"],
	["intent", "洽谈中"],
	["deal", "已合作"],
	["archived", "已归档"],
] as const;
export type SupplierStatus = (typeof supplierStatuses)[number][0];
export type SupplierDetailRow = RouterOutputs["suppliers"]["detail"];

export function supplierStatusLabel(status: string) {
	return supplierStatuses.find(([key]) => key === status)?.[1] ?? status;
}

export function SupplierChoice<T extends string>({
	name,
	label,
	value,
	options,
	onChange,
	id,
}: {
	name?: string;
	label: string;
	value?: T;
	options: readonly (readonly [T, string])[];
	onChange?: (value: T) => void;
	id?: string;
}) {
	return (
		<Select
			name={name}
			value={onChange ? value : undefined}
			defaultValue={onChange ? undefined : value}
			onValueChange={onChange}
		>
			<SelectTrigger aria-label={label} id={id}>
				<SelectValue placeholder={label} />
			</SelectTrigger>
			<SelectContent>
				{options.map(([key, text]) => (
					<SelectItem key={key} value={key}>
						{text}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

export type RecordField = readonly [
	name: string,
	label: string,
	kind?: "text" | "textarea" | "number" | "date" | "checkbox",
	required?: boolean,
];

export function RecordFields({
	fields,
	values = {},
}: {
	fields: readonly RecordField[];
	values?: Record<string, string | number | boolean | null>;
}) {
	const prefix = useId();
	return fields.map(([name, label, kind = "text", required]) => {
		const id = `${prefix}-${name}`;
		const value = values[name];
		return (
			<Field
				key={name}
				orientation={kind === "checkbox" ? "horizontal" : "vertical"}
			>
				<FieldLabel htmlFor={id}>{label}</FieldLabel>
				{kind === "textarea" ? (
					<Textarea
						name={name}
						id={id}
						defaultValue={String(value ?? "")}
						required={required}
					/>
				) : kind === "checkbox" ? (
					<input
						name={name}
						type="checkbox"
						id={id}
						defaultChecked={value === true}
					/>
				) : (
					<Input
						name={name}
						id={id}
						type={kind}
						defaultValue={String(value ?? "")}
						required={required}
					/>
				)}
			</Field>
		);
	});
}

export function fieldValue(form: FormData, name: string) {
	return String(form.get(name) ?? "");
}

export function recordValues<T extends string>(
	data: FormData,
	keys: readonly T[],
): Record<T, string> {
	return Object.fromEntries(
		keys.map((key) => [key, fieldValue(data, key)]),
	) as Record<T, string>;
}

export function RecordSheet({
	title,
	action = "保存",
	cancel,
	save,
	children,
}: {
	title: string;
	action?: string;
	cancel: () => void;
	save: (data: FormData) => Promise<void>;
	children: ReactNode;
}) {
	const [pending, setPending] = useState(false);
	const [error, setError] = useState("");
	const [trigger] = useState(() =>
		typeof document === "undefined" ? null : document.activeElement,
	);
	const id = useId();
	return (
		<Sheet
			open
			onOpenChange={(open) => {
				if (!open && !pending) cancel();
			}}
		>
			<SheetContent
				aria-describedby={undefined}
				closeLabel="关闭"
				onCloseAutoFocus={(event) => {
					if (trigger instanceof HTMLElement && trigger.isConnected) {
						event.preventDefault();
						trigger.focus();
					}
				}}
			>
				<SheetHeader>
					<SheetTitle>{title}</SheetTitle>
				</SheetHeader>
				<SheetBody>
					<form
						id={id}
						onSubmit={async (event) => {
							event.preventDefault();
							if (pending) return;
							const data = new FormData(event.currentTarget);
							setPending(true);
							setError("");
							try {
								await save(data);
								cancel();
							} catch (error) {
								setError(
									error instanceof Error ? error.message : "保存失败，请重试",
								);
							} finally {
								setPending(false);
							}
						}}
					>
						<FieldGroup>
							{children}
							{error ? (
								<Alert variant="destructive">
									<AlertDescription>{error}</AlertDescription>
								</Alert>
							) : null}
						</FieldGroup>
					</form>
				</SheetBody>
				<SheetFooter>
					<Button variant="outline" onClick={cancel} disabled={pending}>
						取消
					</Button>
					<Button type="submit" form={id} disabled={pending}>
						{pending ? "正在保存…" : action}
					</Button>
				</SheetFooter>
			</SheetContent>
		</Sheet>
	);
}

export function SupplierEditor({
	row,
	cancel,
	save,
}: {
	row?: SupplierDetailRow;
	cancel: () => void;
	save: (input: RouterInputs["suppliers"]["save"]) => Promise<void>;
}) {
	const form = (
		<PartnerProfileForm
			kind="supplier"
			row={row}
			onCancel={cancel}
			onSave={async (values) => {
				await save({
					...values,
					id: row?.id,
					version: row?.version,
					status: row ? (values.status as SupplierStatus) : undefined,
					paymentNetDays: values.paymentNetDays
						? Number(values.paymentNetDays)
						: null,
				});
				if (row) cancel();
			}}
		/>
	);
	if (!row) return form;
	return (
		<Sheet
			open
			onOpenChange={(open) => {
				if (!open) cancel();
			}}
		>
			<SheetContent closeLabel="关闭" aria-describedby={undefined}>
				<SheetHeader>
					<SheetTitle>编辑供应商</SheetTitle>
				</SheetHeader>
				<SheetBody>{form}</SheetBody>
			</SheetContent>
		</Sheet>
	);
}

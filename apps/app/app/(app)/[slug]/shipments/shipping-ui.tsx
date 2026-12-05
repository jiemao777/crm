"use client";

import { grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { ListSearch } from "@crm/ui/components/list-workspace";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Textarea } from "@crm/ui/components/textarea";
import { type ComponentProps, useId } from "react";
import { useLanguage } from "@/lib/i18n";
import { useAccess } from "@/lib/use-access";
import {
	type ShippingKey,
	shipmentMethods,
	shipmentStatuses,
	shippingCopy,
} from "./shipping-copy";

type Resource = "shipment" | "logistics";

export function useShippingCopy() {
	const { language } = useLanguage();
	return (key: ShippingKey) => shippingCopy(language, key);
}

export function useShippingAccess(resource: Resource) {
	const { permission, pending, retry } = useAccess();
	const grants = permission?.grants ?? [];
	return {
		read: grantScopes(grants, resource, "read").length > 0,
		create: grantScopes(grants, resource, "create").length > 0,
		pending,
		loaded: Boolean(permission),
		retry,
	};
}

export function ShippingAccessNotice({
	access,
}: {
	access: ReturnType<typeof useShippingAccess>;
}) {
	const copy = useShippingCopy();
	if (access.pending) return <LoadingShipping />;
	return (
		<ShippingError
			message={copy(access.loaded ? "accessDenied" : "accessFailed")}
			retry={access.loaded ? undefined : access.retry}
		/>
	);
}

export function ShippingHeading({ label }: { label: ShippingKey }) {
	return useShippingCopy()(label);
}

export function LoadingShipping() {
	return <p role="status">{useShippingCopy()("loading")}</p>;
}

export function ShippingError({
	message,
	retry,
}: {
	message: string;
	retry?: () => unknown;
}) {
	const { t } = useLanguage();
	return (
		<Alert variant="destructive">
			<AlertDescription>
				{message}
				{retry ? (
					<Button variant="link" type="button" onClick={() => void retry()}>
						{t("common.retry")}
					</Button>
				) : null}
			</AlertDescription>
		</Alert>
	);
}

export function ShipmentStatus({ status }: { status: string }) {
	const copy = useShippingCopy();
	const label = shipmentStatuses[status as keyof typeof shipmentStatuses];
	return <Badge variant="secondary">{label ? copy(label) : status}</Badge>;
}

export function ShipmentMethod({ method }: { method: string | null }) {
	const copy = useShippingCopy();
	const label = shipmentMethods[method as keyof typeof shipmentMethods];
	return label ? copy(label) : (method ?? "—");
}

export function ShippingSelect<T extends string>({
	id,
	label,
	value,
	choices,
	onChange,
}: {
	id?: string;
	label: string;
	value: T;
	choices: readonly { value: T; label: string }[];
	onChange: (next: T) => void;
}) {
	return (
		<Select value={value} onValueChange={onChange}>
			<SelectTrigger id={id} aria-label={label}>
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				{choices.map((choice) => (
					<SelectItem key={choice.value} value={choice.value}>
						{choice.label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

export function ShippingSearch({
	label,
	onSearch,
}: {
	label: string;
	onSearch: (search: string) => void;
}) {
	const { t } = useLanguage();
	return (
		<ListSearch
			onSubmit={(event) => {
				event.preventDefault();
				onSearch(formText(new FormData(event.currentTarget), "q") ?? "");
			}}
		>
			<Input
				name="q"
				type="search"
				maxLength={100}
				aria-label={label}
				placeholder={label}
			/>
			<Button type="submit" variant="outline">
				{t("common.search")}
			</Button>
		</ListSearch>
	);
}

export function ShippingField({
	label,
	multiline,
	...props
}: ComponentProps<typeof Input> & { label: string; multiline?: boolean }) {
	const id = useId();
	return (
		<Field>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			{multiline ? (
				<Textarea
					id={id}
					name={props.name}
					defaultValue={props.defaultValue}
					maxLength={props.maxLength}
					disabled={props.disabled}
				/>
			) : (
				<Input id={id} {...props} />
			)}
		</Field>
	);
}

export function formText(form: FormData, name: string) {
	return String(form.get(name) ?? "").trim() || null;
}

export function shipmentDateKey(date?: string | Date | null) {
	return date instanceof Date
		? date.toISOString().slice(0, 10)
		: (date?.slice(0, 10) ?? "");
}

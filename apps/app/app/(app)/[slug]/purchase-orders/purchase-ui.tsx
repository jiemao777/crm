"use client";

import { grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Field, FieldDescription, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { SearchableSelect } from "@crm/ui/components/searchable-select";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Textarea } from "@crm/ui/components/textarea";
import { useQuery } from "@tanstack/react-query";
import { type ComponentProps, useDeferredValue, useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";
import {
	type PurchaseCopyKey,
	purchaseCopy,
	purchaseStatuses,
} from "./purchase-copy";

export function usePurchaseCopy() {
	const { language } = useLanguage();
	return (key: PurchaseCopyKey, values?: Record<string, string | number>) =>
		purchaseCopy(language, key, values);
}

export function usePurchasePermissions() {
	const { permission, pending, retry } = useAccess();
	const copy = usePurchaseCopy();
	const grants = permission?.grants ?? [];
	return {
		read: grantScopes(grants, "purchase_order", "read").length > 0,
		create:
			grantScopes(grants, "purchase_order", "create").length > 0 &&
			grantScopes(grants, "supplier", "read").includes("all"),
		pending,
		message: pending
			? copy("loading")
			: permission
				? copy("noAccess")
				: copy("accessError"),
		retry: !pending && !permission ? retry : undefined,
	};
}

export function PurchasePermissionsNotice({
	access,
}: {
	access: ReturnType<typeof usePurchasePermissions>;
}) {
	return access.pending ? (
		<p role="status">{access.message}</p>
	) : (
		<PurchaseError message={access.message} retry={access.retry} />
	);
}

export function PurchaseHeading({ label }: { label: PurchaseCopyKey }) {
	const copy = usePurchaseCopy();
	return copy(label);
}

export function PurchaseError({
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

export function PurchaseStatus({ status }: { status: string }) {
	const copy = usePurchaseCopy();
	const label = purchaseStatuses[status as keyof typeof purchaseStatuses];
	return <Badge variant="secondary">{label ? copy(label) : status}</Badge>;
}

export function PurchaseSelect<T extends string>({
	label,
	value,
	choices,
	onChange,
	field = false,
	placeholder,
}: {
	label: string;
	value: T;
	choices: readonly { value: T; label: string }[];
	onChange: (next: T) => void;
	field?: boolean;
	placeholder?: string;
}) {
	const id = useId();
	const select = (
		<Select value={value} onValueChange={onChange}>
			<SelectTrigger
				id={id}
				aria-label={label}
				className={field ? "w-full" : undefined}
			>
				<SelectValue placeholder={placeholder} />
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
	return field ? (
		<Field>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			{select}
		</Field>
	) : (
		select
	);
}

export function PurchaseInput({
	label,
	hint,
	multiline,
	...props
}: ComponentProps<typeof Input> & {
	label: string;
	hint?: string;
	multiline?: boolean;
}) {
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
					required={props.required}
					disabled={props.disabled}
				/>
			) : (
				<Input
					id={id}
					aria-describedby={hint ? `${id}-help` : undefined}
					{...props}
				/>
			)}
			{hint ? (
				<FieldDescription id={`${id}-help`}>{hint}</FieldDescription>
			) : null}
		</Field>
	);
}

const lookups = {
	suppliers: { query: "supplierQuery", search: "findSupplier" },
	products: { query: "productQuery", search: "findProduct" },
	salesItems: { query: "salesQuery", search: "findSalesLine" },
	approvers: { query: "approverQuery", search: "findApprover" },
} as const;

export type PurchaseOption = {
	id: string;
	name: string;
	code?: string | null;
	orderNumber?: string | null;
	sku?: string | null;
	productId?: string | null;
	unit?: string | null;
};

function optionLabel(option: PurchaseOption) {
	return [option.orderNumber, option.name, option.code || option.sku]
		.filter(Boolean)
		.join(" · ");
}

export function PurchaseLookup({
	kind,
	label,
	value,
	onChange,
	empty,
	exclude = [],
	disabled,
}: {
	kind: keyof typeof lookups;
	label: string;
	value?: PurchaseOption | null;
	onChange: (option: PurchaseOption | null) => void;
	empty?: PurchaseCopyKey;
	exclude?: string[];
	disabled?: boolean;
}) {
	const trpc = useTRPC();
	const copy = usePurchaseCopy();
	const id = useId();
	const [search, setSearch] = useState("");
	const query = useDeferredValue(search.trim()).slice(0, 100);
	const lookup = lookups[kind];
	const options = useQuery({
		...trpc.purchaseOrders.options.queryOptions({ [lookup.query]: query }),
		enabled: !disabled,
	});
	const available: PurchaseOption[] = options.data?.[kind] ?? [];
	const matching = available.filter((option) => !exclude.includes(option.id));
	return (
		<Field>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<SearchableSelect
				id={id}
				label={label}
				value={value?.id ?? ""}
				selectedLabel={value ? optionLabel(value) : undefined}
				options={matching.map((option) => ({
					value: option.id,
					label: optionLabel(option),
				}))}
				onValueChange={(next) => {
					const choice = matching.find((option) => option.id === next);
					if (choice) onChange(choice);
				}}
				onSearchChange={setSearch}
				placeholder={copy(empty ?? "choose")}
				searchLabel={copy(lookup.search)}
				emptyLabel={copy(
					options.isError
						? "optionsError"
						: options.isPending
							? "loadingOptions"
							: "noMatches",
				)}
				disabled={disabled}
			/>
			{empty && value ? (
				<Button
					type="button"
					variant="link"
					size="sm"
					onClick={() => onChange(null)}
				>
					{copy("clear")}
				</Button>
			) : null}
		</Field>
	);
}

export function dateKey(input: string | Date | null | undefined) {
	if (!input) return "";
	return (typeof input === "string" ? input : input.toISOString()).slice(0, 10);
}

export function displayAmount(
	amount: string | number | null | undefined,
	currency?: string | null,
) {
	return amount == null
		? "—"
		: [currency, amount]
				.filter((value) => value != null && value !== "")
				.join(" ");
}

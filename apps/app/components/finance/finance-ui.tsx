"use client";

import { grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { SearchableSelect } from "@crm/ui/components/searchable-select";
import { useId } from "react";
import { useAccess } from "@/lib/use-access";
import { paymentRequestStatusLabels } from "./finance-labels";

export function useFinanceAccess() {
	const { can, permission, pending, retry } = useAccess();
	const grants = permission?.grants ?? [];
	const has = (
		resource: Parameters<typeof grantScopes>[1],
		action: Parameters<typeof grantScopes>[2],
		all = false,
	) => {
		const scopes = grantScopes(grants, resource, action);
		return all ? scopes.includes("all") : scopes.length > 0;
	};
	return {
		pending,
		failed: !pending && !permission,
		retry,
		requestRead:
			has("payment_request", "read") || has("supplier_payment", "read"),
		requestCreate: has("payment_request", "create"),
		receiptRead: has("receipt", "read", true),
		receiptCreate: has("receipt", "create", true),
		customerRead: can("company", "read"),
		reportRead: has("finance_report", "read", true),
	};
}

export function FinanceError({
	message,
	retry,
}: {
	message: string;
	retry?: () => unknown;
}) {
	return (
		<Alert variant="destructive">
			<AlertDescription>
				{message}
				{retry ? (
					<Button variant="link" type="button" onClick={() => void retry()}>
						重试
					</Button>
				) : null}
			</AlertDescription>
		</Alert>
	);
}

export function FinanceAccessNotice({
	access,
	needsCustomers = false,
}: {
	needsCustomers?: boolean;
	access: ReturnType<typeof useFinanceAccess>;
}) {
	if (access.pending) return <p role="status">正在读取权限</p>;
	return (
		<FinanceError
			message={
				access.failed
					? "权限读取失败，请重试"
					: needsCustomers && !access.customerRead
						? "请联系管理员分配客户读取范围，以查看对应客户的财务记录。"
						: "当前角色没有此页面的权限"
			}
			retry={access.failed ? access.retry : undefined}
		/>
	);
}

export function RequestStatusBadge({ status }: { status: string }) {
	const label =
		paymentRequestStatusLabels[
			status as keyof typeof paymentRequestStatusLabels
		];
	return (
		<Badge variant={status === "REJECTED" ? "destructive" : "secondary"}>
			{label ?? status}
		</Badge>
	);
}

export function money(
	amount: string | null | undefined,
	currency?: string | null,
) {
	if (amount == null || amount === "") return "—";
	const [whole = "0", fraction] = amount.replace(/^-/, "").split(".");
	const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	const decimals = (fraction ?? "").replace(/0+$/, "").padEnd(2, "0");
	const text = `${amount.startsWith("-") ? "-" : ""}${grouped}.${decimals}`;
	return currency ? `${currency} ${text}` : text;
}

export type LookupOption = { id: string; label: string };

export function FinanceLookup({
	label,
	value,
	options,
	onChange,
	onSearch,
	loading,
	error,
	clearable,
	disabled,
	placeholder = "请选择",
}: {
	label: string;
	value: LookupOption | null;
	options: LookupOption[];
	onChange: (option: LookupOption | null) => void;
	onSearch?: (query: string) => void;
	loading?: boolean;
	error?: boolean;
	clearable?: boolean;
	disabled?: boolean;
	placeholder?: string;
}) {
	const id = useId();
	return (
		<Field>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<SearchableSelect
				id={id}
				label={label}
				value={value?.id ?? ""}
				selectedLabel={value?.label}
				options={options.map((option) => ({
					value: option.id,
					label: option.label,
				}))}
				onValueChange={(next) => {
					const choice = options.find((option) => option.id === next);
					if (choice) onChange(choice);
				}}
				onSearchChange={onSearch ?? (() => undefined)}
				placeholder={placeholder}
				searchLabel={`搜索${label}`}
				emptyLabel={
					error ? "选项读取失败" : loading ? "正在读取" : "没有匹配项"
				}
				disabled={disabled}
			/>
			{clearable && value ? (
				<Button
					type="button"
					variant="link"
					size="sm"
					onClick={() => onChange(null)}
				>
					清除
				</Button>
			) : null}
		</Field>
	);
}

export function today() {
	const now = new Date();
	const offset = now.getTimezoneOffset() * 60000;
	return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { CustomerCellSelect } from "@crm/ui/components/customer-cell-select";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

const UNSET = "__unset_business_type__";

type BusinessType = { id: string; name: string };

export function CustomerBusinessTypePicker({
	id,
	value,
	disabled = false,
	pending = false,
	variant = "select",
	onChange,
}: {
	id?: string;
	value: BusinessType | null;
	disabled?: boolean;
	pending?: boolean;
	variant?: "select" | "cell";
	onChange: (value: BusinessType | null) => void;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [open, setOpen] = useState(false);
	const query = useQuery({
		...trpc.customerSettings.businessTypeOptions.queryOptions(),
		enabled: variant === "select" || open,
	});
	const options = query.data ?? [];
	const display =
		value && !options.some((option) => option.id === value.id)
			? [value, ...options]
			: options;
	const unset = zh ? localizeUiText(language, "未设置") : "Not set";
	const select = (next: string) => {
		if (next === UNSET) onChange(null);
		else {
			const selected = options.find((option) => option.id === next);
			if (selected) onChange(selected);
		}
	};
	if (variant === "cell")
		return (
			<CustomerCellSelect
				label={localizeUiText(language, "编辑客户类型", "Edit business type")}
				display={value?.name ?? "—"}
				value={value?.id ?? UNSET}
				options={[
					{ value: UNSET, label: unset },
					...display.map((option) => ({
						value: option.id,
						label: option.name,
					})),
				]}
				open={open}
				onOpenChange={setOpen}
				onValueChange={select}
				disabled={disabled}
				pending={pending}
				loading={query.isPending}
				error={query.isError ? query.error.message : undefined}
			/>
		);
	if (query.isError)
		return (
			<Alert>
				<AlertDescription>{query.error.message}</AlertDescription>
				<Button
					variant="outline"
					disabled={query.isFetching}
					onClick={() => query.refetch()}
				>
					{zh ? localizeUiText(language, "重试") : "Retry"}
				</Button>
			</Alert>
		);
	return (
		<Select
			value={value?.id ?? UNSET}
			disabled={disabled || query.isPending}
			onValueChange={select}
		>
			<SelectTrigger id={id}>
				<SelectValue
					placeholder={
						zh
							? localizeUiText(language, "请选择客户类型")
							: "Select a business type"
					}
				/>
			</SelectTrigger>
			<SelectContent>
				<SelectItem value={UNSET}>{unset}</SelectItem>
				{display.map((option) => (
					<SelectItem key={option.id} value={option.id}>
						{option.name}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

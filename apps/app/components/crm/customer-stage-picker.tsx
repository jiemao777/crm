"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { CustomerCellSelect } from "@crm/ui/components/customer-cell-select";
import { CustomerStageBadge } from "@crm/ui/components/customer-stage-badge";
import { FieldDescription } from "@crm/ui/components/field";
import { SearchableSelect } from "@crm/ui/components/searchable-select";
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

const UNSET = "__unset_customer_stage__";

type Stage = { id: string; name: string; color: string };

export function CustomerStagePicker({
	id,
	value,
	disabled = false,
	pending = false,
	variant = "select",
	placeholder,
	settingsHref,
	onChange,
}: {
	id?: string;
	value: Stage | null;
	disabled?: boolean;
	pending?: boolean;
	variant?: "select" | "cell" | "search";
	placeholder?: string;
	settingsHref?: string;
	onChange: (value: Stage | null) => void;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [open, setOpen] = useState(false);
	const query = useQuery({
		...trpc.customerSettings.stageOptions.queryOptions(),
		enabled: variant !== "cell" || open,
	});
	const options = query.data ?? [];
	const display =
		value && !options.some((option) => option.id === value.id)
			? [value, ...options]
			: options;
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
				label={localizeUiText(language, "编辑客户阶段", "Edit customer stage")}
				display={<CustomerStageBadge name={value?.name} color={value?.color} />}
				value={value?.id ?? UNSET}
				options={[
					{ value: UNSET, label: <CustomerStageBadge /> },
					...display.map((option) => ({
						value: option.id,
						label: (
							<CustomerStageBadge name={option.name} color={option.color} />
						),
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
	if (variant === "search")
		return (
			<>
				<SearchableSelect
					id={id}
					label={localizeUiText(language, "客户阶段", "Customer stage")}
					searchLabel={localizeUiText(
						language,
						"搜索客户阶段",
						"Search customer stages",
					)}
					emptyLabel={localizeUiText(
						language,
						"没有可选阶段",
						"No stages available",
					)}
					value={value?.id ?? ""}
					onValueChange={select}
					disabled={disabled || query.isPending}
					placeholder={placeholder}
					options={[
						...(value
							? [
									{
										value: UNSET,
										label: localizeUiText(language, "未设置", "Not set"),
									},
								]
							: []),
						...display.map((option) => ({
							value: option.id,
							label: option.name,
							display: (
								<CustomerStageBadge name={option.name} color={option.color} />
							),
						})),
					]}
				/>
				{settingsHref && !query.isPending && options.length === 0 && (
					<FieldDescription>
						{localizeUiText(
							language,
							"暂无阶段配置。",
							"No stages are configured. ",
						)}
						<a
							className="text-primary underline"
							href={settingsHref}
							target="_blank"
							rel="noreferrer"
						>
							{localizeUiText(
								language,
								"打开客户阶段设置",
								"Open customer stage settings",
							)}
						</a>
					</FieldDescription>
				)}
			</>
		);
	return (
		<Select
			value={value?.id ?? (placeholder ? "" : UNSET)}
			disabled={disabled || query.isPending}
			onValueChange={select}
		>
			<SelectTrigger id={id}>
				<SelectValue
					placeholder={
						placeholder ??
						(zh
							? localizeUiText(language, "请选择客户阶段")
							: "Select a customer stage")
					}
				/>
			</SelectTrigger>
			<SelectContent>
				<SelectItem value={UNSET}>
					<CustomerStageBadge />
				</SelectItem>
				{display.map((option) => (
					<SelectItem key={option.id} value={option.id}>
						<CustomerStageBadge name={option.name} color={option.color} />
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

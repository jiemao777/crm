"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useQuery } from "@tanstack/react-query";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";

const NONE = "__no_customer_source__";
const CURRENT = "__current_customer_source__";

export function CustomerSourcePicker({
	id,
	target,
	value,
	onChange,
	disabled = false,
	preserveCurrent = false,
	commitOnBlur = false,
	onEditingEnd,
}: {
	id?: string;
	target: "LEAD" | "CUSTOMER" | "DEAL";
	value: string | null;
	onChange: (value: string | null) => void;
	disabled?: boolean;
	preserveCurrent?: boolean;
	commitOnBlur?: boolean;
	onEditingEnd?: (restoreFocus?: boolean) => void;
}) {
	const trpc = useTRPC();
	const { language, t } = useLanguage();
	const zh = language !== "en";
	const options = useQuery(
		trpc.customerSettings.sourceOptions.queryOptions({ target }),
	);
	if (options.isPending)
		return (
			<Input
				id={id}
				disabled
				value={value ?? ""}
				placeholder={
					zh ? localizeUiText(language, "正在读取来源…") : "Loading sources…"
				}
			/>
		);
	if (options.isError)
		return (
			<Alert>
				<AlertDescription>{options.error.message}</AlertDescription>
				<Button
					variant="outline"
					type="button"
					onClick={() => options.refetch()}
				>
					{zh ? localizeUiText(language, "重试") : "Retry"}
				</Button>
			</Alert>
		);
	if (!options.data.configured)
		if (commitOnBlur)
			return (
				<Input
					key={value ?? ""}
					id={id}
					autoFocus={Boolean(onEditingEnd)}
					data-inline-edit={onEditingEnd ? "true" : undefined}
					disabled={disabled}
					defaultValue={value ?? ""}
					placeholder={
						zh ? localizeUiText(language, "未指定来源") : "No source"
					}
					maxLength={100}
					onBlur={(event) => {
						const next = event.target.value.trim() || null;
						if (next !== value) onChange(next);
						onEditingEnd?.();
					}}
					onKeyDown={(event) => {
						if (
							!onEditingEnd ||
							event.nativeEvent.isComposing ||
							event.nativeEvent.keyCode === 229
						)
							return;
						if (event.key === "Enter") {
							event.preventDefault();
							event.currentTarget.blur();
						}
						if (event.key === "Escape") {
							event.preventDefault();
							event.stopPropagation();
							event.currentTarget.value = value ?? "";
							onEditingEnd(true);
						}
					}}
				/>
			);
	if (!options.data.configured)
		return (
			<Input
				id={id}
				disabled={disabled}
				value={value ?? ""}
				placeholder={zh ? localizeUiText(language, "未指定来源") : "No source"}
				maxLength={100}
				onChange={(event) => onChange(event.target.value || null)}
			/>
		);
	const missing =
		!!value && !options.data.rows.some((source) => source.name === value);
	const selected = options.data.rows.find((source) => source.name === value);
	return (
		<>
			<Select
				defaultOpen={Boolean(onEditingEnd)}
				onOpenChange={(open) => {
					if (!open) onEditingEnd?.(true);
				}}
				value={selected?.id ?? (value ? CURRENT : NONE)}
				onValueChange={(next) => {
					if (next === NONE) onChange(null);
					else if (next !== CURRENT) {
						const source = options.data.rows.find((row) => row.id === next);
						if (source) onChange(source.name);
					}
				}}
				disabled={disabled}
			>
				<SelectTrigger id={id} aria-label={t("company.leadSource")}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value={NONE}>
						{zh ? localizeUiText(language, "未指定来源") : "No source"}
					</SelectItem>
					{missing && (
						<SelectItem value={CURRENT} disabled={!preserveCurrent}>
							{value}{" "}
							{zh ? localizeUiText(language, "（当前值）") : "(current value)"}
						</SelectItem>
					)}
					{options.data.rows.map((source) => (
						<SelectItem key={source.id} value={source.id}>
							{source.name}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			{missing && !preserveCurrent && (
				<Alert>
					<AlertDescription>
						{zh
							? localizeUiText(
									language,
									"此来源不在当前可选范围，请重新选择或清除。",
								)
							: "Choose an available source or clear this value."}
					</AlertDescription>
				</Alert>
			)}
		</>
	);
}

"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";

export type PoolRuleTarget =
	RouterInputs["customerSettings"]["savePoolRule"]["target"];
const UNSET = "__pool_target_unset__";

export function CustomerPoolRuleTargetPicker({
	value,
	onChange,
	disabled,
}: {
	value: PoolRuleTarget | null;
	onChange: (target: PoolRuleTarget | null) => void;
	disabled: boolean;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [kind, setKind] = useState<PoolRuleTarget["kind"]>(
		value?.kind ?? "GROUP",
	);
	const groups = useQuery({
		...trpc.customerSettings.groupOptions.queryOptions(),
		enabled: kind === "GROUP",
	});
	const stages = useQuery({
		...trpc.customerSettings.stageOptions.queryOptions(),
		enabled: kind === "STAGE",
	});
	const segments = useQuery({
		...trpc.companies.segments.queryOptions(),
		enabled: kind === "SEGMENT",
	});
	const query =
		kind === "GROUP" ? groups : kind === "STAGE" ? stages : segments;
	const options: { id: string; name: string }[] =
		kind === "GROUP"
			? (groups.data ?? [])
			: kind === "STAGE"
				? (stages.data ?? [])
				: (segments.data ?? []);
	const selected =
		value?.kind === "GROUP"
			? (value.groupId ?? UNSET)
			: value?.kind === "STAGE"
				? (value.stageId ?? UNSET)
				: (value?.segmentId ?? "");
	const missing =
		value !== null &&
		selected !== UNSET &&
		!options.some((entry) => entry.id === selected);
	return (
		<FieldGroup>
			<Field>
				<FieldLabel htmlFor={`${id}-kind`}>
					{zh ? localizeUiText(language, "客群类型") : "Scope type"}
				</FieldLabel>
				<Select
					value={kind}
					disabled={disabled}
					onValueChange={(next) => {
						if (next === "GROUP" || next === "STAGE" || next === "SEGMENT") {
							setKind(next);
							onChange(null);
						}
					}}
				>
					<SelectTrigger id={`${id}-kind`}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="GROUP">
							{zh ? localizeUiText(language, "分组") : "Group"}
						</SelectItem>
						<SelectItem value="STAGE">
							{zh ? localizeUiText(language, "客户阶段") : "Customer stage"}
						</SelectItem>
						<SelectItem value="SEGMENT">
							{zh ? localizeUiText(language, "私海客群") : "Private segment"}
						</SelectItem>
					</SelectContent>
				</Select>
			</Field>
			<Field>
				<FieldLabel htmlFor={`${id}-target`}>
					{zh ? localizeUiText(language, "生效客群") : "Effective scope"}
				</FieldLabel>
				<Select
					value={selected}
					disabled={disabled || query.isPending || query.isError}
					onValueChange={(next) => {
						if (disabled || query.isPending || query.isError) return;
						if (next === UNSET) {
							if (kind === "GROUP") onChange({ kind, groupId: null });
							if (kind === "STAGE") onChange({ kind, stageId: null });
						} else if (options.some((entry) => entry.id === next)) {
							if (kind === "GROUP") onChange({ kind, groupId: next });
							if (kind === "STAGE") onChange({ kind, stageId: next });
							if (kind === "SEGMENT") onChange({ kind, segmentId: next });
						}
					}}
				>
					<SelectTrigger id={`${id}-target`}>
						<SelectValue
							placeholder={zh ? localizeUiText(language, "请选择") : "Select"}
						/>
					</SelectTrigger>
					<SelectContent>
						{kind !== "SEGMENT" && (
							<SelectItem value={UNSET}>
								{zh
									? kind === "GROUP"
										? localizeUiText(language, "未分组")
										: localizeUiText(language, "无阶段")
									: kind === "GROUP"
										? "Ungrouped"
										: "No stage"}
							</SelectItem>
						)}
						{missing && (
							<SelectItem value={selected} disabled>
								{zh
									? localizeUiText(language, "当前范围不可用，请重新选择")
									: "Current scope unavailable; select again"}
							</SelectItem>
						)}
						{options.map((entry) => (
							<SelectItem key={entry.id} value={entry.id}>
								{entry.name}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</Field>
			{query.isError && (
				<Alert>
					<AlertDescription>{query.error.message}</AlertDescription>
					<Button
						type="button"
						variant="outline"
						disabled={disabled || query.isFetching}
						onClick={() => {
							void query.refetch();
						}}
					>
						{zh ? localizeUiText(language, "重试") : "Retry"}
					</Button>
				</Alert>
			)}
		</FieldGroup>
	);
}

"use client";

import {
	FormField,
	FormFieldLabel,
	FormGrid,
} from "@crm/ui/components/form-layout";
import { Input } from "@crm/ui/components/input";
import { Textarea } from "@crm/ui/components/textarea";
import { useId } from "react";

const fields = [
	["portOfLoading", "装货港", "text"],
	["portOfDischarge", "卸货港", "text"],
	["expectedCompletionDate", "预计完工日", "date"],
	["expectedDeliveryDate", "预计交货日", "date"],
	["estimatedCost", "预估成本（订单币种）", "number"],
	["deliveryTerms", "交付条款", "textarea"],
	["packingRequirements", "装箱要求", "textarea"],
] as const;

export type SalesTradeDraft = Record<(typeof fields)[number][0], string>;

export function salesTradeDraft(
	order?: Partial<Record<keyof SalesTradeDraft, string | null>>,
): SalesTradeDraft {
	return {
		portOfLoading: order?.portOfLoading ?? "",
		portOfDischarge: order?.portOfDischarge ?? "",
		expectedCompletionDate: order?.expectedCompletionDate?.slice(0, 10) ?? "",
		expectedDeliveryDate: order?.expectedDeliveryDate?.slice(0, 10) ?? "",
		estimatedCost: order?.estimatedCost ?? "",
		deliveryTerms: order?.deliveryTerms ?? "",
		packingRequirements: order?.packingRequirements ?? "",
	};
}

export function salesTradePayload(draft: SalesTradeDraft) {
	return Object.fromEntries(
		fields.map(([key]) => [key, draft[key].trim() || null]),
	) as Record<keyof SalesTradeDraft, string | null>;
}

export function SalesTradeFields({
	value,
	onChange,
}: {
	value: SalesTradeDraft;
	onChange?: (value: SalesTradeDraft) => void;
}) {
	const id = useId();
	return (
		<FormGrid>
			{fields.map(([key, label, type]) => {
				const inputId = `${id}-${key}`;
				const change = (next: string) => onChange?.({ ...value, [key]: next });
				return (
					<FormField key={key} span={type === "textarea" ? "full" : "auto"}>
						<FormFieldLabel htmlFor={inputId}>{label}</FormFieldLabel>
						{!onChange ? (
							<p className="whitespace-pre-wrap text-sm">{value[key] || "—"}</p>
						) : type === "textarea" ? (
							<Textarea
								id={inputId}
								value={value[key]}
								onChange={(event) => change(event.target.value)}
								rows={2}
								maxLength={2000}
							/>
						) : (
							<Input
								id={inputId}
								type={type === "number" ? "text" : type}
								inputMode={type === "number" ? "decimal" : undefined}
								value={value[key]}
								onChange={(event) => change(event.target.value)}
							/>
						)}
					</FormField>
				);
			})}
		</FormGrid>
	);
}

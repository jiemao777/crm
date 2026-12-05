"use client";

import { Checkbox } from "@crm/ui/components/checkbox";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { useId } from "react";
import {
	type ProductCost,
	productCost,
} from "../../../../../api/src/products/product-pricing.contracts";

export type CostDraft = { enabled: boolean; amount: string; currency: string };

export function costDraft(initial: ProductCost | null): CostDraft {
	return {
		enabled: initial !== null,
		amount: initial?.amount ?? "",
		currency: initial?.currency ?? "",
	};
}

export function parseCostDraft(draft: CostDraft) {
	return draft.enabled
		? productCost.safeParse({ amount: draft.amount, currency: draft.currency })
		: { success: true as const, data: null };
}

export function ProductCostEditor({
	draft,
	disabled,
	onChange,
}: {
	draft: CostDraft;
	disabled: boolean;
	onChange: (value: CostDraft) => void;
}) {
	const prefix = useId();
	const validation = parseCostDraft(draft);
	return (
		<FieldGroup>
			<FieldLabel>含税成本价</FieldLabel>
			<Field>
				<Checkbox
					id={`${prefix}-enabled`}
					checked={draft.enabled}
					disabled={disabled}
					onCheckedChange={(enabled) => {
						if (typeof enabled === "boolean") onChange({ ...draft, enabled });
					}}
				/>
				<FieldLabel htmlFor={`${prefix}-enabled`}>设置含税成本价</FieldLabel>
			</Field>
			{draft.enabled && (
				<>
					<Field>
						<FieldLabel htmlFor={`${prefix}-currency`}>成本币种</FieldLabel>
						<Input
							id={`${prefix}-currency`}
							value={draft.currency}
							maxLength={3}
							disabled={disabled}
							onChange={(event) =>
								onChange({
									...draft,
									currency: event.target.value.toUpperCase(),
								})
							}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${prefix}-amount`}>成本金额</FieldLabel>
						<Input
							id={`${prefix}-amount`}
							value={draft.amount}
							maxLength={20}
							inputMode="decimal"
							disabled={disabled}
							onChange={(event) =>
								onChange({ ...draft, amount: event.target.value })
							}
						/>
					</Field>
					{!validation.success && (
						<p role="status">请填写三字母币种与非负成本金额，最多六位小数。</p>
					)}
				</>
			)}
		</FieldGroup>
	);
}

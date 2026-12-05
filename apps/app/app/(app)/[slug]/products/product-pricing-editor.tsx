"use client";

import { Button } from "@crm/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { useId } from "react";
import {
	type ProductPricing,
	productPricing,
} from "../../../../../api/src/products/product-pricing.contracts";

export type PricingDraft = {
	mode: "none" | "fixed" | "range" | "tiered";
	currency: string;
	minimumOrderQuantity: string;
	amount: string;
	minimum: string;
	maximum: string;
	tiers: { id: string; minimumQuantity: string; amount: string }[];
};

export function pricingDraft(initial: ProductPricing | null): PricingDraft {
	return {
		mode: initial?.mode ?? "none",
		currency: initial?.currency ?? "",
		minimumOrderQuantity: initial?.minimumOrderQuantity ?? "",
		amount: initial?.mode === "fixed" ? initial.amount : "",
		minimum: initial?.mode === "range" ? initial.minimum : "",
		maximum: initial?.mode === "range" ? initial.maximum : "",
		tiers:
			initial?.mode === "tiered"
				? initial.tiers.map((tier, index) => ({ ...tier, id: String(index) }))
				: [{ id: "0", minimumQuantity: "", amount: "" }],
	};
}

export function parsePricingDraft(draft: PricingDraft) {
	if (draft.mode === "none") return { success: true as const, data: null };
	const common = {
		mode: draft.mode,
		currency: draft.currency.trim(),
		minimumOrderQuantity: draft.minimumOrderQuantity.trim() || null,
	};
	return productPricing.safeParse(
		draft.mode === "fixed"
			? { ...common, amount: draft.amount }
			: draft.mode === "range"
				? { ...common, minimum: draft.minimum, maximum: draft.maximum }
				: {
						...common,
						tiers: draft.tiers.map(({ minimumQuantity, amount }) => ({
							minimumQuantity,
							amount,
						})),
					},
	);
}

export function ProductPricingEditor({
	draft,
	disabled,
	onChange,
}: {
	draft: PricingDraft;
	disabled: boolean;
	onChange: (value: PricingDraft) => void;
}) {
	const prefix = useId();
	const input = (
		key: "currency" | "minimumOrderQuantity" | "amount" | "minimum" | "maximum",
		label: string,
	) => (
		<Field>
			<FieldLabel htmlFor={`${prefix}-${key}`}>{label}</FieldLabel>
			<Input
				id={`${prefix}-${key}`}
				disabled={disabled}
				value={draft[key]}
				maxLength={key === "currency" ? 3 : 20}
				inputMode={key === "currency" ? "text" : "decimal"}
				onChange={(event) =>
					onChange({
						...draft,
						[key]:
							key === "currency"
								? event.target.value.toUpperCase()
								: event.target.value,
					})
				}
			/>
		</Field>
	);
	const validation = parsePricingDraft(draft);
	return (
		<FieldGroup>
			<FieldLabel>离岸价</FieldLabel>
			{(
				[
					{ mode: "none", label: "未设置" },
					{ mode: "fixed", label: "固定单价" },
					{ mode: "range", label: "区间定价" },
					{ mode: "tiered", label: "按数量阶梯定价" },
				] as const
			).map((option) => (
				<Button
					key={option.mode}
					type="button"
					variant={draft.mode === option.mode ? "secondary" : "outline"}
					aria-pressed={draft.mode === option.mode}
					disabled={disabled}
					onClick={() => onChange({ ...draft, mode: option.mode })}
				>
					{option.label}
				</Button>
			))}
			{draft.mode !== "none" && (
				<>
					{input("currency", "离岸价币种")}
					{input("minimumOrderQuantity", "最小起订量")}
					{draft.mode === "fixed" && input("amount", "离岸价单价")}
					{draft.mode === "range" && (
						<>
							{input("minimum", "离岸价下限")}
							{input("maximum", "离岸价上限")}
						</>
					)}
					{draft.mode === "tiered" && (
						<>
							{draft.tiers.map((tier, index) => (
								<FieldGroup key={tier.id}>
									<Field>
										<FieldLabel htmlFor={`${prefix}-${tier.id}-quantity`}>
											阶梯 {index + 1} 起始数量
										</FieldLabel>
										<Input
											id={`${prefix}-${tier.id}-quantity`}
											inputMode="decimal"
											maxLength={20}
											value={tier.minimumQuantity}
											disabled={disabled}
											onChange={(event) =>
												onChange({
													...draft,
													tiers: draft.tiers.map((row) =>
														row.id === tier.id
															? { ...row, minimumQuantity: event.target.value }
															: row,
													),
												})
											}
										/>
									</Field>
									<Field>
										<FieldLabel htmlFor={`${prefix}-${tier.id}-amount`}>
											阶梯 {index + 1} 单价
										</FieldLabel>
										<Input
											id={`${prefix}-${tier.id}-amount`}
											inputMode="decimal"
											maxLength={20}
											value={tier.amount}
											disabled={disabled}
											onChange={(event) =>
												onChange({
													...draft,
													tiers: draft.tiers.map((row) =>
														row.id === tier.id
															? { ...row, amount: event.target.value }
															: row,
													),
												})
											}
										/>
									</Field>
									<Button
										type="button"
										variant="outline"
										disabled={disabled || draft.tiers.length === 1}
										onClick={() =>
											onChange({
												...draft,
												tiers: draft.tiers.filter((row) => row.id !== tier.id),
											})
										}
									>
										移除阶梯 {index + 1}
									</Button>
								</FieldGroup>
							))}
							<Button
								type="button"
								disabled={disabled || draft.tiers.length >= 100}
								onClick={() =>
									onChange({
										...draft,
										tiers: [
											...draft.tiers,
											{
												id: crypto.randomUUID(),
												minimumQuantity: "",
												amount: "",
											},
										],
									})
								}
							>
								添加价格阶梯
							</Button>
						</>
					)}
					{!validation.success && (
						<p role="status">
							请填写三字母币种及有效价格。数量须大于零、阶梯数量递增，区间下限不能高于上限。
						</p>
					)}
				</>
			)}
		</FieldGroup>
	);
}

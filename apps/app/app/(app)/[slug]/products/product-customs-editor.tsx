"use client";

import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { useId } from "react";
import {
	type ProductCustoms,
	productCustoms,
} from "../../../../../api/src/products/product-customs.contracts";

export type CustomsDraft = Record<keyof ProductCustoms, string>;

export function formatCustomsRate(value: string): string {
	if (!/^\d+(?:\.\d*)?$/.test(value)) return value;
	const [whole, fraction] = value.split(".");
	return fraction === undefined ? value : `${whole}.${fraction.slice(0, 2)}`;
}

export function customsDraft(initial: ProductCustoms | null): CustomsDraft {
	return {
		hsCode: initial?.hsCode ?? "",
		chineseName: initial?.chineseName ?? "",
		englishName: initial?.englishName ?? "",
		rebateRate: initial?.rebateRate ?? "",
		vatRate: initial?.vatRate ?? "",
	};
}

export function parseCustomsDraft(draft: CustomsDraft) {
	if (Object.values(draft).every((value) => value.trim() === ""))
		return { success: true as const, data: null };
	return productCustoms.safeParse({
		...draft,
		rebateRate: draft.rebateRate.trim() === "" ? null : draft.rebateRate,
		vatRate: draft.vatRate.trim() === "" ? null : draft.vatRate,
	});
}

const fields = [
	{ key: "hsCode", label: "HS 编码", maximum: 100 },
	{ key: "chineseName", label: "报关中文名称", maximum: 500 },
	{ key: "englishName", label: "报关英文名称", maximum: 500 },
	{ key: "rebateRate", label: "退税率（%）", maximum: 80 },
	{ key: "vatRate", label: "增值税率（%）", maximum: 80 },
] as const;

export function ProductCustomsEditor({
	draft,
	disabled,
	onChange,
}: {
	draft: CustomsDraft;
	disabled: boolean;
	onChange: (value: CustomsDraft) => void;
}) {
	const prefix = useId();
	const validation = parseCustomsDraft(draft);
	return (
		<FieldGroup>
			<FieldLabel>报关信息</FieldLabel>
			{fields.map(({ key, label, maximum }) => (
				<Field key={key}>
					<FieldLabel htmlFor={`${prefix}-${key}`}>{label}</FieldLabel>
					<Input
						id={`${prefix}-${key}`}
						value={draft[key]}
						maxLength={maximum}
						disabled={disabled}
						inputMode={
							key === "rebateRate" || key === "vatRate" ? "decimal" : "text"
						}
						onChange={(event) =>
							onChange({
								...draft,
								[key]:
									key === "rebateRate" || key === "vatRate"
										? formatCustomsRate(event.target.value)
										: event.target.value,
							})
						}
					/>
				</Field>
			))}
			{!validation.success && (
				<p role="status">
					税率须为 0–100 的数值，最多六位小数；请检查报关字段内容。
				</p>
			)}
		</FieldGroup>
	);
}

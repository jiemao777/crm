"use client";

import { Button } from "@crm/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { useId } from "react";
import {
	type ProductCustomAttributes,
	productCustomAttributes,
} from "../../../../../api/src/products/product-attributes.contracts";

export type AttributeDraftRow = { id: string; name: string; value: string };

export function customAttributesDraft(
	initial: ProductCustomAttributes,
): AttributeDraftRow[] {
	return initial.map((row, index) => ({ ...row, id: `initial-${index}` }));
}

export function parseCustomAttributesDraft(draft: AttributeDraftRow[]) {
	return productCustomAttributes.safeParse(
		draft
			.filter((row) => row.name.trim() !== "" || row.value !== "")
			.map(({ name, value }) => ({ name, value })),
	);
}

export function ProductCustomAttributesEditor({
	draft,
	disabled,
	onChange,
}: {
	draft: AttributeDraftRow[];
	disabled: boolean;
	onChange: (value: AttributeDraftRow[]) => void;
}) {
	const prefix = useId();
	const validation = parseCustomAttributesDraft(draft);
	return (
		<FieldGroup>
			<FieldLabel>自定义产品属性</FieldLabel>
			{draft.map((row, index) => (
				<FieldGroup key={row.id}>
					<Field>
						<FieldLabel htmlFor={`${prefix}-${row.id}-name`}>
							属性 {index + 1} 名称
						</FieldLabel>
						<Input
							id={`${prefix}-${row.id}-name`}
							placeholder="请输入属性名称"
							value={row.name}
							maxLength={500}
							disabled={disabled}
							onChange={(event) =>
								onChange(
									draft.map((item) =>
										item.id === row.id
											? { ...item, name: event.target.value }
											: item,
									),
								)
							}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${prefix}-${row.id}-value`}>
							属性 {index + 1} 值
						</FieldLabel>
						<Input
							id={`${prefix}-${row.id}-value`}
							placeholder="请输入属性值"
							value={row.value}
							maxLength={20000}
							disabled={disabled}
							onChange={(event) =>
								onChange(
									draft.map((item) =>
										item.id === row.id
											? { ...item, value: event.target.value }
											: item,
									),
								)
							}
						/>
					</Field>
					<Button
						type="button"
						variant="outline"
						disabled={disabled}
						onClick={() => onChange(draft.filter((item) => item.id !== row.id))}
					>
						移除属性 {index + 1}
					</Button>
				</FieldGroup>
			))}
			<Button
				type="button"
				variant="outline"
				disabled={disabled || draft.length >= 1000}
				onClick={() =>
					onChange([...draft, { id: crypto.randomUUID(), name: "", value: "" }])
				}
			>
				添加自定义属性
			</Button>
			{!validation.success && (
				<p role="status">已填写值的属性必须有名称；请检查属性内容。</p>
			)}
		</FieldGroup>
	);
}

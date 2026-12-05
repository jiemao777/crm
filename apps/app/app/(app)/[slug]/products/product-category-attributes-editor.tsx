"use client";

import { Button } from "@crm/ui/components/button";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useId } from "react";
import type { z } from "zod";
import type { productCategoryAttributes } from "../../../../../api/src/products/product-category-attributes.contracts";

export type CategoryAttributeRows = z.output<typeof productCategoryAttributes>;

export function categoryAttributeDraft(
	names: string[],
	previous: CategoryAttributeRows,
): CategoryAttributeRows {
	const values = new Map(previous.map((row) => [row.name, row.value]));
	return [...new Set(names)].map((name) => ({
		name,
		value: values.get(name) ?? "",
	}));
}

export function ProductCategoryAttributesEditor({
	rows,
	choices = [],
	disabled,
	onChange,
}: {
	rows: CategoryAttributeRows;
	choices?: { name: string; options: string[] }[];
	disabled: boolean;
	onChange: (rows: CategoryAttributeRows) => void;
}) {
	const prefix = useId();
	return (
		<FieldGroup>
			<FieldLabel>分类属性</FieldLabel>
			{rows.map((row, index) => {
				const options = choices.find(
					(field) => field.name === row.name,
				)?.options;
				const change = (value: string) =>
					onChange(
						rows.map((entry, position) =>
							position === index ? { ...entry, value } : entry,
						),
					);
				return (
					<Field key={row.name}>
						<FieldLabel htmlFor={`${prefix}-${index}`}>{row.name}</FieldLabel>
						{options ? (
							<>
								<Select
									value={row.value}
									disabled={disabled}
									onValueChange={change}
								>
									<SelectTrigger id={`${prefix}-${index}`}>
										<SelectValue placeholder="请选择" />
									</SelectTrigger>
									<SelectContent>
										{row.value && !options.includes(row.value) && (
											<SelectItem value={row.value}>
												{row.value}（原值）
											</SelectItem>
										)}
										{options.map((option) => (
											<SelectItem key={option} value={option}>
												{option}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
								{row.value && (
									<Button
										type="button"
										variant="outline"
										disabled={disabled}
										onClick={() => change("")}
									>
										清除 {row.name}
									</Button>
								)}
							</>
						) : (
							<Input
								id={`${prefix}-${index}`}
								value={row.value}
								disabled={disabled}
								maxLength={20000}
								onChange={(event) =>
									onChange(
										rows.map((entry, position) =>
											position === index
												? { ...entry, value: event.target.value }
												: entry,
										),
									)
								}
							/>
						)}
					</Field>
				);
			})}
		</FieldGroup>
	);
}

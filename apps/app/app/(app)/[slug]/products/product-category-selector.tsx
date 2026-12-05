"use client";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { ReadOnlyValue } from "@crm/ui/components/editable-value";
import { FormField, FormFieldLabel } from "@crm/ui/components/form-layout";
import { SearchableSelect } from "@crm/ui/components/searchable-select";
import { useId, useMemo } from "react";
import type { ProductCategoryCatalog } from "../../../../../api/src/products/product-categories.contracts";
export function categoryPaths(nodes: ProductCategoryCatalog) {
	const byId = new Map(nodes.map((node) => [node.id, node]));
	const paths = new Map<string, string>();
	for (const node of nodes) {
		const ancestors: string[] = [];
		const visited = new Set<string>();
		let current: (typeof nodes)[number] | undefined = node;
		while (current) {
			if (visited.has(current.id)) throw new Error("分类层级存在循环");
			visited.add(current.id);
			ancestors.push(current.name);
			if (current.parentId === null) break;
			current = byId.get(current.parentId);
			if (!current) throw new Error("分类父级不存在");
		}
		paths.set(node.id, ancestors.reverse().join(" > "));
	}
	return paths;
}

export function ProductCategorySelector({
	nodes,
	value,
	disabled,
	onChange,
}: {
	nodes: ProductCategoryCatalog;
	value: string | null;
	disabled: boolean;
	onChange: (id: string | null) => void;
}) {
	const id = useId();
	const paths = useMemo(() => categoryPaths(nodes), [nodes]);
	const label = value ? (paths.get(value) ?? "分类已不可用") : "未选择";
	return (
		<FormField>
			<FormFieldLabel htmlFor={id}>产品分类</FormFieldLabel>
			{disabled ? (
				<ReadOnlyValue id={id}>{label}</ReadOnlyValue>
			) : (
				<SearchableSelect
					id={id}
					label="产品分类"
					value={value ?? ""}
					placeholder={label}
					options={[
						{ value: "", label: "未选择（清除分类）" },
						...nodes.map((node) => ({
							value: node.id,
							label: paths.get(node.id) ?? node.name,
						})),
					]}
					onValueChange={(next) => onChange(next || null)}
				/>
			)}
			{value && !paths.has(value) ? (
				<Alert>
					<AlertDescription>
						原分类已不在目录中，请重新选择。
						{!disabled ? (
							<Button
								type="button"
								variant="ghost"
								onClick={() => onChange(null)}
							>
								清除分类
							</Button>
						) : null}
					</AlertDescription>
				</Alert>
			) : null}
		</FormField>
	);
}

"use client";

import type {
	CustomerProductCategory,
	CustomerProductSelection,
} from "@crm/db/customer-product-catalog";
import { ChevronRight } from "lucide-react";
import { useId, useMemo } from "react";
import { Button } from "./button";
import { Checkbox } from "./checkbox";
import { Label } from "./label";

export function CustomerProductSearchResults({
	results,
	checked,
	onCheckedChange,
	disabled = false,
	menuLabel,
	emptyLabel,
}: {
	results: readonly CustomerProductSelection[];
	checked: ReadonlyMap<string, boolean | "indeterminate">;
	onCheckedChange: (value: string, checked: boolean) => void;
	disabled?: boolean;
	menuLabel: string;
	emptyLabel: string;
}) {
	const id = useId();
	if (!results.length)
		return (
			<p role="status" className="p-3 text-muted-foreground">
				{emptyLabel}
			</p>
		);
	return (
		<ul
			aria-label={menuLabel}
			className="max-h-72 min-w-48 overflow-y-auto p-1"
		>
			{results.map((result) => {
				const checkboxId = `${id}-${result.value}`;
				return (
					<li
						key={result.value}
						data-category-id={result.value}
						className="flex min-h-9 items-center gap-2 rounded-md px-2"
					>
						<Checkbox
							id={checkboxId}
							disabled={disabled}
							checked={checked.get(result.value) ?? false}
							onCheckedChange={(value) =>
								onCheckedChange(result.value, value === true)
							}
						/>
						<Label htmlFor={checkboxId}>{result.path.join(" / ")}</Label>
					</li>
				);
			})}
		</ul>
	);
}

export function CustomerProductCascaderMenus({
	options,
	expandedPath,
	checked,
	onExpandedPathChange,
	onCheckedChange,
	disabled = false,
	menuLabel,
	expandLabel,
}: {
	options: readonly CustomerProductCategory[];
	expandedPath: readonly string[];
	checked: ReadonlyMap<string, boolean | "indeterminate">;
	onExpandedPathChange: (path: string[]) => void;
	onCheckedChange: (value: string, checked: boolean) => void;
	disabled?: boolean;
	menuLabel: string;
	expandLabel: (label: string) => string;
}) {
	const id = useId();
	const children = useMemo(() => {
		const result = new Map<string | null, CustomerProductCategory[]>();
		for (const option of options) {
			const siblings = result.get(option.parentId) ?? [];
			siblings.push(option);
			result.set(option.parentId, siblings);
		}
		return result;
	}, [options]);
	const parents: (string | null)[] = [null];
	const active: string[] = [];
	for (const value of expandedPath) {
		const parent = parents[parents.length - 1] ?? null;
		if (
			!children.get(parent)?.some((option) => option.value === value) ||
			!children.has(value)
		)
			break;
		active.push(value);
		parents.push(value);
	}
	return (
		<div className="flex max-w-full overflow-x-auto" aria-label={menuLabel}>
			{parents.map((parent, depth) => (
				<ul
					key={parent ?? "root"}
					className="max-h-72 w-48 shrink-0 overflow-y-auto border-r border-border p-1 last:border-r-0"
					aria-label={menuLabel}
				>
					{(children.get(parent) ?? []).map((option) => {
						const checkboxId = `${id}-${option.value}`;
						const hasChildren = children.has(option.value);
						return (
							<li
								key={option.value}
								data-category-id={option.value}
								className="flex min-h-9 items-center gap-2 rounded-md px-2 data-[active=true]:bg-accent"
								data-active={active[depth] === option.value}
							>
								<Checkbox
									id={checkboxId}
									disabled={disabled}
									checked={checked.get(option.value) ?? false}
									onCheckedChange={(value) =>
										onCheckedChange(option.value, value === true)
									}
								/>
								<span className="min-w-0 flex-1 truncate">
									<Label htmlFor={checkboxId}>{option.label}</Label>
								</span>
								{hasChildren && (
									<Button
										type="button"
										variant="ghost"
										size="icon-xs"
										disabled={disabled}
										aria-label={expandLabel(option.label)}
										aria-expanded={active[depth] === option.value}
										onClick={() =>
											onExpandedPathChange([
												...active.slice(0, depth),
												option.value,
											])
										}
									>
										<ChevronRight />
									</Button>
								)}
							</li>
						);
					})}
				</ul>
			))}
		</div>
	);
}

"use client";

import { useId, useState } from "react";
import { Button } from "./button";
import { Checkbox } from "./checkbox";
import { Input } from "./input";
import { Label } from "./label";

export type CustomerMatchingOption = {
	value: string;
	label: string;
	keywords: string[];
	searchTerms?: string[];
	parentId: string | null;
	selectable?: boolean;
};

export function CustomerMatchingSelectionList({
	children,
}: {
	children: React.ReactNode;
}) {
	return <ul className="max-h-48 overflow-auto">{children}</ul>;
}

export function CustomerMatchingEditorLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
			{children}
		</div>
	);
}

export function CustomerMatchingSelectionPanel({
	children,
}: {
	children: React.ReactNode;
}) {
	return <div className="flex min-w-0 flex-col gap-3">{children}</div>;
}

export function CustomerMatchingTreePicker({
	options,
	value,
	onValueChange,
	disabled,
	searchLabel,
	emptyLabel,
	expandLabel,
	collapseLabel,
	showAllOnNoMatch = false,
	selectDescendants = false,
	hideSelected = false,
	searchLeavesOnly = false,
}: {
	options: CustomerMatchingOption[];
	value: string[];
	onValueChange: (values: string[]) => void;
	disabled?: boolean;
	searchLabel: string;
	emptyLabel: string;
	expandLabel: string;
	collapseLabel: string;
	showAllOnNoMatch?: boolean;
	selectDescendants?: boolean;
	hideSelected?: boolean;
	searchLeavesOnly?: boolean;
}) {
	const id = useId();
	const [search, setSearch] = useState("");
	const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
	const needle = search.normalize("NFKC").trim().toLocaleLowerCase();
	const byId = new Map(options.map((option) => [option.value, option]));
	const children = new Map<string | null, CustomerMatchingOption[]>();
	const visible = new Set<string>();
	const selected = new Set(value);
	for (const option of options) {
		const parent =
			option.parentId && byId.has(option.parentId) ? option.parentId : null;
		const siblings = children.get(parent) ?? [];
		siblings.push(option);
		children.set(parent, siblings);
	}
	const descendants = new Map<string, string[]>();
	for (const option of options) {
		if (option.selectable === false || children.has(option.value)) continue;
		let current: CustomerMatchingOption | undefined = option;
		const seen = new Set<string>();
		while (current && !seen.has(current.value)) {
			seen.add(current.value);
			const leaves = descendants.get(current.value) ?? [];
			leaves.push(option.value);
			descendants.set(current.value, leaves);
			current = current.parentId ? byId.get(current.parentId) : undefined;
		}
	}
	const targets = (option: CustomerMatchingOption) =>
		selectDescendants ? (descendants.get(option.value) ?? []) : [option.value];
	const available = (option: CustomerMatchingOption) =>
		!hideSelected || targets(option).some((key) => !selected.has(key));
	let hasMatch = false;
	for (const option of options) {
		if (
			needle &&
			!(option.searchTerms
				? option.searchTerms.includes(search)
				: [option.label, ...option.keywords].some((word) =>
						word.normalize("NFKC").toLocaleLowerCase().includes(needle),
					))
		)
			continue;
		hasMatch = true;
		if (
			needle &&
			searchLeavesOnly &&
			(option.selectable === false || children.has(option.value))
		)
			continue;
		if (!available(option)) continue;
		let current: CustomerMatchingOption | undefined = option;
		const seen = new Set<string>();
		while (current && !seen.has(current.value)) {
			seen.add(current.value);
			visible.add(current.value);
			current = current.parentId ? byId.get(current.parentId) : undefined;
		}
	}
	const fallback = !!needle && !hasMatch && showAllOnNoMatch;
	if (fallback)
		for (const option of options)
			if (available(option)) visible.add(option.value);
	const render = (
		parent: string | null,
		ancestry: Set<string>,
	): React.ReactNode =>
		(children.get(parent) ?? [])
			.filter(
				(option) => visible.has(option.value) && !ancestry.has(option.value),
			)
			.map((option) => {
				const next = new Set([...ancestry, option.value]);
				const hasChildren = (children.get(option.value) ?? []).some(
					(child) => visible.has(child.value) && !next.has(child.value),
				);
				const open = (!!needle && !fallback) || expanded.has(option.value);
				const keys = targets(option);
				const canChoose =
					option.selectable !== false || (selectDescendants && keys.length > 0);
				return (
					<li key={option.value}>
						<div className="flex items-center gap-2 py-1">
							{hasChildren && (
								<Button
									variant="ghost"
									size="sm"
									disabled={disabled}
									aria-expanded={open}
									aria-label={`${open ? collapseLabel : expandLabel} ${option.label}`}
									onClick={() =>
										setExpanded((previous) => {
											const changed = new Set(previous);
											if (changed.has(option.value))
												changed.delete(option.value);
											else changed.add(option.value);
											return changed;
										})
									}
								>
									{open ? "−" : "+"}
								</Button>
							)}
							{canChoose && (
								<Checkbox
									id={`${id}-${option.value}`}
									checked={
										hideSelected
											? false
											: keys.every((key) => selected.has(key))
												? true
												: keys.some((key) => selected.has(key))
													? "indeterminate"
													: false
									}
									disabled={disabled}
									onCheckedChange={(checked) => {
										const changed = new Set(value);
										for (const key of keys) {
											if (checked === true) changed.add(key);
											else changed.delete(key);
										}
										onValueChange([...changed]);
									}}
								/>
							)}
							{!canChoose ? (
								<span>{option.label}</span>
							) : (
								<Label htmlFor={`${id}-${option.value}`}>{option.label}</Label>
							)}
						</div>
						{hasChildren && open && (
							<ul className="ml-4 border-l pl-3">
								{render(option.value, next)}
							</ul>
						)}
					</li>
				);
			});
	return (
		<div className="flex flex-col gap-3">
			<Input
				aria-label={searchLabel}
				placeholder={searchLabel}
				value={search}
				disabled={disabled}
				onChange={(event) => {
					setSearch(event.target.value);
					if (showAllOnNoMatch) setExpanded(new Set());
				}}
			/>
			<div className="max-h-80 overflow-auto">
				{visible.size ? (
					<ul>{render(null, new Set())}</ul>
				) : (
					<p>{emptyLabel}</p>
				)}
			</div>
		</div>
	);
}

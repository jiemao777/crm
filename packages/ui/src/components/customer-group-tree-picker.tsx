"use client";

import { useId, useState } from "react";
import { Input } from "./input";
import { Label } from "./label";
import { RadioGroup, RadioGroupItem } from "./radio-group";

type Group = { id: string; name: string; parentId: string | null };

export function CustomerGroupTreePicker({ groups, value, onValueChange, disabled, searchLabel, ungroupedLabel, surface }: { surface?: "batch"; groups: Group[]; value: string | undefined; onValueChange: (value: string) => void; disabled?: boolean; searchLabel: string; ungroupedLabel: string }) {
	const [search, setSearch] = useState("");
	const controlId = useId();
	const needle = search.trim().toLocaleLowerCase();
	const byId = new Map(groups.map((group) => [group.id, group]));
	const visible = new Set<string>();
	for (const group of groups) {
		if (needle && !group.name.toLocaleLowerCase().includes(needle)) continue;
		let current: Group | undefined = group;
		const path = new Set<string>();
		while (current && !path.has(current.id)) {
			path.add(current.id);
			visible.add(current.id);
			current = current.parentId ? byId.get(current.parentId) : undefined;
		}
	}
	const render = (parentId: string | null, ancestry: Set<string>): React.ReactNode => groups.filter((group) => group.parentId === parentId && visible.has(group.id) && !ancestry.has(group.id)).map((group) => {
		const next = new Set([...ancestry, group.id]);
		const children = groups.some((child) => child.parentId === group.id && visible.has(child.id) && !next.has(child.id));
		const selection = <div className="flex items-center gap-2 py-1"><RadioGroupItem id={`${controlId}-${group.id}`} value={`group:${group.id}`} disabled={disabled} /><Label htmlFor={`${controlId}-${group.id}`}>{group.name}</Label></div>;
		return <div key={group.id}>{selection}{children ? <details key={`${group.id}-${needle}`} open={needle ? true : undefined} className="ml-4"><summary className="cursor-pointer text-sm text-muted-foreground">{group.name}</summary><div className="pl-2">{render(group.id, next)}</div></details> : null}</div>;
	});
	return <div data-customer-group-picker={surface} className="space-y-3"><Input aria-label={searchLabel} placeholder={searchLabel} value={search} disabled={disabled} onChange={(event) => setSearch(event.target.value)} /><RadioGroup value={value} onValueChange={onValueChange} disabled={disabled}><div className="flex items-center gap-2 py-1"><RadioGroupItem id={`${controlId}-ungrouped`} value="ungrouped" /><Label htmlFor={`${controlId}-ungrouped`}>{ungroupedLabel}</Label></div>{render(null, new Set())}</RadioGroup></div>;
}


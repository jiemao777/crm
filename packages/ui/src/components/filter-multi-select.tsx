"use client";

import { Button } from "@crm/ui/components/button";
import {
	Command,
	CommandEmpty,
	CommandInput,
	CommandItem,
	CommandList,
} from "@crm/ui/components/command";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { ChevronDown, ChevronRight } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";

export function FilterMultiSelect({
	id,
	options,
	value,
	onChange,
	disabled = false,
	maximum = 100,
	selectedLabels = false,
	selection,
	preserveOrder = false,
	variant = "filter",
	action,
	labels,
}: {
	id?: string;
	options: {
		value: string;
		label: string;
		keywords?: string[];
		nested?: boolean;
		parentValue?: string;
		display?: ReactNode;
	}[];
	value: string[];
	onChange: (value: string[]) => void;
	disabled?: boolean;
	maximum?: number;
	selectedLabels?: boolean;
	selection?: ReactNode;
	preserveOrder?: boolean;
	variant?: "field" | "filter";
	action?: { label: string; onClick: () => void };
	labels: {
		placeholder: string;
		search: string;
		empty: string;
		selected: string;
		clear: string;
		done: string;
	};
}) {
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useState("");
	const [collapsedGroups, setCollapsedGroups] = useState<string[]>([]);
	const openingAction = useRef(false);
	const parents = new Set(options.flatMap(({ parentValue }) => parentValue ? [parentValue] : []));
	const field = variant === "field";
	const countLabel = `${labels.selected} ${value.length}`;
	const labelsByValue = preserveOrder && selectedLabels
		? new Map(options.map((option) => [option.value, option.label]))
		: undefined;
	const names = selectedLabels
		? labelsByValue
			? value.map((item) => labelsByValue.get(item) ?? item).join("、")
			: options
				.filter((option) => value.includes(option.value))
				.map((option) => option.label)
				.join("、")
		: "";
	const selected = value.length ? (selection ?? (names || countLabel)) : labels.placeholder;

	function toggle(option: string) {
		const next = value.includes(option)
			? value.filter((item) => item !== option)
			: [...value, option];
		onChange(preserveOrder ? next : next.sort());
	}

	return (
		<Popover
			open={open && !disabled}
			onOpenChange={(next) => {
				setOpen(next);
				setSearch("");
			}}
		>
			<PopoverTrigger asChild>
				<Button
					id={id}
					type="button"
					variant="outline"
					className={field ? "w-full justify-between gap-2 rounded-sm px-3 font-normal shadow-none" : "w-full"}
					disabled={disabled}
					aria-label={!field && selectedLabels ? labels.placeholder : undefined}
				>
					<span className={field && !value.length ? "truncate text-muted-foreground" : "min-w-0 truncate"}>
						{selected}
					</span>
					{field ? <ChevronDown className="size-4 shrink-0 text-muted-foreground" /> : null}
				</Button>
			</PopoverTrigger>
			<PopoverContent
				align="start"
				className={field ? "w-(--radix-popover-trigger-width)" : undefined}
				onCloseAutoFocus={(event) => {
					if (!openingAction.current) return;
					event.preventDefault();
					openingAction.current = false;
				}}
			>
				<Command>
					<CommandInput
						value={search}
						onValueChange={setSearch}
						placeholder={labels.search}
						aria-label={labels.search}
					/>
					<CommandList>
						<CommandEmpty>{labels.empty}</CommandEmpty>
						{options.filter((option) => search.trim() || !option.parentValue || !collapsedGroups.includes(option.parentValue)).map((option) => {
							const item = <CommandItem
								key={option.value}
								value={option.value}
								keywords={[option.label, ...(option.keywords ?? [])]}
								className={option.nested ? "pl-8" : "min-w-0 flex-1"}
								data-checked={value.includes(option.value)}
								disabled={!value.includes(option.value) && value.length >= maximum}
								onSelect={() => toggle(option.value)}
							>
								{option.display ?? option.label}
							</CommandItem>;
							if (!parents.has(option.value) || search.trim()) return item;
							const collapsed = collapsedGroups.includes(option.value);
							return (
								<div key={option.value} className="flex items-center">
									<Button
										type="button"
										variant="ghost"
										size="icon-sm"
										aria-label={option.label}
										aria-expanded={!collapsed}
										onClick={() =>
											setCollapsedGroups((current) =>
												collapsed
													? current.filter((value) => value !== option.value)
													: [...current, option.value],
											)
										}
									>
										{collapsed ? <ChevronRight aria-hidden /> : <ChevronDown aria-hidden />}
									</Button>
									{item}
								</div>
							);
						})}
					</CommandList>
				</Command>
				<Button type="button" variant="ghost" onClick={() => onChange([])}>
					{labels.clear}
				</Button>
				<Button type="button" variant="outline" onClick={() => setOpen(false)}>
					{labels.done}
				</Button>
				{action ? (
					<Button
						type="button"
						variant="ghost"
						onClick={() => {
							openingAction.current = true;
							setOpen(false);
							action.onClick();
						}}
					>
						{action.label}
					</Button>
				) : null}
			</PopoverContent>
		</Popover>
	);
}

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
import { ChevronsUpDown } from "lucide-react";
import { type ReactNode, useId, useState } from "react";

export function SearchableSelect({
	id,
	label,
	value,
	options,
	onValueChange,
	disabled = false,
	placeholder = "请选择",
	searchLabel = `搜索${label}`,
	emptyLabel = "暂无匹配选项",
	onSearchChange,
	selectedLabel,
}: {
	id?: string;
	label: string;
	value: string;
	options: { value: string; label: string; display?: ReactNode }[];
	onValueChange: (value: string) => void;
	disabled?: boolean;
	placeholder?: string;
	searchLabel?: string;
	emptyLabel?: string;
	onSearchChange?: (search: string) => void;
	selectedLabel?: string;
}) {
	const listId = useId();
	const [open, setOpen] = useState(false);
	const [search, setSearch] = useState("");
	const [limit, setLimit] = useState(100);
	const matches = onSearchChange ? options : options.filter((option) =>
		option.label
			.toLocaleLowerCase()
			.includes(search.trim().toLocaleLowerCase()),
	);
	const selection = options.find((option) => option.value === value);
	const selectedContent = selection?.display ?? selection?.label ?? selectedLabel;
	return (
		<Popover
			open={open && !disabled}
			onOpenChange={(next) => {
				setOpen(next);
				setSearch("");
				onSearchChange?.("");
				setLimit(100);
			}}
		>
			<PopoverTrigger asChild>
				<Button
					id={id}
					type="button"
					variant="outline"
					role="combobox"
					aria-label={label}
					aria-expanded={open && !disabled}
					aria-controls={open ? listId : undefined}
					disabled={disabled}
					className="w-full min-w-0 justify-between font-normal"
				>
					<span
						className="truncate"
						data-placeholder={selectedContent == null ? "" : undefined}
					>
						{selectedContent ?? placeholder}
					</span>
					<ChevronsUpDown
						aria-hidden="true"
						className="shrink-0 text-muted-foreground"
					/>
				</Button>
			</PopoverTrigger>
			<PopoverContent
				align="start"
				className="w-(--radix-popover-trigger-width) min-w-56 max-w-[calc(100vw-2rem)] p-1"
			>
				<Command shouldFilter={false}>
					<CommandInput
						aria-label={searchLabel}
						placeholder={searchLabel}
						value={search}
						onValueChange={(next) => {
							setSearch(next);
							onSearchChange?.(next);
							setLimit(100);
						}}
					/>
					<CommandList id={listId}>
						<CommandEmpty>{emptyLabel}</CommandEmpty>
						{matches.slice(0, limit).map((option) => (
							<CommandItem
								key={option.value}
								value={option.value}
								data-checked={option.value === value}
								onSelect={() => {
									onValueChange(option.value);
									setOpen(false);
								}}
							>
								<span className="min-w-0 break-words">{option.display ?? option.label}</span>
							</CommandItem>
						))}
						{matches.length > limit ? (
							<CommandItem
								value="load-more"
								onSelect={() => setLimit((current) => current + 100)}
							>
								加载更多选项
							</CommandItem>
						) : null}
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}

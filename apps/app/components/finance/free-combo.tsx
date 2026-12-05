"use client";

import { Field, FieldDescription, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Popover,
	PopoverAnchor,
	PopoverContent,
} from "@crm/ui/components/popover";
import { cn } from "@crm/ui/lib/utils";
import { type ReactNode, useId, useState } from "react";

export type FreeComboOption = {
	key: string;
	label: string;
	detail?: string | null;
	tag?: string | null;
};

export function FreeCombo({
	label,
	name,
	value,
	onValueChange,
	options,
	onPick,
	placeholder,
	hint,
	required,
	loading,
	maxLength,
	showOnFocus = false,
	onOpenChange,
	emptyText = "没有匹配项，可直接按手写内容保存",
}: {
	label: ReactNode;
	name: string;
	value: string;
	onValueChange: (next: string) => void;
	options: FreeComboOption[];
	onPick?: (option: FreeComboOption) => void;
	placeholder?: string;
	hint?: ReactNode;
	required?: boolean;
	loading?: boolean;
	maxLength?: number;
	showOnFocus?: boolean;
	onOpenChange?: (open: boolean) => void;
	emptyText?: string;
}) {
	const id = useId();
	const listId = `${id}-list`;
	const [open, setOpen] = useState(false);
	const [active, setActive] = useState(-1);
	const visible =
		open && (showOnFocus || value.trim().length > 0 || options.length > 0);
	const activeOption = options[active];
	function changeOpen(next: boolean) {
		setOpen(next);
		if (!next) setActive(-1);
		onOpenChange?.(next);
	}
	const choose = (option: FreeComboOption) => {
		onValueChange(option.label);
		onPick?.(option);
		changeOpen(false);
	};
	return (
		<Field>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<Popover open={visible} onOpenChange={changeOpen}>
				<PopoverAnchor asChild>
					<Input
						id={id}
						name={name}
						value={value}
						required={required}
						maxLength={maxLength}
						placeholder={placeholder}
						autoComplete="off"
						role="combobox"
						aria-expanded={visible}
						aria-controls={visible ? listId : undefined}
						aria-autocomplete="list"
						aria-activedescendant={
							visible && activeOption ? `${listId}-${active}` : undefined
						}
						aria-describedby={hint ? `${id}-help` : undefined}
						onFocus={() => changeOpen(true)}
						onClick={() => changeOpen(true)}
						onChange={(event) => {
							onValueChange(event.target.value);
							changeOpen(true);
							setActive(-1);
						}}
						onKeyDown={(event) => {
							if (event.nativeEvent.isComposing) return;
							if (event.key === "ArrowDown") {
								event.preventDefault();
								changeOpen(true);
								setActive((current) =>
									Math.min(current + 1, options.length - 1),
								);
							} else if (event.key === "ArrowUp") {
								event.preventDefault();
								setActive((current) => Math.max(current - 1, 0));
							} else if (event.key === "Enter" && visible && activeOption) {
								event.preventDefault();
								choose(activeOption);
							} else if (event.key === "Escape" || event.key === "Tab") {
								changeOpen(false);
							}
						}}
					/>
				</PopoverAnchor>
				<PopoverContent
					align="start"
					className="max-h-[min(18rem,var(--radix-popover-content-available-height))] w-(--radix-popover-trigger-width) min-w-0 overflow-y-auto p-1"
					onOpenAutoFocus={(event) => event.preventDefault()}
					onInteractOutside={(event) => {
						if (
							event.target instanceof Node &&
							document.getElementById(id)?.contains(event.target)
						)
							event.preventDefault();
					}}
				>
					<div id={listId} role="listbox" aria-label={`${name} 候选`}>
						{loading || options.length === 0 ? (
							<p className="px-2 py-1.5 text-muted-foreground text-xs">
								{loading ? "正在搜索" : emptyText}
							</p>
						) : (
							options.map((option, index) => (
								<div key={option.key} role="presentation">
									{option.tag && option.tag !== options[index - 1]?.tag ? (
										<div
											role="presentation"
											className="px-2 pt-1 pb-0.5 text-muted-foreground text-xs"
										>
											{option.tag}
										</div>
									) : null}
									<div
										id={`${listId}-${index}`}
										role="option"
										aria-selected={index === active}
										tabIndex={-1}
										aria-label={
											option.tag ? `${option.label}，${option.tag}` : undefined
										}
										className={cn(
											"flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5 text-sm",
											index === active ? "bg-accent" : "hover:bg-accent",
										)}
										onMouseDown={(event) => event.preventDefault()}
										onClick={() => choose(option)}
										onKeyDown={() => undefined}
									>
										<span className="min-w-0 flex-1 truncate">
											{option.label}
										</span>
										{option.detail ? (
											<span className="shrink-0 text-muted-foreground text-xs">
												{option.detail}
											</span>
										) : null}
									</div>
								</div>
							))
						)}
					</div>
				</PopoverContent>
			</Popover>
			{hint ? (
				<FieldDescription id={`${id}-help`}>{hint}</FieldDescription>
			) : null}
		</Field>
	);
}

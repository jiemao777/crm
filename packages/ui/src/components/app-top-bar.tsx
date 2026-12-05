"use client";

import Search from "@carbon/icons-react/es/Search";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Command, CommandList } from "@crm/ui/components/command";
import {
	Popover,
	PopoverAnchor,
	PopoverContent,
} from "@crm/ui/components/popover";
import { cn } from "@crm/ui/lib/utils";
import { Command as CommandPrimitive } from "cmdk";
import { Slot } from "radix-ui";
import { type ComponentProps, type ReactNode, useRef, useState } from "react";

export function GlobalSearchBar({
	categories,
	category,
	onCategoryChange,
	categoryLabel,
	placeholder,
	submitLabel,
	onSearch,
	commitOnly = false,
	advancedLabel,
	onAdvanced,
	results,
}: {
	categories: { value: string; label: string }[];
	category: string;
	onCategoryChange: (value: string) => void;
	categoryLabel: string;
	placeholder: string;
	submitLabel: string;
	onSearch: (text: string) => void;
	commitOnly?: boolean;
	advancedLabel?: string;
	onAdvanced?: (text: string) => void;
	results?: (text: string, close: () => void) => ReactNode;
}) {
	const [text, setText] = useState("");
	const [open, setOpen] = useState(false);
	const input = useRef<HTMLInputElement>(null);
	const bar = useRef<HTMLElement>(null);
	const submit = (value: string) => {
		if (!commitOnly) setText("");
		onSearch(value);
	};
	const close = () => {
		setText("");
		setOpen(false);
		input.current?.blur();
	};
	const panel = !commitOnly && results !== undefined;
	const inputClassName =
		"min-w-0 flex-1 bg-transparent px-3 text-sm leading-[var(--control-line-height)] outline-none placeholder:text-[color:var(--placeholder-foreground)]";
	const showResults = panel && open && text.trim().length > 0;
	return (
		<Popover
			open={showResults}
			onOpenChange={(next) => {
				if (!next) setOpen(false);
			}}
		>
			<PopoverAnchor asChild>
		<search
			ref={bar}
			data-slot="global-search-bar"
			className="hidden h-8 w-120 max-w-full min-w-0 items-stretch rounded-sm border border-input bg-card focus-within:border-ring focus-within:ring-1 focus-within:ring-ring/50 md:flex"
		>
			<Select value={category} onValueChange={onCategoryChange}>
				<SelectTrigger
					variant="ghost"
					aria-label={categoryLabel}
					className="h-full w-25 shrink-0 rounded-none border-0 border-r border-r-input px-2.5 [&_svg]:opacity-100"
				>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectGroup>
						{categories.map((option) => (
							<SelectItem key={option.value} value={option.value}>
								{option.label}
							</SelectItem>
						))}
					</SelectGroup>
				</SelectContent>
			</Select>
			{panel ? (
				<Command shouldFilter={false} loop className="contents">
					<CommandPrimitive.Input
						ref={input}
						value={text}
						placeholder={placeholder}
						aria-label={placeholder}
						className={inputClassName}
						onValueChange={(value) => {
							setText(value);
							setOpen(true);
						}}
						onFocus={() => setOpen(true)}
						onBlur={() => setOpen(false)}
						onKeyDown={(event) => {
							if (event.key === "Escape") {
								event.preventDefault();
								setOpen(false);
							}
						}}
					/>
					{showResults ? (
						<PopoverContent
							size="fit"
							align="start"
							className="w-(--radix-popover-trigger-width) p-1"
							onOpenAutoFocus={(event) => event.preventDefault()}
							onCloseAutoFocus={(event) => event.preventDefault()}
							onInteractOutside={(event) => {
								if (
									event.target instanceof Node &&
									bar.current?.contains(event.target)
								)
									event.preventDefault();
							}}
							onMouseDown={(event) => event.preventDefault()}
						>
							<CommandList
								data-slot="global-search-results"
								className="max-h-[min(24rem,70svh)]"
							>
								{results(text, close)}
							</CommandList>
						</PopoverContent>
					) : null}
				</Command>
			) : (
				<input
					type="search"
					value={text}
					placeholder={placeholder}
					aria-label={placeholder}
					className={inputClassName}
					onChange={(event) => {
						const value = event.target.value;
						if (commitOnly) { setText(value); return; }
						if (event.nativeEvent instanceof InputEvent && event.nativeEvent.isComposing) {
							setText(value);
							return;
						}
						submit(value);
					}}
					onCompositionEnd={(event) => { if (!commitOnly) submit(event.currentTarget.value); }}
					onKeyDown={(event) => {
						if (event.key === "Enter" && !event.nativeEvent.isComposing) {
							event.preventDefault();
							submit(text);
						}
					}}
					onClick={() => { if (!commitOnly) submit(text); }}
				/>
			)}
			{onAdvanced ? <button type="button" className="shrink-0 px-2 text-xs text-muted-foreground hover:text-foreground" onClick={() => onAdvanced(text)}>{advancedLabel}</button> : null}
			<button
				type="button"
				aria-label={submitLabel}
				className="flex w-9 shrink-0 items-center justify-center text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4"
				onClick={() => {
					if (panel) input.current?.focus();
					else submit(text);
				}}
			>
				<Search />
			</button>
		</search>
			</PopoverAnchor>
		</Popover>
	);
}

export function TopBarAction({
	asChild = false,
	className,
	variant = "pill",
	...props
}: ComponentProps<"button"> & { asChild?: boolean; variant?: "pill" | "icon" }) {
	const Component = asChild ? Slot.Root : "button";
	return (
		<Component
			data-slot="top-bar-action"
			data-variant={variant}
			className={cn(
				"relative flex shrink-0 items-center outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4",
				variant === "pill"
					? "h-7 gap-1 rounded-full border border-transparent px-2 py-0.5 text-sm leading-[22px] text-foreground hover:bg-muted aria-expanded:bg-muted"
					: "size-8 justify-center rounded-control border border-transparent p-0 text-foreground hover:bg-muted aria-expanded:bg-muted",
				className,
			)}
			{...props}
		/>
	);
}

export function TopBarPageActions({
	inline,
	...props
}: ComponentProps<"nav"> & { inline: boolean }) {
	return (
		<nav
			{...props}
			data-slot="top-bar-page-actions"
			data-inline={inline || undefined}
			className={cn(
				"flex min-w-0 flex-wrap items-center gap-2",
				inline && "border-b bg-card px-4 py-2",
			)}
		/>
	);
}

export function TopBarActionContent({
	icon,
	label,
	badge,
}: {
	icon: ReactNode;
	label: string;
	badge?: number;
}) {
	return (
		<>
			<span className="relative flex">
				{icon}
				{badge !== undefined && badge > 0 && (
					<span className="absolute -top-3 left-3 min-w-5 rounded-full bg-destructive px-1 text-center font-medium text-destructive-foreground text-xs leading-4 tabular-nums ring-2 ring-card">
						{badge > 99 ? "99+" : badge}
					</span>
				)}
			</span>
			<span className="hidden lg:inline">{label}</span>
		</>
	);
}

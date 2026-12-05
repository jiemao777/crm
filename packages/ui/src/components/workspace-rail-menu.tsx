"use client";

import {
	Popover,
	PopoverAnchor,
	PopoverContent,
} from "@crm/ui/components/popover";
import { cn } from "@crm/ui/lib/utils";
import { ChevronDown } from "lucide-react";
import { Slot } from "radix-ui";
import { type ReactNode, useId, useRef, useState } from "react";

export function WorkspaceRailMenu({
	label,
	active,
	link,
	children,
}: {
	label: string;
	active: boolean;
	link: ReactNode;
	children: ReactNode;
}) {
	const keyboard = useRef(false);
	const navigation = useRef<HTMLElement>(null);
	const [open, setOpen] = useState(false);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const enter = () => {
		if (timer.current) clearTimeout(timer.current);
		setOpen(true);
	};
	const leave = () => {
		if (timer.current) clearTimeout(timer.current);
		timer.current = setTimeout(() => {
			if (!navigation.current?.contains(document.activeElement)) setOpen(false);
		}, 150);
	};
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverAnchor asChild>
				<Slot.Root
					aria-haspopup="menu"
					aria-expanded={open}
					onMouseEnter={() => {
						keyboard.current = false;
						enter();
					}}
					onMouseLeave={leave}
					onClick={() => setOpen(false)}
					onKeyDown={(event) => {
						if (["ArrowRight", "ArrowDown"].includes(event.key)) {
							event.preventDefault();
							keyboard.current = true;
							enter();
							requestAnimationFrame(() =>
								navigation.current
									?.querySelector<HTMLAnchorElement>("a")
									?.focus(),
							);
						}
					}}
					className={cn(
						"flex size-14 shrink-0 flex-col items-center justify-center gap-1 rounded-sm text-xs leading-4 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-5 [&>span]:pt-1",
						active
							? "bg-rail-primary font-semibold text-rail-primary-foreground"
							: "text-rail-foreground hover:bg-rail-accent",
					)}
				>
					{link}
				</Slot.Root>
			</PopoverAnchor>
			<PopoverContent
				side="right"
				align="start"
				sideOffset={0}
				size="fit"
				aria-label={label}
				onMouseEnter={enter}
				onMouseLeave={leave}
				onOpenAutoFocus={(event) => {
					if (!keyboard.current) event.preventDefault();
				}}
			>
				<nav
					ref={navigation}
					aria-label={label}
					className="flex max-h-[var(--radix-popover-content-available-height)] w-40 flex-col overflow-y-auto rounded-lg bg-rail-popover p-2 text-rail-popover-foreground shadow-[0_2px_4px_1px_rgba(0,0,0,0.08)]"
					onClick={() => setOpen(false)}
				>
					{children}
				</nav>
			</PopoverContent>
		</Popover>
	);
}

export function WorkspaceRailMenuGroup({
	label,
	mobile = false,
}: {
	label: string;
	mobile?: boolean;
}) {
	return (
		<div
			role="presentation"
			className={cn(
				"px-4 pb-1 pt-2 text-xs font-medium",
				mobile ? "ml-4 text-muted-foreground" : "text-rail-foreground opacity-70",
			)}
		>
			{label}
		</div>
	);
}

export function WorkspaceRailMenuLink({
	children,
	active = false,
	mobile = false,
}: {
	children: ReactNode;
	active?: boolean;
	mobile?: boolean;
}) {
	return (
		<Slot.Root
			className={cn(
				"mb-1 flex h-9 w-full shrink-0 items-center rounded-control px-2 text-sm leading-[22px] last:mb-0 outline-none focus-visible:ring-2 focus-visible:ring-ring",
				mobile
					? "min-h-11 hover:bg-muted"
					: "hover:bg-rail-accent hover:text-rail-accent-foreground",
				active &&
					(mobile
						? "bg-sidebar-accent text-sidebar-accent-foreground"
						: "bg-rail-primary text-rail-primary-foreground"),
			)}
		>
			{children}
		</Slot.Root>
	);
}

export function WorkspaceMobileNav({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) {
	return (
		<nav
			aria-label={label}
			className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto p-2"
		>
			{children}
		</nav>
	);
}

export function WorkspaceMobileNavGroup({
	label,
	active,
	link,
	children,
}: {
	label: string;
	active: boolean;
	link: ReactNode;
	children?: ReactNode;
}) {
	const [expanded, setExpanded] = useState(active);
	const panelId = useId();
	return (
		<div className="shrink-0">
			<div className="flex items-center gap-1">
				<div className="min-w-0 flex-1">{link}</div>
				{children && (
					<button
						type="button"
						aria-label={label}
						aria-expanded={expanded}
						aria-controls={expanded ? panelId : undefined}
						onClick={() => setExpanded(!expanded)}
						className="grid size-11 shrink-0 place-items-center rounded-control text-muted-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
					>
						<ChevronDown aria-hidden="true" className={cn("size-4", expanded && "rotate-180")} />
					</button>
				)}
			</div>
			{children && expanded && (
				<div id={panelId} className="ml-5 flex flex-col gap-1 border-l border-sidebar-border pl-2">
					{children}
				</div>
			)}
		</div>
	);
}



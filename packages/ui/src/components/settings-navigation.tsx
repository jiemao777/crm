"use client";

import ChevronDown from "@carbon/icons-react/es/ChevronDown";
import ChevronLeft from "@carbon/icons-react/es/ChevronLeft";
import ChevronRight from "@carbon/icons-react/es/ChevronRight";
import Search from "@carbon/icons-react/es/Search";
import { useUiStyle } from "@crm/ui/hooks/use-ui-style";
import { cn } from "@crm/ui/lib/utils";
import { Slot } from "radix-ui";
import {
	type ComponentProps,
	type MouseEventHandler,
	type ReactNode,
	useEffect,
	useState,
} from "react";

export type SettingsNavigationGroup = {
	id: string;
	label: string;
	icon?: ReactNode;
	items: { id: string; label: string; node: ReactNode }[];
};

export const COLLAPSED_KEY = "crm.administration-nav.collapsed";

type NavigationStorage = {
	getItem(key: string): string | null;
	setItem(key: string, value: string): void;
};

function currentStorage(): NavigationStorage | null {
	try {
		return window.localStorage;
	} catch {
		return null;
	}
}

export function filterGroups(
	groups: SettingsNavigationGroup[],
	query: string,
): SettingsNavigationGroup[] {
	const needle = query.trim().toLowerCase();
	return groups.flatMap((group) => {
		const items = needle
			? group.items.filter((item) =>
					item.label.toLowerCase().includes(needle),
				)
			: group.items;
		return items.length ? [{ ...group, items }] : [];
	});
}

export function readCollapsed(
	storage: NavigationStorage | null = currentStorage(),
): boolean {
	try {
		return storage?.getItem(COLLAPSED_KEY) === "1";
	} catch {
		return false;
	}
}

export function writeCollapsed(
	value: boolean,
	storage: NavigationStorage | null = currentStorage(),
) {
	try {
		storage?.setItem(COLLAPSED_KEY, value ? "1" : "0");
	} catch {}
}

function SettingsNavigationTree({
	groups,
	query,
	empty,
}: {
	groups: SettingsNavigationGroup[];
	query: string;
	empty: string;
}) {
	const [closed, setClosed] = useState<Set<string>>(() => new Set());
	const { uiStyle } = useUiStyle();
	const lark = uiStyle === "lark";
	const visible = filterGroups(groups, query);
	if (!visible.length)
		return (
			<p className="px-2 py-6 text-center text-xs text-muted-foreground">
				{empty}
			</p>
		);
	return (
		<ul className={cn("flex flex-col", lark ? "gap-2.5" : "gap-3")}>
			{visible.map((group) => {
				const open = Boolean(query.trim()) || !closed.has(group.id);
				const listId = `settings-navigation-${group.id}`;
				return (
					<li key={group.id} className="flex flex-col gap-0.5">
						<button
							type="button"
							aria-expanded={open}
							aria-controls={listId}
							onClick={() =>
								setClosed((current) => {
									const next = new Set(current);
									if (next.has(group.id)) next.delete(group.id);
									else next.add(group.id);
									return next;
								})
							}
							className={cn(
								"flex h-8 w-full items-center gap-1.5 text-left font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-3.5 [&_svg]:shrink-0",
								lark
									? "rounded-lg px-2 text-xs text-muted-foreground hover:bg-muted/70 hover:text-foreground"
									: "rounded-sm px-1.5 text-admin-nav-foreground text-sm",
							)}
						>
							{group.icon}
							<span className="min-w-0 flex-1 truncate">{group.label}</span>
							<ChevronDown
								aria-hidden
								className={cn("transition-transform", !open && "-rotate-90")}
							/>
						</button>
						<ul id={listId} hidden={!open} className="flex flex-col gap-0.5">
							{group.items.map((item) => (
								<li key={item.id}>{item.node}</li>
							))}
						</ul>
					</li>
				);
			})}
		</ul>
	);
}

export function SettingsNavigation({
	title,
	current,
	groups,
	searchLabel,
	emptyLabel,
	collapseLabel,
	expandLabel,
}: {
	title: string;
	current: string;
	groups: SettingsNavigationGroup[];
	searchLabel: string;
	emptyLabel: string;
	collapseLabel: string;
	expandLabel: string;
}) {
	const [query, setQuery] = useState("");
	const [collapsed, setCollapsed] = useState(false);
	const { uiStyle } = useUiStyle();
	const lark = uiStyle === "lark";
	useEffect(() => setCollapsed(readCollapsed()), []);
	const toggle = (value: boolean) => {
		setCollapsed(value);
		writeCollapsed(value);
	};
	const search = (
		<label className="relative block">
			<span className="sr-only">{searchLabel}</span>
			<input
				type="search"
				value={query}
				placeholder={searchLabel}
				onChange={(event) => setQuery(event.target.value)}
				className={cn(
					"w-full border border-control-border bg-card pr-7 text-xs outline-none placeholder:text-placeholder-foreground focus-visible:border-primary [&::-webkit-search-cancel-button]:hidden",
					lark
						? "h-8 rounded-lg pl-2.5 focus-visible:ring-2 focus-visible:ring-ring/20"
						: "h-7 rounded-sm pl-2",
				)}
			/>
			<Search
				aria-hidden
				className="-translate-y-1/2 pointer-events-none absolute top-1/2 right-2 size-3.5 text-muted-foreground"
			/>
		</label>
	);
	const tree = (
		<SettingsNavigationTree groups={groups} query={query} empty={emptyLabel} />
	);
	return (
		<div data-slot="settings-navigation" className="relative shrink-0">
			{collapsed ? (
				<button
					type="button"
					aria-label={expandLabel}
					onClick={() => toggle(false)}
					className="absolute top-5 left-2 z-10 hidden size-5 items-center justify-center rounded-full border border-admin-nav-border bg-card text-muted-foreground shadow-xs outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring md:flex [&_svg]:size-3"
				>
					<ChevronRight aria-hidden />
				</button>
			) : (
				<aside
					aria-label={title}
					className={cn(
						"hidden h-full flex-col overflow-hidden border-r md:flex",
						lark
							? "w-[216px] border-border bg-sidebar/70"
							: "w-[161px] border-admin-nav-border bg-sidebar",
					)}
				>
					<div
						className={cn(
							"flex shrink-0 items-center justify-between",
							lark ? "h-[52px] px-3.5" : "h-12 pl-3",
						)}
					>
						<h2
							className={cn(
								"truncate font-semibold",
								lark
									? "text-[15px] text-foreground"
									: "text-admin-nav-title text-lg leading-9",
							)}
						>
							{title}
						</h2>
						<button
							type="button"
							aria-label={collapseLabel}
							onClick={() => toggle(true)}
							className={cn(
								"flex size-7 shrink-0 items-center justify-center text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-3",
								lark
									? "rounded-lg hover:bg-muted hover:text-foreground"
									: "rounded-sm hover:text-primary",
							)}
						>
							<ChevronLeft aria-hidden />
						</button>
					</div>
					<div className={cn("shrink-0", lark ? "px-2.5 pt-1 pb-2.5" : "px-2 pt-2 pb-[11px]")}>
						{search}
					</div>
					<nav
						aria-label={title}
						className={cn(
							"min-h-0 flex-1 overflow-y-auto pb-4",
							lark ? "px-2.5" : "px-2",
						)}
					>
						{tree}
					</nav>
				</aside>
			)}
			<details className="group border-b bg-sidebar md:hidden">
				<summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
					<span className="min-w-0 truncate font-medium text-sm">
						{title} · {current}
					</span>
					<ChevronDown className="size-4 shrink-0 transition-transform group-open:rotate-180" />
				</summary>
				<div className="flex flex-col gap-3 px-3 pb-3">
					{search}
					<nav aria-label={title}>{tree}</nav>
				</div>
			</details>
		</div>
	);
}

export function SettingsNavigationLink({
	active,
	...props
}: Omit<ComponentProps<"a">, "onClick"> & {
	active: boolean;
	onClick?: MouseEventHandler<HTMLElement>;
}) {
	const { uiStyle } = useUiStyle();
	const lark = uiStyle === "lark";
	return (
		<Slot.Root
			{...props}
			onClick={(event) => {
				props.onClick?.(event);
				if (!event.defaultPrevented) {
					event.currentTarget.closest("details")?.removeAttribute("open");
				}
			}}
			aria-current={active ? "page" : undefined}
			className={cn(
				"flex h-8 items-center truncate outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
				lark
					? "rounded-lg pr-2.5 pl-7 text-[13px] text-foreground/80 hover:bg-muted hover:text-foreground"
					: "rounded-sm pr-2 pl-[26px] text-admin-nav-foreground text-sm hover:text-primary",
				active &&
					(lark
						? "bg-accent font-medium text-primary hover:bg-accent hover:text-primary"
						: "bg-admin-nav-active font-semibold"),
			)}
		/>
	);
}

"use client";

import ChevronDown from "@carbon/icons-react/es/ChevronDown";
import ChevronLeft from "@carbon/icons-react/es/ChevronLeft";
import ChevronRight from "@carbon/icons-react/es/ChevronRight";
import { cn } from "@crm/ui/lib/utils";
import { useUiStyle } from "@crm/ui/hooks/use-ui-style";
import { Slot } from "radix-ui";
import { type ComponentProps, type ReactNode, useId, useState } from "react";

export function WorkspaceHeader(props: ComponentProps<"header">) {
	return (
		<header
			data-slot="workspace-header"
			{...props}
			className={cn(
				"flex h-14 shrink-0 items-center gap-2 border-b border-header-border bg-card px-3 text-card-foreground md:gap-4 md:px-4 [view-transition-name:app-header]",
				props.className,
			)}
		/>
	);
}

export function WorkspaceRail(props: ComponentProps<"nav">) {
	return (
		<nav
			data-slot="workspace-rail"
			{...props}
			className={cn(
				"hidden w-18 shrink-0 flex-col items-center gap-1 bg-rail p-2 text-rail-foreground md:flex [view-transition-name:app-rail]",
				props.className,
			)}
		/>
	);
}

export function WorkspaceRailLink({
	active,
	children,
	...props
}: ComponentProps<"a"> & { active: boolean }) {
	return (
		<Slot.Root
			{...props}
			aria-current={active ? "page" : undefined}
			className={cn(
				"flex size-14 shrink-0 flex-col items-center justify-center gap-1 rounded-sm text-center text-xs leading-4 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-rail [&_svg]:size-5 [&>span]:pt-1",
				active
					? "bg-rail-primary text-rail-primary-foreground font-semibold hover:bg-rail-primary/90"
					: "text-rail-foreground hover:bg-rail-accent hover:text-rail-accent-foreground",
			)}
		>
			{children}
		</Slot.Root>
	);
}

export type CustomerGroup = {
	id: string;
	label: string;
	value: string;
	count?: number;
	options: { value: string; label: string; count?: number }[];
};

export function CustomerWorkspace({
	title,
	navigation,
	groups,
	onSelect,
	allLabel,
	collapseLabel,
	expandLabel,
	children,
	defaultCollapsed = false,
	groupExtras,
	onDimensionSelect,
}: {
	onDimensionSelect?: (id: string) => void;
	defaultCollapsed?: boolean;
	groupExtras?: Record<string, ReactNode>;
	title: string;
	navigation?: ReactNode;
	groups: CustomerGroup[];
	onSelect: (id: string, value: string) => void;
	allLabel: string;
	collapseLabel: string;
	expandLabel: string;
	children: ReactNode;
}) {
	const [collapsed, setCollapsed] = useState(defaultCollapsed);
	const { uiStyle } = useUiStyle();
	const lark = uiStyle === "lark";
	const id = useId();
	return (
		<div
			data-slot="customer-workspace"
			data-collapsed={collapsed || undefined}
			className="relative flex min-h-0 min-w-0 flex-1 flex-col rounded-lg bg-card lg:flex-row"
		>
			<aside
				id={id}
				aria-label={title}
				className={cn(
					"flex max-h-64 min-h-0 shrink-0 flex-col overflow-y-auto border-b p-2 lg:max-h-none lg:border-r lg:border-b-0",
					lark && "gap-1 bg-sidebar/70 p-2.5",
					collapsed ? "lg:hidden" : lark ? "lg:w-[228px]" : "lg:w-60",
				)}
			>
				{navigation}
				<nav aria-label={title} className="flex flex-col gap-0.5">
					{groups.map((group) => (
						<div key={group.id}><CustomerGroupRow
							group={group}
							allLabel={allLabel}
							onSelect={onSelect}
							onDimensionSelect={onDimensionSelect}
						/>{groupExtras?.[group.id]}</div>
					))}
				</nav>
			</aside>
			<button
				type="button"
				aria-label={collapsed ? expandLabel : collapseLabel}
				aria-expanded={!collapsed}
				aria-controls={id}
				onClick={() => setCollapsed(!collapsed)}
				className={cn(
					"absolute top-1/2 z-20 hidden h-10 w-4 -translate-y-1/2 items-center justify-center rounded-sm border bg-card text-muted-foreground shadow-sm outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring lg:flex [&_svg]:size-3.5",
					collapsed
						? "left-0"
						: lark
							? "left-[228px] -translate-x-1/2"
							: "left-60 -translate-x-1/2",
				)}
			>
				{collapsed ? <ChevronRight /> : <ChevronLeft />}
			</button>
			<div
				data-slot="customer-workspace-body"
				className={cn(
					"flex min-h-0 min-w-0 flex-1 flex-col",
					!lark && "p-4",
				)}
			>
				{children}
			</div>
		</div>
	);
}

function CustomerGroupRow({
	group,
	allLabel,
	onSelect,
	onDimensionSelect,
}: {
	onDimensionSelect?: (id: string) => void;
	group: CustomerGroup;
	allLabel: string;
	onSelect: (id: string, value: string) => void;
}) {
	const selected = group.options.find((option) => option.value === group.value);
	const [open, setOpen] = useState(group.value !== "all");
	const { uiStyle } = useUiStyle();
	const lark = uiStyle === "lark";
	const listId = useId();
	return (
		<section className="flex flex-col">
			<button
				type="button"
				aria-expanded={open}
				aria-controls={listId}
				onClick={() => { setOpen(!open); onDimensionSelect?.(group.id); }}
				className={cn(
					"flex shrink-0 items-center gap-2 pr-3 pl-2 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground",
					lark ? "h-8 rounded-lg text-[13px] font-medium" : "h-10 rounded-sm text-sm",
				)}
			>
				{open ? <ChevronDown /> : <ChevronRight />}
				<span className="min-w-0 flex-1 truncate" title={group.label}>
					{group.label}
				</span>
				<span className="max-w-24 shrink-0 truncate text-muted-foreground text-xs tabular-nums">
					{group.count !== undefined ? group.count.toLocaleString() : selected?.label ?? allLabel}
				</span>
			</button>
			{open && (
				<div id={listId} role="group" aria-label={group.label} className="flex flex-col gap-0.5">
					{group.options.map((option) => {
						const active = group.value === option.value;
						return (
							<button
								type="button"
								key={option.value}
								aria-pressed={active}
								onClick={() =>
									onSelect(group.id, active ? "all" : option.value)
								}
								className={cn(
									"flex shrink-0 items-center justify-between gap-2 pr-3 pl-8 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
									lark ? "h-8 rounded-lg text-[13px]" : "h-10 rounded-sm text-sm",
									active &&
										(lark
											? "bg-accent font-medium text-accent-foreground"
											: "bg-customer-selection text-primary"),
								)}
							>
								<span className="min-w-0 truncate" title={option.label}>
									{option.label}
								</span>
								{option.count !== undefined && (
									<span className="shrink-0 text-muted-foreground tabular-nums">
										{option.count.toLocaleString()}
									</span>
								)}
							</button>
						);
					})}
				</div>
			)}
		</section>
	);
}

export function CustomerDetailLayout({
	sidebar,
	profile,
	summaryLabel,
	surface = "sheet",
	children,
}: {
	sidebar?: ReactNode;
	profile?: ReactNode;
	summaryLabel: string;
	surface?: "sheet" | "page";
	children: ReactNode;
}) {
	if (surface === "page")
		return (
			<div
				data-slot="customer-detail-layout"
				data-surface="page"
				className="grid min-w-0 gap-4 lg:grid-cols-[minmax(20rem,26.5rem)_minmax(0,1fr)] lg:items-start"
			>
				<aside className="flex min-w-0 flex-col gap-4 *:overflow-hidden *:rounded-lg *:bg-card *:data-[slot=record-insight]:border-0">
					{profile}
					{sidebar}
				</aside>
				<div className="flex min-w-0 flex-col gap-4 *:overflow-hidden *:rounded-lg *:bg-card">
					{children}
				</div>
			</div>
		);
	if (!sidebar) return <>{children}</>;
	return (
		<div
			data-slot="customer-detail-layout"
			className="flex min-h-0 flex-1 flex-col lg:flex-row"
		>
			<aside className="hidden min-h-0 shrink-0 flex-col overflow-y-auto border-r bg-muted/20 lg:flex lg:w-72">
				{sidebar}
			</aside>
			<details className="shrink-0 border-b bg-muted/20 lg:hidden">
				<summary className="cursor-pointer px-5 py-3 font-medium text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
					{summaryLabel}
				</summary>
				<div className="max-h-52 overflow-y-auto">{sidebar}</div>
			</details>
			<div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
		</div>
	);
}

export function CustomerDetailTabBody({ children }: { children: ReactNode }) {
	return (
		<div data-slot="customer-detail-tab-body" className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4 [&>*]:shrink-0">
			{children}
		</div>
	);
}

export function CustomerSummaryAction(props: ComponentProps<"button">) {
	return (
		<button
			type="button"
			className="max-w-full break-words text-left text-sm underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
			{...props}
		/>
	);
}

export function CustomerSummary({
	title,
	action,
	fields,
	children,
}: {
	title: string;
	action?: ReactNode;
	fields: { id?: string; label: string; value: ReactNode }[];
	children?: ReactNode;
}) {
	return (
		<section className="flex flex-col gap-3 p-4">
			<div className="flex min-w-0 items-center justify-between gap-2">
				<h3 className="min-w-0 font-semibold text-base">{title}</h3>
				{action ? (
					<div className="flex shrink-0 items-center gap-1">{action}</div>
				) : null}
			</div>
			<dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-3">
				{fields
					.filter(
						(field) =>
							field.value !== null &&
							field.value !== undefined &&
							field.value !== "",
					)
					.map((field) => (
						<div key={field.id ?? field.label} className="contents">
							<dt className="min-w-0 break-words text-muted-foreground">
								{field.label}
							</dt>
							<dd className="min-w-0 break-words">{field.value}</dd>
						</div>
					))}
			</dl>
			{children}
		</section>
	);
}

export function CustomerContactCards({
	title,
	action,
	empty,
	contacts,
}: {
	title: string;
	action?: ReactNode;
	empty?: ReactNode;
	contacts: {
		id: string;
		name: ReactNode;
		badge?: ReactNode;
		actions?: ReactNode;
		fields: { label: string; value: ReactNode }[];
	}[];
}) {
	return (
		<section
			data-slot="customer-contact-cards"
			className="flex flex-col gap-3 p-4"
		>
			<div className="flex min-w-0 items-center justify-between gap-2">
				<h3 className="min-w-0 font-semibold text-base">{title}</h3>
				{action ? (
					<div className="flex shrink-0 items-center gap-1">{action}</div>
				) : null}
			</div>
			{contacts.length === 0 && empty ? (
				<p className="text-muted-foreground">{empty}</p>
			) : null}
			<ul className="flex flex-col divide-y">
				{contacts.map((contact) => (
					<li
						key={contact.id}
						className="flex min-w-0 flex-col gap-2 py-3 first:pt-0 last:pb-0"
					>
						<div className="flex min-w-0 items-center justify-between gap-2">
							<div className="flex min-w-0 items-center gap-2 font-semibold">
								{contact.name}
								{contact.badge}
							</div>
							{contact.actions ? (
								<div className="flex shrink-0 items-center gap-0.5">
									{contact.actions}
								</div>
							) : null}
						</div>
						<dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-2">
							{contact.fields
								.filter(
									(field) =>
										field.value !== null &&
										field.value !== undefined &&
										field.value !== "",
								)
								.map((field) => (
									<div key={field.label} className="contents">
										<dt className="text-muted-foreground">{field.label}</dt>
										<dd className="min-w-0 break-words">{field.value}</dd>
									</div>
								))}
						</dl>
					</li>
				))}
			</ul>
		</section>
	);
}

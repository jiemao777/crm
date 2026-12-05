"use client";

import ChevronDown from "@carbon/icons-react/es/ChevronDown";
import ChevronRight from "@carbon/icons-react/es/ChevronRight";
import { Tabs, TabsList, TabsTrigger } from "@crm/ui/components/tabs";
import { useUiStyle } from "@crm/ui/hooks/use-ui-style";
import { cn } from "@crm/ui/lib/utils";
import { useState } from "react";

export function CustomerSidebarTabs({
	value,
	onChange,
	labels,
}: {
	value: string;
	onChange: (value: string) => void;
	labels: [string, string];
}) {
	const { uiStyle } = useUiStyle();
	if (uiStyle === "lark") {
		return (
			<div
				role="tablist"
				className="mb-2 grid grid-cols-2 gap-0.5 rounded-lg bg-muted p-[3px]"
			>
				{(
					[
						["regular", labels[0]],
						["ai", labels[1]],
					] as const
				).map(([id, label]) => {
					const active = value === id;
					return (
						<button
							key={id}
							type="button"
							role="tab"
							aria-selected={active}
							onClick={() => onChange(id)}
							className={cn(
								"h-7 rounded-md px-2 text-[13px] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
								active
									? "bg-card font-medium text-foreground shadow-2xs"
									: "text-muted-foreground hover:text-foreground",
							)}
						>
							{label}
						</button>
					);
				})}
			</div>
		);
	}
	return (
		<Tabs value={value} onValueChange={onChange}>
			<TabsList variant="line">
				<TabsTrigger value="regular">{labels[0]}</TabsTrigger>
				<TabsTrigger value="ai">{labels[1]}</TabsTrigger>
			</TabsList>
		</Tabs>
	);
}

export function CustomerSidebarLink({
	label,
	count,
	active,
	onClick,
	nested = false,
	compact = false,
}: {
	label: string;
	count?: number;
	active: boolean;
	onClick: () => void;
	nested?: boolean;
	compact?: boolean;
}) {
	const { uiStyle } = useUiStyle();
	const lark = uiStyle === "lark";
	return (
		<button
			type="button"
			aria-pressed={active}
			onClick={onClick}
			className={cn(
				"flex w-full shrink-0 items-center justify-between gap-2 pr-3 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
				lark ? "h-8 rounded-lg text-[13px]" : "h-10 rounded-sm text-sm",
				nested
					? lark
						? "pl-8"
						: "pl-10"
					: compact
						? "min-w-0 w-auto flex-1 shrink pl-1"
						: lark
							? "pl-3"
							: "pl-7",
				active &&
					(lark
						? "bg-accent font-medium text-accent-foreground"
						: "bg-customer-selection text-primary"),
			)}
		>
			<span className="truncate" title={label}>
				{label}
			</span>
			<span className="shrink-0 text-xs text-muted-foreground tabular-nums">
				{count?.toLocaleString() ?? "—"}
			</span>
		</button>
	);
}

export type CustomerMonitorNavItem = {
	id: string;
	label: string;
	count?: number;
	children?: { id: string; label: string; count?: number }[];
};

export function CustomerMonitorNavigation({
	title,
	items,
	selected,
	onSelect,
}: {
	title: string;
	items: CustomerMonitorNavItem[];
	selected?: string;
	onSelect: (id: string) => void;
}) {
	const { uiStyle } = useUiStyle();
	const lark = uiStyle === "lark";
	const [expanded, setExpanded] = useState<string[]>(() =>
		items
			.filter(
				(item) =>
					item.id === selected ||
					item.children?.some((child) => child.id === selected),
			)
			.map((item) => item.id),
	);
	return (
		<section>
			<h2
				className={cn(
					"flex items-center px-2 text-sm",
					lark ? "h-9 font-semibold" : "h-12 font-bold",
				)}
			>
				{title}
			</h2>
			<nav aria-label={title} className={cn(lark && "flex flex-col gap-0.5")}>
				{items.map((item) => (
					<div key={item.id}>
						{item.children?.length ? (
							<>
								<div
									className={cn(
										"flex items-center",
										lark ? "h-8" : "h-10",
									)}
								>
									<button
										type="button"
										aria-label={item.label}
										aria-expanded={expanded.includes(item.id)}
										onClick={() =>
											setExpanded((previous) =>
												previous.includes(item.id)
													? previous.filter((id) => id !== item.id)
													: [...previous, item.id],
											)
										}
										className="flex size-6 shrink-0 items-center justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4"
									>
										{expanded.includes(item.id) ? (
											<ChevronDown />
										) : (
											<ChevronRight />
										)}
									</button>
									<CustomerSidebarLink
										compact
										label={item.label}
										count={item.count}
										active={selected === item.id}
										onClick={() => {
											setExpanded((previous) => [
												...new Set([...previous, item.id]),
											]);
											onSelect(item.id);
										}}
									/>
								</div>
								{expanded.includes(item.id) &&
									item.children.map((child) => (
										<CustomerSidebarLink
											key={child.id}
											{...child}
											nested
											active={selected === child.id}
											onClick={() => onSelect(child.id)}
										/>
									))}
							</>
						) : (
							<CustomerSidebarLink
								{...item}
								active={selected === item.id}
								onClick={() => onSelect(item.id)}
							/>
						)}
					</div>
				))}
			</nav>
		</section>
	);
}

"use client";

import Filter from "@carbon/icons-react/es/Filter";
import Settings from "@carbon/icons-react/es/Settings";
import { Button } from "@crm/ui/components/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@crm/ui/components/tooltip";
import type { ReactNode } from "react";
import { useState } from "react";
import "./customer-list-toolbar.css";
import { CustomerSettingsScope } from "@crm/ui/components/customer-column-settings";
import { Sheet, SheetTrigger, SheetContent, SheetHeader, SheetTitle, SheetBody, SheetFooter, SheetClose } from "@crm/ui/components/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@crm/ui/components/tabs";
import { useUiStyle } from "@crm/ui/hooks/use-ui-style";
import { cn } from "@crm/ui/lib/utils";

export function CustomerSearchField({
	label,
	compact = false,
	children,
}: {
	label: string;
	compact?: boolean;
	children: ReactNode;
}) {
	return (
		<div
			data-slot="customer-search-field"
			data-compact={compact || undefined}
		>
			<span>{label}</span>
			{children}
		</div>
	);
}

export function CustomerListHeader({
	title,
	tabs,
	actions,
}: {
	title: string;
	tabs: ReactNode;
	actions: ReactNode;
}) {
	return (
		<header
			data-slot="customer-list-header"
			className="flex flex-wrap items-center justify-between gap-3"
		>
			<div className="flex min-w-0 flex-wrap items-center gap-3">
				<h1 className="min-w-0 break-words font-semibold text-lg leading-7">{title}</h1>
				{tabs}
			</div>
			<div className="flex flex-wrap items-center gap-2">{actions}</div>
		</header>
	);
}

export function CustomerListMore({
	compact = false,
	label,
	icon,
	children,
}: {
	label: string;
	icon?: ReactNode;
	compact?: boolean;
	children: ReactNode;
}) {
	return (
		<Popover>
			<PopoverTrigger asChild>
				{icon ? (
					<Button variant="ghost" size="icon" aria-label={label}>
						{icon}
					</Button>
				) : (
					<Button variant="outline">
						{label}
					</Button>
				)}
			</PopoverTrigger>
			<PopoverContent
				forceMount
				align="end"
				aria-label={label}
				data-slot={compact ? "customer-row-menu" : undefined}
				className="max-h-96 max-w-[calc(100vw-2rem)] overflow-y-auto data-[state=closed]:hidden [&>p]:text-xs [&>button]:w-full [&>button]:justify-start"
			>
				{children}
			</PopoverContent>
		</Popover>
	);
}

export function CustomerTableToolbar({
	summary,
	search,
	filters,
	advanced,
	advancedTabs,
	settings,
	filterLabel,
	filterTitle,
	settingsLabel,
	clearLabel,
	closeLabel,
	applyLabel,
	activeCount,
	onClear,
}: {
	summary: ReactNode;
	search: ReactNode;
	filters: ReactNode;
	advanced?: ReactNode;
	advancedTabs?: { simple: string; advanced: string };
	settings: ReactNode;
	filterLabel: string;
	filterTitle?: string;
	settingsLabel: string;
	clearLabel: string;
	closeLabel: string;
	applyLabel: string;
	activeCount: number;
	onClear: () => void;
}) {
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [filterTab, setFilterTab] = useState("simple");
	const { uiStyle } = useUiStyle();
	const lark = uiStyle === "lark";
	return (
		<div
			data-slot="customer-table-toolbar"
			className={cn(
				"flex min-w-0 flex-wrap items-center gap-2",
				lark && "border-surface-divider border-b pb-3",
			)}
		>
			<div className="mr-auto flex min-w-0 max-w-full flex-wrap items-baseline gap-2 break-words text-sm">
				{summary}
			</div>
			<div className="min-w-0 max-w-full">{search}</div>
			<Sheet>
				<Tooltip>
					<TooltipTrigger asChild>
						<SheetTrigger asChild>
							{lark ? (
								<Button
									variant="outline"
									size="sm"
									aria-label={
										activeCount ? `${filterLabel} (${activeCount})` : filterLabel
									}
									data-active={activeCount ? true : undefined}
									className={cn(
										"h-8 gap-1.5 px-3 text-[13px]",
										activeCount > 0 &&
											"border-primary/35 bg-accent text-primary hover:bg-accent/80 hover:text-primary",
									)}
								>
									<Filter />
									<span>{filterLabel}</span>
									{activeCount ? (
										<span className="min-w-4.5 rounded-full bg-primary px-1.5 text-center font-semibold text-primary-foreground text-xs leading-4.5 tabular-nums">
											{activeCount}
										</span>
									) : null}
								</Button>
							) : (
								<Button
									variant="ghost"
									size="icon-sm"
									aria-label={
										activeCount ? `${filterLabel} (${activeCount})` : filterLabel
									}
									data-active={activeCount ? true : undefined}
									className="relative data-active:text-primary"
								>
									<Filter />
									{activeCount ? (
										<span className="absolute -top-1 -right-1 min-w-4 rounded-full bg-primary px-1 text-center text-primary-foreground text-xs leading-4 tabular-nums">
											{activeCount}
										</span>
									) : null}
								</Button>
							)}
						</SheetTrigger>
					</TooltipTrigger>
					<TooltipContent>{filterLabel}</TooltipContent>
				</Tooltip>
				<SheetContent size="customer" surface="customer" closeLabel={closeLabel} aria-describedby={undefined}>
					<SheetHeader><SheetTitle>{filterTitle ?? filterLabel}</SheetTitle></SheetHeader>
					<SheetBody>
						{advanced && advancedTabs ? (
							<Tabs value={filterTab} onValueChange={setFilterTab}>
								<TabsList variant="filled">
									<TabsTrigger value="simple">{advancedTabs.simple}</TabsTrigger>
									<TabsTrigger value="advanced">{advancedTabs.advanced}</TabsTrigger>
								</TabsList>
								<TabsContent value="simple">
									<div data-slot="customer-filter-fields">{filters}</div>
								</TabsContent>
								<TabsContent value="advanced">{advanced}</TabsContent>
							</Tabs>
						) : (
							<div data-slot="customer-filter-fields">{filters}</div>
						)}
					</SheetBody>
					<SheetFooter>
					<Button
						variant="outline"
						size="sm"
						disabled={!activeCount}
						onClick={onClear}
					>
						{clearLabel}
					</Button>
					<SheetClose asChild><Button>{applyLabel}</Button></SheetClose>
					</SheetFooter>
				</SheetContent>
			</Sheet>
			<Popover open={settingsOpen} onOpenChange={setSettingsOpen}>
				<Tooltip>
					<TooltipTrigger asChild>
						<PopoverTrigger asChild>
							<Button
								variant={lark ? "outline" : "ghost"}
								size={lark ? "icon" : "icon-sm"}
								aria-label={settingsLabel}
							>
								<Settings />
							</Button>
						</PopoverTrigger>
					</TooltipTrigger>
					<TooltipContent>{settingsLabel}</TooltipContent>
				</Tooltip>
				<PopoverContent
					forceMount
					data-customer-settings
					align="end"
					aria-label={settingsLabel}
					className="max-h-[calc(100svh-2rem)] max-w-[calc(100vw-2rem)] overflow-y-auto data-[state=closed]:hidden"
				>
					<CustomerSettingsScope.Provider value={() => setSettingsOpen(false)}>
						{settings}
					</CustomerSettingsScope.Provider>
				</PopoverContent>
			</Popover>
		</div>
	);
}

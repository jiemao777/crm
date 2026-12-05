"use client";

import ArrowLeft from "@carbon/icons-react/es/ArrowLeft";
import Close from "@carbon/icons-react/es/Close";
import { Button } from "@crm/ui/components/button";
import { CustomerSheetResizer } from "@crm/ui/components/customer-sheet-resizer";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@crm/ui/components/empty";
import type { CarbonIcon } from "@crm/ui/components/icon";
import { Icon } from "@crm/ui/components/icon";
import { ScrollableTabsList } from "@crm/ui/components/scrollable-tabs-list";
import { Separator } from "@crm/ui/components/separator";
import type { SheetSize } from "@crm/ui/components/sheet";
import "@crm/ui/components/customer-approved";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@crm/ui/components/tabs";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@crm/ui/components/tooltip";
import { cn } from "@crm/ui/lib/utils";
import { type ComponentProps, type ReactNode, useRef, useState } from "react";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@/components/responsive-sheet";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";
import { useCustomerDrawerSummary } from "@/lib/use-customer-drawer-summary";

const GUTTER = "px-5";

export const SECTION_TITLE = "font-semibold text-base text-foreground";

export const PROPERTY_ROW = "flex flex-col gap-1";

export const PROPERTY_LABEL = "truncate text-muted-foreground text-sm/5";

const PROPERTY_CELL = "border border-transparent";

function PlainTabsList({
	previousLabel: _previousLabel,
	nextLabel: _nextLabel,
	...props
}: ComponentProps<typeof ScrollableTabsList>) {
	return <TabsList {...props} />;
}

export function DetailSheet({
	open,
	onOpenChange,
	size = "2xl",
	className,
	children,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	size?: SheetSize;
	className?: string;
	children: ReactNode;
}) {
	const content = useRef<HTMLDivElement>(null);
	const returnFocus = useRef<HTMLElement | null>(null);
	const { language } = useLanguage();

	return (
		<Sheet open={open} onOpenChange={onOpenChange} modal={size !== "customer"}>
			<SheetContent
				ref={content}
				data-customer-design={size === "customer" ? "approved" : undefined}
				side="right"
				size={size}
				showCloseButton={false}
				onKeyDown={(event) => {
					if (size !== "customer" || event.key !== "Escape") return;
					const target = event.target;
					if (!(target instanceof Element)) return;
					if (
						target.closest(
							'input, textarea, select, [contenteditable="true"], [data-inline-edit="true"]',
						)
					)
						return;
					if (
						target.closest(
							'[role="dialog"], [role="menu"], [role="listbox"], [data-slot="popover-content"]',
						) !== event.currentTarget
					)
						return;
					event.preventDefault();
					event.stopPropagation();
					onOpenChange(false);
				}}
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					const active = document.activeElement;
					returnFocus.current =
						active instanceof HTMLElement && active !== document.body
							? active
							: null;
					const title = content.current?.querySelector<HTMLElement>(
						'[data-slot="sheet-title"]',
					);
					if (title) title.focus();
					else content.current?.focus();
				}}
				onCloseAutoFocus={(event) => {
					const target = returnFocus.current;
					returnFocus.current = null;
					if (!target || !document.contains(target)) return;
					event.preventDefault();
					target.focus({ preventScroll: true });
				}}
				className={cn("flex flex-col gap-0 p-0 outline-none", className)}
			>
				{size === "customer" ? (
					<CustomerSheetResizer
						label={localizeUiText(language, "拖动调整宽度", "Drag to resize")}
					/>
				) : null}
				{children}
			</SheetContent>
		</Sheet>
	);
}

export function DetailSheetHeader({
	media,
	title,
	description,
	note,
	actions,
	onBack,
	onClose,
	compact = false,
	summary,
}: {
	compact?: boolean;
	summary?: ReactNode;
	media?: ReactNode;
	title: ReactNode;
	description?: ReactNode;
	note?: ReactNode;
	actions?: ReactNode;
	onBack?: () => void;
	onClose: () => void;
}) {
	const { t } = useLanguage();
	const summaryState = useCustomerDrawerSummary();
	return (
		<SheetHeader
			expanded={compact}
			className={cn("gap-0 border-b py-3", GUTTER)}
		>
			<div className={cn("flex items-start gap-3", compact && "flex-wrap")}>
				{onBack ? (
					<Tooltip>
						<TooltipTrigger asChild>
							<Button variant="ghost" size="icon-sm" onClick={onBack}>
								<Icon icon={ArrowLeft} />
								<span className="sr-only">{t("common.back")}</span>
							</Button>
						</TooltipTrigger>
						<TooltipContent>{t("common.back")}</TooltipContent>
					</Tooltip>
				) : null}

				{media}

				<div className="min-w-0 flex-1 space-y-0.5 pt-0.5">
					<SheetTitle
						size="lg"
						tabIndex={-1}
						className="wrap-anywhere outline-none"
					>
						{title}
					</SheetTitle>
					{description ? (
						<SheetDescription className="wrap-anywhere">
							{description}
						</SheetDescription>
					) : null}
					{note ? (
						<div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs">
							{note}
						</div>
					) : null}
				</div>

				<div
					data-slot={compact ? "customer-drawer-actions" : undefined}
					className={cn(
						"flex shrink-0 items-center gap-1",
						compact && "w-full flex-wrap justify-end",
					)}
				>
					{actions}
					{actions ? (
						<Separator orientation="vertical" className="mx-1 h-5" />
					) : null}
					<Button variant="ghost" size="icon-sm" onClick={onClose}>
						<Icon icon={Close} />
						<span className="sr-only">{t("common.close")}</span>
					</Button>
				</div>
			</div>
			{summary ? (
				<div
					data-slot="customer-drawer-summary"
					data-hide-empty={summaryState.compact || undefined}
					hidden={!summaryState.expanded}
					className="flex min-w-0 flex-col gap-3 pt-3 text-left"
				>
					{summary}
				</div>
			) : null}
			{summary ? (
				<div className="flex justify-end">
					<Button
						variant="link"
						size="sm"
						aria-expanded={summaryState.expanded && !summaryState.compact}
						onClick={summaryState.toggle}
					>
						{summaryState.compact
							? "显示更多资料"
							: summaryState.expanded
								? "收起资料"
								: "展开资料"}
					</Button>
				</div>
			) : null}
		</SheetHeader>
	);
}

export function DetailSheetStats({ children }: { children: ReactNode }) {
	return (
		<dl className="flex shrink-0 divide-x border-b bg-muted/40">{children}</dl>
	);
}

export function DetailSheetStat({
	label,
	children,
}: {
	label: ReactNode;
	children: ReactNode;
}) {
	return (
		<div className={cn("flex min-w-0 flex-1 flex-col gap-1 py-2.5", GUTTER)}>
			<dt className="truncate text-muted-foreground text-xs/5">{label}</dt>
			<dd className="min-w-0 truncate font-medium text-foreground text-sm/5">
				{children}
			</dd>
		</div>
	);
}

export type DetailSheetTab = {
	value: string;
	label: string;
	count?: number | null;
	content: ReactNode;
	keepMounted?: boolean;
};

export function DetailSheetTabs({
	tabs,
	value,
	onValueChange,
	scrollControls = false,
}: {
	tabs: DetailSheetTab[];
	value: string;
	onValueChange: (value: string) => void;
	scrollControls?: boolean;
}) {
	const { language } = useLanguage();
	const [opened] = useState(() => new Set<string>());
	opened.add(value);
	const Navigation = scrollControls ? ScrollableTabsList : PlainTabsList;

	return (
		<Tabs
			value={value}
			onValueChange={onValueChange}
			className="flex min-h-0 flex-1 flex-col gap-0"
		>
			<Navigation
				previousLabel={localizeUiText(
					language,
					"向左滚动标签",
					"Scroll tabs left",
				)}
				nextLabel={localizeUiText(
					language,
					"向右滚动标签",
					"Scroll tabs right",
				)}
				variant="line"
				scrollable
				className={cn("w-full shrink-0 justify-start gap-6 border-b", GUTTER)}
			>
				{tabs.map((tab) => (
					<TabsTrigger key={tab.value} value={tab.value}>
						{tab.label}
						{tab.count ? (
							<span className="text-muted-foreground tabular-nums">
								{tab.count}
							</span>
						) : null}
					</TabsTrigger>
				))}
			</Navigation>

			{tabs.map((tab) => (
				<TabsContent
					key={tab.value}
					value={tab.value}
					forceMount={
						tab.keepMounted && opened.has(tab.value) ? true : undefined
					}
					className="flex min-h-0 flex-1 flex-col overflow-hidden outline-none data-[state=inactive]:hidden"
				>
					{tab.content}
				</TabsContent>
			))}
		</Tabs>
	);
}

export function DetailSheetBody({ children }: { children: ReactNode }) {
	return (
		<div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
			{children}
		</div>
	);
}

export function DetailSheetPanel({
	className,
	children,
}: {
	className?: string;
	children: ReactNode;
}) {
	return (
		<div className={cn(GUTTER, "flex flex-col gap-4", className)}>
			{children}
		</div>
	);
}

export function DetailSheetSection({
	title,
	action,
	className,
	children,
	collapsible = false,
	defaultOpen = true,
}: {
	title?: ReactNode;
	action?: ReactNode;
	className?: string;
	children: ReactNode;
	collapsible?: boolean;
	defaultOpen?: boolean;
}) {
	const [open, setOpen] = useState(defaultOpen);
	if (collapsible)
		return (
			<details
				data-slot="record-section"
				open={open}
				onToggle={(event) => setOpen(event.currentTarget.open)}
				className={cn("border-b py-3 last:border-b-0", GUTTER, className)}
			>
				<summary data-slot="record-section-summary">{title}</summary>
				{action}
				{children}
			</details>
		);
	return (
		<section
			data-slot="record-section"
			className={cn(
				"space-y-2 border-b py-3 last:border-b-0",
				GUTTER,
				className,
			)}
		>
			{title || action ? (
				<div className="flex h-5 items-center justify-between gap-3">
					{title ? <h3 className={SECTION_TITLE}>{title}</h3> : <span />}
					{action}
				</div>
			) : null}
			{children}
		</section>
	);
}

export function DetailSheetSplit({ children }: { children: ReactNode }) {
	return (
		<div
			data-slot="record-split"
			className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-8"
		>
			{children}
		</div>
	);
}

export function DetailSheetMain({ children }: { children: ReactNode }) {
	return <div className="flex min-w-0 flex-1 flex-col">{children}</div>;
}

export function DetailSheetRail({ children }: { children: ReactNode }) {
	return (
		<div
			data-slot="record-rail"
			className="flex w-full min-w-0 shrink-0 flex-col lg:w-80"
		>
			{children}
		</div>
	);
}

export function DetailSheetProperties({
	children,
	columns = 2,
}: {
	children: ReactNode;
	columns?: 1 | 2;
}) {
	return (
		<div
			data-slot="record-properties"
			className={cn("grid gap-x-8", columns === 2 && "sm:grid-cols-2")}
		>
			{children}
		</div>
	);
}

export function DetailSheetPending({
	fields,
	running,
}: {
	fields: string[];
	running: boolean;
}) {
	const { t } = useLanguage();
	if (fields.length === 0) return null;

	return (
		<div className="flex flex-col gap-1.5 rounded-md bg-muted/40 p-3">
			<div className="flex items-center gap-2">
				<span
					aria-hidden
					className={cn(
						"size-1.5 shrink-0 rounded-full",
						running ? "bg-primary" : "bg-muted-foreground",
					)}
				/>
				<span className="font-medium text-xs">
					{running ? t("detail.agentResearching") : t("detail.notKnown")}
				</span>
			</div>
			<p className="text-pretty text-muted-foreground text-xs/5">
				{fields.join(", ")}
			</p>
		</div>
	);
}

export function DetailSheetProperty({
	label,
	wide = false,
	children,
}: {
	label: ReactNode;
	wide?: boolean;
	children: ReactNode;
}) {
	return (
		<div className={cn(PROPERTY_ROW, wide && "sm:col-span-2")}>
			<span className={cn(PROPERTY_LABEL, PROPERTY_CELL)}>{label}</span>
			<div className={cn(PROPERTY_CELL, "min-w-0 text-sm/5")}>{children}</div>
		</div>
	);
}

export function DetailSheetProse({ children }: { children: ReactNode }) {
	return (
		<p className="text-pretty text-muted-foreground text-xs/5">{children}</p>
	);
}

export function DetailSheetEmpty({
	icon,
	title,
	description,
	action,
}: {
	icon: CarbonIcon;
	title: string;
	description: string;
	action?: ReactNode;
}) {
	return (
		<Empty className="flex-1">
			<EmptyHeader>
				<EmptyMedia variant="icon">
					<Icon icon={icon} />
				</EmptyMedia>
				<EmptyTitle>{title}</EmptyTitle>
				<EmptyDescription>{description}</EmptyDescription>
			</EmptyHeader>
			{action ? <EmptyContent>{action}</EmptyContent> : null}
		</Empty>
	);
}

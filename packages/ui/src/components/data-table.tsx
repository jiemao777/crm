"use client";

import ArrowDown from "@carbon/icons-react/es/ArrowDown";
import ArrowsVertical from "@carbon/icons-react/es/ArrowsVertical";
import ArrowUp from "@carbon/icons-react/es/ArrowUp";
import ChevronDown from "@carbon/icons-react/es/ChevronDown";
import ChevronRight from "@carbon/icons-react/es/ChevronRight";
import Column from "@carbon/icons-react/es/Column";
import Filter from "@carbon/icons-react/es/Filter";
import {
	ColumnOrderControl,
	type ColumnOrderLabels,
	orderedColumnIds,
} from "@crm/ui/components/column-order-control";
import { CustomerTableToolbar } from "@crm/ui/components/customer-list-toolbar";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	CustomerTableSettings,
	type CustomerTableDisplay,
} from "@crm/ui/components/customer-table-settings";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@crm/ui/components/dropdown-menu";
import { Spinner } from "@crm/ui/components/spinner";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import {
	TablePagination,
	type TablePaginationLabels,
} from "@crm/ui/components/table-pagination";
import { ROW_ACCENT, ROW_ACCENT_EXPANDABLE } from "@crm/ui/lib/row-accent";
import type { TableQueryState } from "@crm/ui/lib/table-query";
import { cn } from "@crm/ui/lib/utils";
import { parseAsArrayOf, parseAsString, useQueryState } from "nuqs";
import {
	Fragment,
	type MouseEvent,
	type ReactNode,
	useDeferredValue,
	useId,
	useMemo,
	useState,
} from "react";

export type DataTableColumn<TRow> = {
	id: string;
	header: ReactNode;
	cell: (row: TRow) => ReactNode;
	label?: string;
	sortable?: boolean;
	width?: string;
	widthPixels?: number;
	align?: "left" | "right" | "center";
	headClassName?: string;
	cellClassName?: string;
	hideable?: boolean;
	emphasis?: boolean;
	defaultHidden?: boolean;
	hideBelow?: "sm" | "md" | "lg";
	pinned?: "left";
};

export type DataTableFacet = {
	id: string;
	label: string;
	options: { value: string; label: string }[];
	control?: "select" | "text";
	placeholder?: string;
};

export type DataTableTabs = {
	id: string;
	allLabel?: string;
	options: { value: string; label: string }[];
};

export type DataTableLabels = {
	close?: string;
	columnSearch?: string;
	selectedColumns?: string;
	all: string;
	filters: string;
	sort: string;
	sortBy: string;
	detail: string;
	ascending: string;
	descending: string;
	columns: string;
	toggleColumns: string;
	settings: string;
	clearFilters: string;
	applyFilters?: string;
	filterTitle?: string;
	fields?: string;
	set?: string;
	rowHeight?: string;
	compact?: string;
	loose?: string;
	columnWidth?: string;
	striped?: string;
	bordered?: string;
	columnTitle?: string;
	columnTitleForView?: (view: string) => string;
	optionalColumns?: string;
	frozenColumns?: string;
	unfrozenColumns?: string;
	cancel?: string;
	confirm?: string;
	applyToOthers?: string;
	noResults: ReactNode;
	totalSummary: (total: string) => ReactNode;
	pagination: Partial<TablePaginationLabels>;
};

export type DataTableExpandable<TRow, TSub> = {
	isExpandable: (row: TRow) => boolean;
	getSubRows: (row: TRow) => TSub[];
	getSubRowId: (sub: TSub, row: TRow) => string;
	renderSubCell: (sub: TSub, columnId: string, row: TRow) => ReactNode;
	onSubRowClick?: (sub: TSub, row: TRow) => void;
};

export type DataTableProps<TRow, TSub> = {
	query: TableQueryState;
	columns: DataTableColumn<TRow>[];
	getRowId: (row: TRow) => string;
	rows: TRow[];
	total: number;
	facetCounts?: Record<string, Record<string, number>>;
	loading?: boolean;
	facets?: DataTableFacet[];
	advancedFilters?: ReactNode;
	advancedFilterTabs?: { simple: string; advanced: string };
	activeFilterExtra?: number;
	tabs?: DataTableTabs;
	onRowClick?: (row: TRow) => void;
	onRowHover?: (row: TRow) => void;
	expandable?: DataTableExpandable<TRow, TSub>;
	actions?: ReactNode;
	leadingActions?: ReactNode;
	search?: ReactNode;
	meta?: ReactNode;
	footer?: ReactNode;
	empty?: ReactNode;
	labels?: Partial<DataTableLabels>;
	className?: string;
	tableClassName?: string;
	density?: "default" | "compact" | "customer" | "settings";
	rowActions?: { label: string; render: (row: TRow) => ReactNode };
	pagination?: "default" | "pages";
	layout?: "fixed" | "content";
	toolbar?: "default" | "compact";
	surface?: "card" | "plain";
	viewLabel?: ReactNode;
	selection?: {
		ids: string[];
		onChange: (ids: string[]) => void;
		disabled?: boolean;
		label: string;
		allLabel: string;
	};
	columnOrder?: {
		labels?: ColumnOrderLabels;
		ids: string[];
		onChange: (order: string[]) => void;
		onMove?: (id: string, offset: number) => void;
	};
	columnVisibility?: {
		hidden: string[];
		onHiddenChange: (hidden: string[]) => void;
		onHiddenChangeToOthers?: (hidden: string[]) => void;
		onToggle?: (id: string, visible: boolean) => void;
	};
	customerDisplay?: CustomerTableDisplay;
	settingsLinks?: { label: string; href: string }[];
	settings?: ReactNode;
	pageSizes?: readonly number[];
};

const HIDE_BELOW_CLASS = {
	sm: "hidden sm:table-cell",
	md: "hidden md:table-cell",
	lg: "hidden lg:table-cell",
} as const;

const ALIGN_CLASS = {
	left: "",
	right: "text-right",
	center: "text-center",
} as const;

function columnLabel<TRow>(column: DataTableColumn<TRow>): string {
	if (column.label) return column.label;
	return typeof column.header === "string" ? column.header : column.id;
}

function SortIndicator({
	active,
	dir,
}: {
	active: boolean;
	dir: "asc" | "desc";
}) {
	return (
		<span className="text-muted-foreground">
			{active ? (
				dir === "asc" ? (
					<ArrowUp size={12} />
				) : (
					<ArrowDown size={12} />
				)
			) : (
				<ArrowsVertical size={12} className="opacity-40" />
			)}
		</span>
	);
}

function CustomerSortCaret({
	active,
	dir,
}: {
	active: boolean;
	dir: "asc" | "desc";
}) {
	return (
		<span aria-hidden className="flex shrink-0 flex-col items-center gap-0.5">
			<svg
				viewBox="0 0 8 5"
				className={cn(
					"h-[5px] w-2 fill-current",
					active && dir === "asc" ? "text-primary" : "text-muted-foreground/45",
				)}
			>
				<path d="M4 0 8 5H0z" />
			</svg>
			<svg
				viewBox="0 0 8 5"
				className={cn(
					"h-[5px] w-2 fill-current",
					active && dir === "desc" ? "text-primary" : "text-muted-foreground/45",
				)}
			>
				<path d="M0 0h8L4 5z" />
			</svg>
		</span>
	);
}

export function DataTable<TRow, TSub = unknown>({
	query,
	columns,
	getRowId,
	rows,
	total,
	facetCounts,
	loading,
	facets,
	advancedFilters,
	advancedFilterTabs,
	activeFilterExtra = 0,
	tabs,
	onRowClick,
	onRowHover,
	expandable,
	actions,
	leadingActions,
	search,
	meta,
	footer,
	empty,
	labels,
	className,
	tableClassName,
	density = "default",
	rowActions,
	pagination = "default",
	layout = "fixed",
	toolbar = "default",
	surface = "card",
	viewLabel,
	selection,
	columnVisibility,
	columnOrder,
	customerDisplay,
	settingsLinks,
	settings,
	pageSizes,
}: DataTableProps<TRow, TSub>) {
	const [expandedIds, setExpandedIds] = useQueryState(
		"expand",
		parseAsArrayOf(parseAsString).withDefault([]),
	);
	const expanded = useMemo(() => new Set(expandedIds), [expandedIds]);
	const defaultHiddenIds = useMemo(
		() => columns.filter((column) => column.defaultHidden).map((c) => c.id),
		[columns],
	);
	const [urlHidden, setUrlHidden] = useQueryState(
		"hide",
		parseAsArrayOf(parseAsString).withDefault(defaultHiddenIds),
	);
	const hidden = columnVisibility?.hidden ?? urlHidden;
	const [filtersOpen, setFiltersOpen] = useState(false);
	const filtersId = useId();
	const display = customerDisplay ?? {
		rowHeight: "compact" as const,
		columnWidth: "loose" as const,
		striped: false,
		bordered: false,
	};
	const columnWidth = (column: DataTableColumn<TRow>) =>
		density === "customer" && display.columnWidth === "compact"
			? Math.round((column.widthPixels ?? 160) * 0.8)
			: (column.widthPixels ?? 160);

	const hideable = columns.filter((column) => column.hideable !== false);
	const orderedColumns = orderedColumnIds(
		columns.map((column) => column.id),
		columnOrder?.ids ?? [],
	).flatMap((id) => columns.filter((column) => column.id === id));
	const visibleColumns = orderedColumns.filter(
		(column) => !hidden.includes(column.id),
	);
	const sortableColumns = columns.filter((column) => column.sortable);

	const tabCounts = tabs ? facetCounts?.[tabs.id] : undefined;
	const activeTabOption =
		query.tab === "all"
			? undefined
			: tabs?.options.find((option) => option.value === query.tab);
	const activeTabLabel = activeTabOption
		? activeTabOption.label
		: (tabs?.allLabel ?? labels?.all ?? "All");

	const deferredRows = useDeferredValue(rows);
	const anyExpandable =
		expandable != null &&
		deferredRows.some((row) => expandable.isExpandable(row));
	const colCount =
		visibleColumns.length +
		(anyExpandable ? 1 : 0) +
		(selection ? 1 : 0) +
		(rowActions ? 1 : 0);
	const selected = new Set(selection?.ids ?? []);
	const pageIds = rows.map(getRowId);
	const selectedOnPage = pageIds.filter((id) => selected.has(id)).length;

	const pinnedLeft = visibleColumns.some((column) => column.pinned === "left");
	const selectionWidth = layout === "content" ? 48 : 40;
	const expandWidth = 40;
	const leadingWidth =
		(selection ? selectionWidth : 0) + (anyExpandable ? expandWidth : 0);
	const pinnedLeftOffsets = new Map<string, number>();
	if (pinnedLeft) {
		let offset = leadingWidth;
		for (const column of visibleColumns) {
			if (column.pinned !== "left") continue;
			pinnedLeftOffsets.set(column.id, offset);
			offset += columnWidth(column);
		}
	}

	const pageSize = query.pageSize;
	const totalPages = Math.max(1, Math.ceil(total / pageSize));

	const hasFilterControls =
		tabs != null ||
		(facets?.length ?? 0) > 0 ||
		sortableColumns.length > 0 ||
		anyExpandable ||
		hideable.length > 0 ||
		actions != null ||
		leadingActions != null;
	const activeFilterCount =
		(tabs && query.tab !== "all" ? 1 : 0) +
		activeFilterExtra +
		(facets?.filter((facet) => (query.filters[facet.id] ?? "all") !== "all")
			.length ?? 0);
	const clearAllFilters = () => {
		for (const facet of facets ?? [])
			if ((query.filters[facet.id] ?? "all") !== "all")
				query.setFilter(facet.id, "all");
		if (tabs && query.tab !== "all") query.setTab("all");
	};
	const applyHiddenToOthers = columnVisibility?.onHiddenChangeToOthers
		? (next: string[]) => columnVisibility.onHiddenChangeToOthers?.(next)
		: undefined;
	const applyHidden = (next: string[]) => {
		if (columnVisibility?.onHiddenChange) {
			columnVisibility.onHiddenChange(next);
			return;
		}
		void setUrlHidden(next);
	};

	const facetControls = (
		<>
			{facets?.map((facet) => {
				const selected = query.filters[facet.id] ?? "all";
				if (facet.control === "text") {
					const control = (
						<Input
							key={facet.id}
							id={`${filtersId}-${facet.id}`}
							value={selected === "all" ? "" : selected}
							placeholder={facet.placeholder ?? facet.label}
							aria-label={facet.label}
							className="w-full sm:w-56"
							onChange={(event) =>
								query.setFilter(facet.id, event.target.value || "all")
							}
						/>
					);
					return toolbar === "compact" ? (
						<Field key={facet.id}>
							<FieldLabel htmlFor={`${filtersId}-${facet.id}`}>
								{facet.label}
							</FieldLabel>
							{control}
						</Field>
					) : (
						control
					);
				}
				const active = facet.options.find((o) => o.value === selected);
				const control = (
					<DropdownMenu key={facet.id}>
						<DropdownMenuTrigger asChild>
							<Button id={`${filtersId}-${facet.id}`} variant="outline" size="sm" className="w-full justify-between sm:w-fit">
								<span className="truncate">
									{active ? active.label : toolbar === "compact" ? labels?.all ?? "All" : facet.label}
								</span>
								<ChevronDown data-icon="inline-end" className="opacity-60" />
							</Button>
						</DropdownMenuTrigger>
						<DropdownMenuContent align="start" className="min-w-44">
							<DropdownMenuRadioGroup
								value={selected}
								onValueChange={(value) => query.setFilter(facet.id, value)}
							>
								<DropdownMenuRadioItem value="all">
									{facet.label}
								</DropdownMenuRadioItem>
								{facet.options.map((option) => (
									<DropdownMenuRadioItem
										key={option.value}
										value={option.value}
									>
										{option.label}
									</DropdownMenuRadioItem>
								))}
							</DropdownMenuRadioGroup>
						</DropdownMenuContent>
					</DropdownMenu>
				);
				return toolbar === "compact" ? <Field key={facet.id}><FieldLabel htmlFor={`${filtersId}-${facet.id}`}>{facet.label}</FieldLabel>{control}</Field> : control;
			})}
		</>
	);
	const sortMenu =
		sortableColumns.length > 0 || anyExpandable ? (
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="outline"
						size="sm"
						className="w-full justify-start sm:w-fit sm:justify-center"
					>
						<ArrowsVertical data-icon="inline-start" />
						{labels?.sort ?? "Sort"}
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end" className="min-w-48">
					<DropdownMenuLabel>{labels?.sortBy ?? "Sort by"}</DropdownMenuLabel>
					<DropdownMenuRadioGroup
						value={query.sort}
						onValueChange={query.setSort}
					>
						{anyExpandable && (
							<DropdownMenuRadioItem value="detail">
								{labels?.detail ?? "Detail"}
							</DropdownMenuRadioItem>
						)}
						{sortableColumns.map((column) => (
							<DropdownMenuRadioItem key={column.id} value={column.id}>
								{columnLabel(column)}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
					<DropdownMenuSeparator />
					<DropdownMenuRadioGroup
						value={query.dir}
						onValueChange={(value) =>
							query.setDir(value === "desc" ? "desc" : "asc")
						}
					>
						<DropdownMenuRadioItem value="asc">
							{labels?.ascending ?? "Ascending"}
						</DropdownMenuRadioItem>
						<DropdownMenuRadioItem value="desc">
							{labels?.descending ?? "Descending"}
						</DropdownMenuRadioItem>
					</DropdownMenuRadioGroup>
				</DropdownMenuContent>
			</DropdownMenu>
		) : null;
	const columnMenu =
		hideable.length > 0 && density !== "customer" ? (
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="outline"
						size="sm"
						className="w-full justify-start sm:w-fit sm:justify-center"
					>
						<Column data-icon="inline-start" />
						{labels?.columns ?? "Columns"}
						<span className="tabular-nums opacity-60">
							({visibleColumns.length})
						</span>
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end" className="min-w-48">
					<DropdownMenuLabel>
						{labels?.toggleColumns ?? "Toggle columns"}
					</DropdownMenuLabel>
					{hideable.map((column) => (
						<DropdownMenuCheckboxItem
							key={column.id}
							checked={!hidden.includes(column.id)}
							onCheckedChange={(checked) => {
								if (columnVisibility?.onToggle) {
									columnVisibility.onToggle(column.id, checked === true);
									return;
								}
								const set = new Set(hidden);
								if (checked) set.delete(column.id);
								else set.add(column.id);
								applyHidden([...set]);
							}}
						>
							{columnLabel(column)}
						</DropdownMenuCheckboxItem>
					))}
				</DropdownMenuContent>
			</DropdownMenu>
		) : null;
	const columnOrderControl = columnOrder ? (
		<ColumnOrderControl
			surface={density === "customer" ? "customer" : undefined}
			columns={columns.map((column) => ({
				id: column.id,
				label: columnLabel(column),
			}))}
			order={columnOrder.ids}
			onChange={columnOrder.onChange}
			onMove={columnOrder.onMove}
			labels={columnOrder.labels}
		/>
	) : null;
	const settingsControls =
		settings ? (
			settings
		) : density === "customer" && customerDisplay ? (
			<CustomerTableSettings
				columns={orderedColumns.map((column) => ({
					id: column.id,
					label: columnLabel(column),
					hideable: column.hideable,
					pinned: column.pinned === "left",
				}))}
				hidden={hidden}
				links={settingsLinks}
				labels={{
					fields: labels?.fields ?? "Fields",
					set: labels?.set ?? "Set",
					rowHeight: labels?.rowHeight ?? "Row height",
					compact: labels?.compact ?? "Compact",
					loose: labels?.loose ?? "Loose",
					columnWidth: labels?.columnWidth ?? "Column width",
					striped: labels?.striped ?? "Zebra stripes",
					bordered: labels?.bordered ?? "Vertical dividers",
					columnSearch: labels?.columnSearch ?? "Search fields",
					columnTitle:
						(viewLabel
							? labels?.columnTitleForView?.(String(viewLabel))
							: undefined) ??
						labels?.columnTitle ??
						"Displayed fields",
					optionalColumns: labels?.optionalColumns ?? "Available fields",
					selectedColumns: labels?.selectedColumns ?? "Selected fields",
					frozenColumns: labels?.frozenColumns ?? "Frozen columns",
					unfrozenColumns: labels?.unfrozenColumns ?? "Other columns",
					cancel: labels?.cancel ?? "Cancel",
					confirm: labels?.confirm ?? "OK",
					applyToOthers: labels?.applyToOthers,
					close: labels?.close ?? "Close",
				}}
				display={display}
				onDisplayChange={customerDisplay.onChange}
				onApplyHidden={applyHidden}
				onApplyHiddenToOthers={applyHiddenToOthers}
			>
				{sortMenu}
				{columnOrderControl}
				{actions}
			</CustomerTableSettings>
		) : (
			<>
				{sortMenu}
				{columnMenu}
				{columnOrderControl}
				{actions}
			</>
		);

	return (
		<div
			data-slot="data-table"
			data-surface={surface}
			data-density={density}
			data-customer-row-height={density === "customer" ? display.rowHeight : undefined}
			data-customer-column-width={density === "customer" ? display.columnWidth : undefined}
			data-customer-striped={density === "customer" ? display.striped : undefined}
			data-customer-bordered={density === "customer" ? display.bordered : undefined}
			className={cn("flex min-h-0 min-w-0 flex-1 flex-col gap-3", className)}
		>
			{toolbar === "compact" ? (
				<CustomerTableToolbar
					closeLabel={labels?.close ?? "Close"}
					summary={
						<>
							<span className="font-bold">{viewLabel}</span>
							<span data-slot="customer-total-count">
								{labels?.totalSummary?.(total.toLocaleString()) ??
									total.toLocaleString()}
							</span>
						</>
					}
					search={search}
					filters={facetControls}
					advanced={advancedFilters}
					advancedTabs={advancedFilterTabs}
					settings={settingsControls}
					filterLabel={labels?.filters ?? "Filters"}
					filterTitle={labels?.filterTitle}
					settingsLabel={labels?.settings ?? "Table settings"}
					clearLabel={labels?.clearFilters ?? "Clear filters"}
					applyLabel={labels?.applyFilters ?? "Apply"}
					activeCount={activeFilterCount}
					onClear={clearAllFilters}
				/>
			) : (
				<div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
					{search}
					{hasFilterControls && (
						<Button
							type="button"
							variant="outline"
							size="sm"
							className="w-full justify-between sm:hidden"
							aria-expanded={filtersOpen}
							aria-controls={filtersId}
							onClick={() => setFiltersOpen((open) => !open)}
						>
							<span className="flex items-center gap-2">
								<Filter />
								{labels?.filters ?? "Filters"}
								{activeFilterCount > 0 && (
									<span className="tabular-nums opacity-60">
										({activeFilterCount})
									</span>
								)}
							</span>
							<ChevronDown
								className={cn(
									"shrink-0 opacity-60 transition-transform",
									filtersOpen && "rotate-180",
								)}
							/>
						</Button>
					)}
					{/* `lg:contents` so the controls join the search on one row on desktop
				    while staying a group the Filters button can collapse on mobile —
				    search itself must never be inside that collapse. */}
					<div
						id={filtersId}
						className={cn(
							"flex-col gap-2 lg:contents",
							filtersOpen ? "flex" : "hidden sm:flex",
						)}
					>
						{tabs && (
							<DropdownMenu>
								<DropdownMenuTrigger asChild>
									<Button
										type="button"
										variant="outline"
										size="sm"
										className="w-full justify-between sm:w-auto sm:min-w-44"
									>
										<span className="truncate">{activeTabLabel}</span>
										<ChevronDown className="shrink-0 opacity-60" />
									</Button>
								</DropdownMenuTrigger>
								<DropdownMenuContent align="start" className="min-w-52">
									<DropdownMenuRadioGroup
										value={query.tab}
										onValueChange={(value) => query.setTab(value)}
									>
										<DropdownMenuRadioItem value="all">
											<span className="flex-1">
												{tabs.allLabel ?? labels?.all ?? "All"}
											</span>
										</DropdownMenuRadioItem>
										{tabs.options.map((option) => {
											if (tabCounts?.[option.value] === 0) return null;
											return (
												<DropdownMenuRadioItem
													key={option.value}
													value={option.value}
												>
													<span className="flex-1">{option.label}</span>
												</DropdownMenuRadioItem>
											);
										})}
									</DropdownMenuRadioGroup>
								</DropdownMenuContent>
							</DropdownMenu>
						)}

						{leadingActions}

						<div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center lg:ml-auto">
							{facetControls}
							{activeFilterCount > 0 && (
								<Button
									type="button"
									variant="ghost"
									size="sm"
									onClick={clearAllFilters}
								>
									{labels?.clearFilters ?? "Clear filters"}
									<span className="tabular-nums opacity-60">
										({activeFilterCount})
									</span>
								</Button>
							)}
							{settingsControls}
						</div>
					</div>
				</div>
			)}
			<Table
				density={density === "settings" ? density : undefined}
				style={density === "customer" ? { width: visibleColumns.reduce((total, column) => total + columnWidth(column), 0) + (selection ? 48 : 0) + (rowActions ? 48 : 0) + (anyExpandable ? 40 : 0) } : undefined}
				className={cn(
					"[&_td:first-child]:pl-4 [&_th:first-child]:pl-4 [&_td:last-child]:pr-4 [&_th:last-child]:pr-4",
					layout === "content" && density !== "customer"
						? "w-max min-w-full table-auto [&_td]:max-w-72 [&_td]:text-ellipsis"
						: "min-w-full table-fixed",
					density === "customer" &&
						"text-sm [&_thead_th]:h-12.5 [&_thead_th]:bg-customer-table-header [&_thead_th]:font-bold [&_thead_th]:text-foreground [&_thead_th]:shadow-[inset_0_-1px_0_var(--table-divider)] [&_thead_button]:font-bold [&_thead_button]:text-sm [&_thead_button]:text-inherit [&_tbody_td]:h-10 [&_tbody_td]:py-1 [&_tbody_td]:text-customer-table-foreground [&_tbody_td]:leading-5 [&_tbody_td]:whitespace-nowrap [&_tbody_td]:max-w-72 [&_tbody_td]:truncate",
					tableClassName,
				)}
				containerClassName={cn(
					"min-h-0 flex-1 overflow-auto",
					surface === "card" && "rounded-lg border bg-card",
				)}
			>
				<TableHeader className="sticky top-0 z-10 bg-muted [&_th]:bg-muted [&_tr]:border-0 [&_tr]:shadow-[inset_0_-1px_0_var(--table-divider)]">
					<TableRow>
						{selection && (
							<TableHead
								style={pinnedLeft ? { left: 0 } : undefined}
								className={cn(
									"h-11 px-3",
									layout === "content" ? "w-12" : "w-10",
									pinnedLeft &&
										"sticky z-[3] bg-customer-table-header",
								)}
							>
								<Checkbox
									aria-label={selection.allLabel}
									disabled={selection.disabled || loading || !pageIds.length}
									checked={
										selectedOnPage === pageIds.length && pageIds.length > 0
											? true
											: selectedOnPage > 0
												? "indeterminate"
												: false
									}
									onCheckedChange={(checked) =>
										selection.onChange(
											checked === true
												? [...new Set([...selection.ids, ...pageIds])]
												: selection.ids.filter((id) => !pageIds.includes(id)),
										)
									}
								/>
							</TableHead>
						)}
						{anyExpandable && (
							<TableHead
								style={pinnedLeft ? { left: selection ? selectionWidth : 0 } : undefined}
								className={cn(
									"h-11 w-10 px-3",
									pinnedLeft && "sticky z-[3] bg-customer-table-header",
								)}
							>
								<span className="sr-only">{labels?.detail ?? "Detail"}</span>
							</TableHead>
						)}
						{visibleColumns.map((column) => {
							const isActive = query.sort === column.id;
							return (
								<TableHead
									key={column.id}
									style={{
										...(density === "customer"
											? { width: columnWidth(column) }
											: {}),
										...(column.pinned === "left"
											? { left: pinnedLeftOffsets.get(column.id) ?? 0 }
											: {}),
									}}
									className={cn(
										"h-11 overflow-hidden px-3 font-normal text-muted-foreground",
										density === "customer" &&
											"px-2.5 after:pointer-events-none after:absolute after:top-1/2 after:right-0 after:h-[1.6em] after:w-px after:-translate-y-1/2 after:bg-table-divider after:content-['']",
										density === "customer" && column.pinned !== "left" && "relative",
										density === "customer" && isActive && "bg-customer-table-header-sorted!",
										column.width,
										ALIGN_CLASS[column.align ?? "left"],
										density !== "customer" && column.hideBelow && HIDE_BELOW_CLASS[column.hideBelow],
										column.pinned === "left" &&
											"sticky z-[2] bg-customer-table-header",
										column.headClassName,
									)}
									aria-sort={
										isActive
											? query.dir === "asc"
												? "ascending"
												: "descending"
											: undefined
									}
								>
									{column.sortable ? (
										density === "customer" ? (
											<button
												type="button"
												onClick={() => query.toggleSort(column.id)}
												className="flex h-full w-full cursor-pointer items-center justify-between gap-2 rounded-xs text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
											>
												<span className="truncate">{column.header}</span>
												<CustomerSortCaret active={isActive} dir={query.dir} />
											</button>
										) : (
											<Button
												variant="ghost"
												size="xs"
												onClick={() => query.toggleSort(column.id)}
												className={cn(
													"-ml-2 font-normal text-muted-foreground hover:text-foreground",
													column.align === "right" &&
														"-mr-2 ml-0 flex-row-reverse",
													column.align === "center" && "mx-auto",
												)}
											>
												{column.header}
												<SortIndicator active={isActive} dir={query.dir} />
											</Button>
										)
									) : (
										column.header
									)}
								</TableHead>
							);
						})}
						{rowActions && (
							<TableHead
								className={cn(
									"sticky right-0 z-10 w-12 bg-customer-table-header px-2",
									density === "customer" &&
										"px-2.5 shadow-[inset_0_-1px_0_var(--table-divider),-6px_0_6px_-6px_rgb(0_0_0/0.12)]!",
								)}
							>
								{rowActions.label}
							</TableHead>
						)}
					</TableRow>
				</TableHeader>
				<TableBody>
					{deferredRows.length === 0 ? (
						<TableRow className="hover:bg-transparent">
							<TableCell
								colSpan={colCount}
								className="h-32 whitespace-normal py-8 text-center align-middle text-muted-foreground"
							>
								{loading ? (
									<Spinner />
								) : (
									(empty ?? labels?.noResults ?? "No results found.")
								)}
							</TableCell>
						</TableRow>
					) : (
						deferredRows.map((row) => {
							const id = getRowId(row);
							const canExpand = expandable?.isExpandable(row) ?? false;
							const isOpen = canExpand && expanded.has(id);
							const clickable = canExpand || !!onRowClick;
							const handleClick = (event: MouseEvent<HTMLTableRowElement>) => {
								if (event.currentTarget.tabIndex >= 0)
									event.currentTarget.focus({ preventScroll: true });
								if (canExpand) {
									setExpandedIds((prev) => {
										const set = new Set(prev ?? []);
										if (set.has(id)) set.delete(id);
										else set.add(id);
										const next = [...set];
										return next.length > 0 ? next : null;
									});
								} else {
									onRowClick?.(row);
								}
							};
							return (
								<Fragment key={id}>
									<TableRow
										onClick={clickable ? handleClick : undefined}
										tabIndex={clickable ? 0 : undefined}
										onKeyDown={(event) => {
											if (
												clickable &&
												event.target === event.currentTarget &&
												(event.key === "Enter" || event.key === " ")
											) {
												event.preventDefault();
												event.currentTarget.click();
											}
										}}
										onMouseEnter={
											onRowHover ? () => onRowHover(row) : undefined
										}
										onFocus={onRowHover ? () => onRowHover(row) : undefined}
										className={cn(
											"group/customer-row",
											clickable
												? anyExpandable
													? ROW_ACCENT_EXPANDABLE
													: ROW_ACCENT
												: undefined,
										)}
									>
										{selection && (
											<TableCell
												style={pinnedLeft ? { position: "sticky", left: 0 } : undefined}
												className={cn(
													"w-10 px-3",
													pinnedLeft &&
														"sticky z-[2] bg-card group-hover/customer-row:bg-muted",
												)}
												onClick={(event) => event.stopPropagation()}
											>
												<Checkbox
													aria-label={`${selection.label} ${id}`}
													disabled={selection.disabled || loading}
													checked={selected.has(id)}
													onCheckedChange={(checked) =>
														selection.onChange(
															checked === true
																? [...new Set([...selection.ids, id])]
																: selection.ids.filter((entry) => entry !== id),
														)
													}
												/>
											</TableCell>
										)}
										{anyExpandable && (
											<TableCell
												style={
													pinnedLeft
														? { left: selection ? selectionWidth : 0 }
														: undefined
												}
												className={cn(
													"w-10 px-3 py-3 text-center text-muted-foreground",
													pinnedLeft &&
														"sticky z-[2] bg-card group-hover/customer-row:bg-muted",
												)}
											>
												{canExpand && (
													<ChevronRight
														size={12}
														className={cn(
															"inline-block transition-transform",
															isOpen && "rotate-90",
														)}
													/>
												)}
											</TableCell>
										)}
										{visibleColumns.map((column) => (
											<TableCell
												key={column.id}
												style={
													column.pinned === "left"
														? {
																position: "sticky",
																left: pinnedLeftOffsets.get(column.id) ?? 0,
															}
														: undefined
												}
												className={cn(
													"overflow-hidden px-3",
													density === "customer" && "px-2.5",
													density === "compact" ? "py-2" : "py-3",
													column.width,
													ALIGN_CLASS[column.align ?? "left"],
													density !== "customer" && column.hideBelow &&
														HIDE_BELOW_CLASS[column.hideBelow],
													column.emphasis && "font-bold",
													column.pinned === "left" &&
														"sticky z-[2] bg-card group-hover/customer-row:bg-muted",
													column.cellClassName,
												)}
											>
												{column.cell(row)}
											</TableCell>
										))}
										{rowActions && (
											<TableCell
												className={cn(
													"sticky right-0 z-1 w-12 bg-card px-2 group-hover/customer-row:bg-muted",
													density === "customer" &&
														"px-2.5 shadow-[-6px_0_6px_-6px_rgb(0_0_0/0.12)]",
												)}
											>
												{rowActions.render(row)}
											</TableCell>
										)}
									</TableRow>
									{isOpen &&
										expandable?.getSubRows(row).map((sub) => {
											const subClickable = !!expandable.onSubRowClick;
											return (
												<TableRow
													key={expandable.getSubRowId(sub, row)}
													tabIndex={subClickable ? 0 : undefined}
													onKeyDown={(event) => {
														if (
															subClickable &&
															event.target === event.currentTarget &&
															(event.key === "Enter" || event.key === " ")
														) {
															event.preventDefault();
															expandable.onSubRowClick?.(sub, row);
														}
													}}
													onClick={
														subClickable
															? () => expandable.onSubRowClick?.(sub, row)
															: undefined
													}
													className={cn(
														"bg-muted/30",
														subClickable &&
															(anyExpandable
																? ROW_ACCENT_EXPANDABLE
																: ROW_ACCENT),
													)}
												>
													{selection && <TableCell className="w-10 px-3" />}
													{anyExpandable && (
														<TableCell className="w-10 px-3 py-2.5" />
													)}
													{visibleColumns.map((column) => (
														<TableCell
															key={column.id}
															className={cn(
																"overflow-hidden px-3 py-2.5 align-top",
																column.width,
																ALIGN_CLASS[column.align ?? "left"],
																density !== "customer" && column.hideBelow &&
																	HIDE_BELOW_CLASS[column.hideBelow],
																column.emphasis && "font-bold",
																column.cellClassName,
															)}
														>
															{expandable.renderSubCell(sub, column.id, row)}
														</TableCell>
													))}
												</TableRow>
											);
										})}
								</Fragment>
							);
						})
					)}
				</TableBody>
			</Table>

			{footer}

			<TablePagination
				variant={pagination}
				alignment={density === "settings" ? "end" : undefined}
				onPageSizeChange={query.setPageSize}
				page={query.page}
				totalPages={totalPages}
				pageSize={pageSize}
				total={total}
				onPageChange={(page) => query.setPage(page)}
				loading={loading}
				meta={meta}
				labels={labels?.pagination}
				pageSizes={pageSizes}
			/>
		</div>
	);
}

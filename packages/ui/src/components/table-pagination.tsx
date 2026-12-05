"use client";

import ChevronLeft from "@carbon/icons-react/es/ChevronLeft";
import ChevronRight from "@carbon/icons-react/es/ChevronRight";
import { Button } from "@crm/ui/components/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Spinner } from "@crm/ui/components/spinner";
import { type ReactNode, useState } from "react";
import { cn } from "@crm/ui/lib/utils";

const numberFormat = new Intl.NumberFormat();

export type TablePaginationLabels = {
	noResults: ReactNode;
	showing: (start: string, end: string, total: string) => ReactNode;
	previous: ReactNode;
	next: ReactNode;
	total: (total: string) => ReactNode;
	perPage: (size: number) => string;
	pageSize: string;
	jump: string;
	page: string;
};

export function paginationPages(
	page: number,
	total: number,
): (number | "start" | "end")[] {
	if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
	if (page <= 4) return [1, 2, 3, 4, 5, "end", total];
	if (page >= total - 3)
		return [1, "start", total - 4, total - 3, total - 2, total - 1, total];
	return [1, "start", page - 1, page, page + 1, "end", total];
}

function PageJump({
	page,
	totalPages,
	onPageChange,
	labels,
}: {
	page: number;
	totalPages: number;
	onPageChange: (page: number) => void;
	labels?: Partial<TablePaginationLabels>;
}) {
	const [value, setValue] = useState(String(page));
	return (
		<form
			className="flex items-center gap-2"
			onSubmit={(event) => {
				event.preventDefault();
				const next = Number(value);
				if (Number.isInteger(next) && next >= 1 && next <= totalPages)
					onPageChange(next);
			}}
		>
			<label className="flex items-center gap-2">
				{labels?.jump ?? "Go to"}
				<input
					aria-label={labels?.jump ?? "Go to page"}
					className="h-8 w-12 rounded-control border border-input bg-card px-2 text-center leading-[var(--control-line-height)] outline-none focus-visible:ring-2 focus-visible:ring-ring"
					type="number"
					min={1}
					max={totalPages}
					step={1}
					value={value}
					onChange={(event) => setValue(event.target.value)}
				/>
			</label>
			<span>{labels?.page ?? "Page"}</span>
		</form>
	);
}

export function TablePagination({
	page,
	totalPages,
	pageSize,
	total,
	onPageChange,
	loading = false,
	meta,
	labels,
	variant = "default",
	alignment = "between",
	onPageSizeChange,
	pageSizes = [20, 50, 100],
}: {
	page: number;
	totalPages: number;
	pageSize: number;
	total: number;
	onPageChange: (page: number) => void;
	loading?: boolean;
	meta?: ReactNode;
	labels?: Partial<TablePaginationLabels>;
	variant?: "default" | "pages";
	alignment?: "between" | "end";
	onPageSizeChange?: (size: number) => void;
	pageSizes?: readonly number[];
}) {
	const rangeStart = total === 0 ? 0 : (page - 1) * pageSize + 1;
	const rangeEnd = Math.min(page * pageSize, total);
	if (variant === "pages")
		return (
			<nav
				aria-label={labels?.page ?? "Pagination"}
				data-slot="table-pagination"
				className={cn("flex shrink-0 flex-wrap items-center justify-end gap-2 text-foreground text-sm tabular-nums", alignment === "between" && "pr-12")}
			>
				{loading && <Spinner />}
				<span className="h-8 text-muted-foreground leading-8">
					{labels?.total?.(numberFormat.format(total)) ??
						`${numberFormat.format(total)} total`}
				</span>
				<button
					type="button"
					className="flex h-8 w-7 items-center justify-center rounded-xs outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
					aria-label={
						typeof labels?.previous === "string" ? labels.previous : "Previous"
					}
					disabled={page <= 1}
					onClick={() => onPageChange(page - 1)}
				>
					<ChevronLeft />
				</button>
				{paginationPages(page, totalPages).map((item) =>
					typeof item === "number" ? (
						<button
							key={item}
							type="button"
							aria-label={`${labels?.page ?? "Page"} ${item}`}
							aria-current={page === item ? "page" : undefined}
							className={cn(
								"h-8 min-w-7 rounded-xs bg-card px-1 outline-none focus-visible:ring-2 focus-visible:ring-ring",
								item === page && "bg-customer-selection",
							)}
							onClick={() => onPageChange(item)}
						>
							{item}
						</button>
					) : (
						<span key={item}>…</span>
					),
				)}
				<button
					type="button"
					className="flex h-8 w-7 items-center justify-center rounded-xs outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
					aria-label={typeof labels?.next === "string" ? labels.next : "Next"}
					disabled={page >= totalPages}
					onClick={() => onPageChange(page + 1)}
				>
					<ChevronRight />
				</button>
				<Select
					value={String(pageSize)}
					onValueChange={(value) => onPageSizeChange?.(Number(value))}
				>
					<SelectTrigger aria-label={labels?.pageSize ?? "Rows per page"}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent position="popper" align="end" sideOffset={4}>
						{pageSizes.map((size) => (
							<SelectItem key={size} value={String(size)}>
								{labels?.perPage?.(size) ?? `${size} / page`}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<PageJump
					key={page}
					page={page}
					totalPages={totalPages}
					onPageChange={onPageChange}
					labels={labels}
				/>
			</nav>
		);

	return (
		<div className={cn("flex shrink-0 flex-wrap items-center gap-3", alignment === "end" ? "justify-end" : "justify-between")}>
			<span className="flex items-center gap-2 text-muted-foreground text-xs tabular-nums">
				{loading && <Spinner />}
				{meta ??
					(total === 0
						? (labels?.noResults ?? "No results")
						: (labels?.showing?.(
								numberFormat.format(rangeStart),
								numberFormat.format(rangeEnd),
								numberFormat.format(total),
							) ??
							`Showing ${numberFormat.format(rangeStart)}–${numberFormat.format(
								rangeEnd,
							)} of ${numberFormat.format(total)}`))}
			</span>
			{totalPages > 1 && (
				<div className="flex items-center gap-2">
					<Button
						variant="ghost"
						size="sm"
						aria-label={
							typeof labels?.previous === "string" ? labels.previous : undefined
						}
						disabled={page <= 1}
						onClick={() => onPageChange(Math.max(1, page - 1))}
					>
						<ChevronLeft data-icon="inline-start" />
						{labels?.previous ?? "Previous"}
					</Button>
					<span className="text-muted-foreground text-xs tabular-nums">
						{page} / {totalPages}
					</span>
					<Button
						variant="contrast"
						size="sm"
						aria-label={
							typeof labels?.next === "string" ? labels.next : undefined
						}
						disabled={page >= totalPages}
						onClick={() => onPageChange(page + 1)}
					>
						{labels?.next ?? "Next"}
						<ChevronRight data-icon="inline-end" />
					</Button>
				</div>
			)}
		</div>
	);
}

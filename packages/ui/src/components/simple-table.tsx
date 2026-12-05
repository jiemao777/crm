"use client";

import {
	Table,
	TableBody,
	type TableDensity,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { ROW_ACCENT, ROW_ACCENT_EXPANDABLE } from "@crm/ui/lib/row-accent";
import { cn } from "@crm/ui/lib/utils";
import type { ComponentProps, ReactNode } from "react";

export type SimpleTableColumn = {
	header?: ReactNode;
	srLabel?: string;
	width?: string;
	align?: "left" | "right" | "center";
	className?: string;
};

const ALIGN_CLASS = {
	left: "",
	right: "text-right",
	center: "text-center",
} as const;

const PANEL_SURFACE = {
	popover: "bg-popover [&_th]:bg-popover",
	page: "bg-background [&_th]:bg-background",
} as const;

export function SimpleTable({
	columns,
	children,
	variant = "default",
	density,
	surface = "popover",
	className,
	containerClassName,
	headerClassName,
	headerRowClassName,
	headerHeight,
}: {
	columns: SimpleTableColumn[];
	children: ReactNode;
	variant?: "default" | "panel" | "list";
	density?: TableDensity;
	surface?: keyof typeof PANEL_SURFACE;
	className?: string;
	containerClassName?: string;
	headerClassName?: string;
	headerRowClassName?: string;
	headerHeight?: string;
}) {
	const panel = variant === "panel";

	return (
		<Table
			density={density}
			className={cn("w-full", panel && "table-fixed", variant === "list" && "text-sm", className)}
			containerClassName={cn(
				panel && "min-h-0 flex-1 overflow-x-hidden overflow-y-auto",
				!panel && "rounded-lg border bg-card",
				variant === "list" && "border-0",
				containerClassName,
			)}
		>
			<TableHeader
				className={cn(
					panel && ["sticky top-0 z-10", PANEL_SURFACE[surface]],
					!panel &&
						"bg-muted [&_tr]:border-0 [&_tr]:shadow-[inset_0_-1px_0_var(--table-divider)]",
					headerClassName,
				)}
			>
				<TableRow className={cn("hover:bg-transparent", headerRowClassName)}>
					{columns.map((column, index) => (
						<TableHead
							key={index}
							aria-label={column.header ? undefined : column.srLabel}
							className={cn(
								headerHeight ?? "h-9",
								"px-3 font-normal text-muted-foreground",
								variant === "list" && "h-10 bg-table-header font-semibold",
								column.width,
								ALIGN_CLASS[column.align ?? "left"],
								column.className,
							)}
						>
							{column.header}
						</TableHead>
					))}
				</TableRow>
			</TableHeader>
			<TableBody>{children}</TableBody>
		</Table>
	);
}

export function SimpleTableRow({
	clickable,
	expandable,
	className,
	tabIndex,
	onKeyDown,
	...props
}: ComponentProps<typeof TableRow> & {
	clickable?: boolean;
	expandable?: boolean;
}) {
	return (
		<TableRow
			tabIndex={tabIndex ?? (clickable ? 0 : undefined)}
			onKeyDown={(event) => {
				onKeyDown?.(event);
				if (
					!event.defaultPrevented &&
					clickable &&
					event.target === event.currentTarget &&
					(event.key === "Enter" || event.key === " ")
				) {
					event.preventDefault();
					event.currentTarget.click();
				}
			}}
			className={cn(
				"hover:bg-transparent",
				clickable && (expandable ? ROW_ACCENT_EXPANDABLE : ROW_ACCENT),
				className,
			)}
			{...props}
		/>
	);
}

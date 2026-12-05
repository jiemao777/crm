"use client";

import { cn } from "@crm/ui/lib/utils";
import type * as React from "react";

type TableDensity = "settings";

function Table({
	className,
	containerClassName,
	layout = "auto",
	surface = false,
	density,
	...props
}: React.ComponentProps<"table"> & { containerClassName?: string; layout?: "auto" | "fixed"; surface?: boolean; density?: TableDensity }) {
	return (
		<div
			data-slot="table-container"
			data-density={density}
			className={cn("relative w-full overflow-x-auto", surface && "rounded-lg border bg-card", containerClassName)}
		>
			<table
				data-slot="table"
				data-density={density}
				className={cn("w-full caption-bottom text-xs", layout === "fixed" && "table-fixed", className)}
				{...props}
			/>
		</div>
	);
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
	return (
		<thead
			data-slot="table-header"
			className={cn("[&_tr]:border-b [&_tr]:border-table-divider", className)}
			{...props}
		/>
	);
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
	return (
		<tbody
			data-slot="table-body"
			className={cn("[&_tr:last-child]:border-0", className)}
			{...props}
		/>
	);
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
	return (
		<tfoot
			data-slot="table-footer"
			className={cn(
				"border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
				className,
			)}
			{...props}
		/>
	);
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
	return (
		<tr
			data-slot="table-row"
			className={cn(
				"border-b border-table-divider transition-colors hover:bg-table-row-hover has-aria-expanded:bg-table-row-hover data-[state=selected]:bg-muted",
				className,
			)}
			{...props}
		/>
	);
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
	return (
		<th
			data-slot="table-head"
			className={cn(
				"h-9 px-2 text-left align-middle font-medium whitespace-nowrap text-table-header-foreground! [&:has([role=checkbox])]:pr-0",
				className,
			)}
			{...props}
		/>
	);
}

function TableCell({ className, truncate = false, ...props }: React.ComponentProps<"td"> & { truncate?: boolean }) {
	return (
		<td
			data-slot="table-cell"
			className={cn(
				"px-2 py-2.5 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0",
				truncate && "overflow-hidden text-ellipsis",
				className,
			)}
			{...props}
		/>
	);
}

function TableCaption({
	className,
	...props
}: React.ComponentProps<"caption">) {
	return (
		<caption
			data-slot="table-caption"
			className={cn("mt-4 text-xs text-muted-foreground", className)}
			{...props}
		/>
	);
}

export {
	Table,
	TableBody,
	TableCaption,
	TableCell,
	type TableDensity,
	TableFooter,
	TableHead,
	TableHeader,
	TableRow,
};

"use client";

import { Button } from "@crm/ui/components/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { cn } from "@crm/ui/lib/utils";
import { Plus, Trash2 } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

export function LineItemsTable({
	columns,
	children,
	addAction,
	total,
}: {
	columns: { key: string; label: ReactNode; numeric?: boolean }[];
	children: ReactNode;
	addAction?: ReactNode;
	total?: ReactNode;
}) {
	return (
		<div
			data-slot="line-items-table"
			className="min-w-0 overflow-hidden rounded-lg border bg-card"
		>
			<Table className="min-w-xl text-sm">
				<TableHeader>
					<TableRow>
						{columns.map((column) => (
							<TableHead
								key={column.key}
								className={cn(
									"bg-table-header px-3 font-semibold",
									column.numeric && "text-right",
								)}
							>
								{column.label}
							</TableHead>
						))}
					</TableRow>
				</TableHeader>
				<TableBody>{children}</TableBody>
			</Table>
			{addAction || total ? (
				<div className="flex flex-wrap items-center justify-between gap-3 border-t px-3 py-2">
					{addAction}
					<div className="ml-auto text-sm font-medium tabular-nums">
						{total}
					</div>
				</div>
			) : null}
		</div>
	);
}

export function LineItemCell({
	numeric = false,
	className,
	...props
}: ComponentProps<typeof TableCell> & { numeric?: boolean }) {
	return (
		<TableCell
			className={cn(
				"px-3 py-2 [&_input]:min-w-20",
				numeric && "text-right tabular-nums [&_input]:text-right",
				className,
			)}
			{...props}
		/>
	);
}

export function LineItemRemove({
	label,
	...props
}: Omit<ComponentProps<typeof Button>, "children" | "variant" | "size"> & {
	label: string;
}) {
	return (
		<Button
			type="button"
			variant="ghost"
			size="icon-sm"
			aria-label={label}
			title={label}
			{...props}
		>
			<Trash2 aria-hidden="true" />
		</Button>
	);
}

export function LineItemAdd({
	children = "添加一行",
	...props
}: Omit<ComponentProps<typeof Button>, "variant">) {
	return (
		<Button type="button" variant="ghost" size="sm" {...props}>
			<Plus aria-hidden="true" data-icon="inline-start" />
			{children}
		</Button>
	);
}

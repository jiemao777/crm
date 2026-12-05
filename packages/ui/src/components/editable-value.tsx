"use client";

import { EmptyCellValue } from "@crm/ui/components/empty-cell";
import { Spinner } from "@crm/ui/components/spinner";
import { cn } from "@crm/ui/lib/utils";
import { Pencil } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

export function RecordField({
	label,
	children,
	id,
}: {
	label: string;
	children: ReactNode;
	id?: string;
}) {
	return (
		<div data-slot="record-field" className="flex min-w-0 flex-col gap-1">
			<label htmlFor={id} className="text-sm/5 text-muted-foreground">
				{label}
			</label>
			{children}
		</div>
	);
}

export function ReadOnlyValue({
	children,
	className,
	...props
}: ComponentProps<"div">) {
	return (
		<div
			data-slot="read-only-value"
			className={cn(
				"min-h-8 min-w-0 content-center break-words py-1 text-sm/6",
				className,
			)}
			{...props}
		>
			{children === null || children === undefined || children === "" ? (
				<EmptyCellValue />
			) : (
				children
			)}
		</div>
	);
}

export function EditableValue({
	label,
	value,
	readOnly = false,
	saving = false,
	reason,
	onEdit,
	id,
	ref,
}: {
	label: string;
	value?: ReactNode;
	readOnly?: boolean;
	saving?: boolean;
	reason?: string;
	onEdit: () => void;
	id?: string;
	ref?: ComponentProps<"button">["ref"];
}) {
	if (readOnly)
		return (
			<ReadOnlyValue id={id} title={reason}>
				{value}
			</ReadOnlyValue>
		);
	return (
		<button
			ref={ref}
			id={id}
			type="button"
			data-slot="editable-value"
			aria-label={`编辑${label}`}
			aria-busy={saving}
			disabled={saving}
			onClick={onEdit}
			className="group/editable flex min-h-8 w-full min-w-0 items-center gap-2 rounded-sm py-1 text-left text-sm/6 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-wait"
		>
			<span className="min-w-0 flex-1 break-words">
				{value === null || value === undefined || value === "" ? (
					<EmptyCellValue />
				) : (
					value
				)}
			</span>
			{saving ? (
				<Spinner />
			) : (
				<Pencil
					aria-hidden="true"
					className="size-3.5 shrink-0 text-muted-foreground opacity-0 group-hover/editable:opacity-100 group-focus-visible/editable:opacity-100"
				/>
			)}
		</button>
	);
}

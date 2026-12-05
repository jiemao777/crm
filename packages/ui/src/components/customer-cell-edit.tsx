"use client";

import Edit from "@carbon/icons-react/es/Edit";
import { cn } from "@crm/ui/lib/utils";
import type { ComponentProps, ReactNode } from "react";

export function CustomerCellEditTrigger({
	children,
	label,
	className,
	title,
	disabled,
	onClick,
	onKeyDown,
	...props
}: ComponentProps<"button"> & { children: ReactNode; label: string }) {
	return (
		<span
			data-slot="customer-cell-edit"
			className="group/cell-edit flex w-full min-w-0 items-center gap-1"
		>
			<span
				data-slot="customer-cell-value"
				className="min-w-0 truncate"
				title={title ?? (typeof children === "string" ? children : undefined)}
			>
				{children}
			</span>
			{disabled ? null : (
				<button
					{...props}
					type="button"
					title={title ?? label}
					aria-label={label}
					className={cn(
						"flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-control text-primary opacity-0 outline-none transition-opacity group-hover/customer-row:opacity-100 group-hover/cell-edit:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50",
						className,
					)}
					onClick={(event) => {
						event.stopPropagation();
						onClick?.(event);
					}}
					onKeyDown={(event) => {
						event.stopPropagation();
						onKeyDown?.(event);
					}}
				>
					<Edit size={16} strokeWidth={1.5} aria-hidden />
				</button>
			)}
		</span>
	);
}

export function CustomerCellEditScope({ children }: { children: ReactNode }) {
	return (
		<div
			className="flex min-w-0 items-center"
			onClick={(event) => {
				if (
					event.target instanceof Node &&
					!event.currentTarget.contains(event.target)
				)
					event.stopPropagation();
			}}
			onKeyDown={(event) => {
				if (
					event.target instanceof Node &&
					!event.currentTarget.contains(event.target)
				)
					event.stopPropagation();
			}}
		>
			{children}
		</div>
	);
}

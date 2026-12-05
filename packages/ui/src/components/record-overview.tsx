"use client";

import { cn } from "@crm/ui/lib/utils";
import type { ComponentProps, ReactNode } from "react";

export function RecordOverview({ className, ...props }: ComponentProps<"div">) {
	return (
		<div
			data-slot="record-overview"
			className={cn(
				"@container/form-layout flex w-full min-w-0 max-w-5xl flex-col",
				className,
			)}
			{...props}
		/>
	);
}

export function RecordOverviewSection({
	title,
	children,
	compact = false,
}: {
	title?: string;
	children: ReactNode;
	compact?: boolean;
}) {
	return (
		<section
			data-slot="record-overview-section"
			className={cn(
				"flex min-w-0 flex-col gap-3 border-b px-5 py-4 last:border-b-0",
				compact && "gap-2 py-2",
			)}
		>
			{title ? <h3 className="text-sm/6 font-semibold">{title}</h3> : null}
			{children}
		</section>
	);
}

export function RecordSummaryEditor({
	children,
	label,
}: {
	children: ReactNode;
	label: string;
}) {
	return (
		<details className="group/summary-editor min-w-0">
			<summary className="w-fit cursor-pointer text-sm/6 text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
				{label}
			</summary>
			<div className="mt-3">{children}</div>
		</details>
	);
}

export function RecordSummaryRow({ children }: { children: ReactNode }) {
	return (
		<div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 [&>[data-slot=empty]]:w-auto [&>details[open]]:w-full">
			{children}
		</div>
	);
}

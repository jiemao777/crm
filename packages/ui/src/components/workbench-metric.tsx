import { cn } from "@crm/ui/lib/utils";
import type { ComponentProps, ReactNode } from "react";

type Tone = "default" | "primary" | "warning" | "muted";

const VALUE_TONE: Record<Tone, string> = {
	default: "text-foreground",
	primary: "text-primary",
	warning: "text-warning",
	muted: "text-muted-foreground",
};

export function WorkbenchMetricGrid({
	className,
	columns = 2,
	...props
}: ComponentProps<"div"> & { columns?: 2 | 4 | 5 }) {
	return (
		<div className="@container/metrics">
			<div
				data-slot="workbench-metric-grid"
				className={cn(
					"grid grid-cols-2 gap-px overflow-hidden rounded-lg bg-workbench-card-border",
					columns === 4 && "@2xl/metrics:grid-cols-4",
					columns === 5 && "@2xl/metrics:grid-cols-3 @5xl/metrics:grid-cols-5",
					className,
				)}
				{...props}
			/>
		</div>
	);
}

export function WorkbenchMetric({
	label,
	value,
	hint,
	tone = "default",
	size = "md",
	className,
	children,
}: {
	label: ReactNode;
	value: ReactNode;
	hint?: ReactNode;
	tone?: Tone;
	size?: "md" | "lg";
	className?: string;
	children?: ReactNode;
}) {
	return (
		<div
			data-slot="workbench-metric"
			className={cn("flex min-w-0 flex-col gap-1 bg-card p-3", className)}
		>
			<span className="truncate text-muted-foreground text-xs">{label}</span>
			<span
				className={cn(
					"font-mono font-semibold tabular-nums wrap-anywhere",
					size === "lg" ? "text-2xl" : "text-xl",
					VALUE_TONE[tone],
				)}
			>
				{value}
			</span>
			{children}
			{hint ? (
				<span className="text-muted-foreground text-xs/relaxed">{hint}</span>
			) : null}
		</div>
	);
}

export function WorkbenchMeter({
	value,
	tone = "primary",
	label,
	className,
}: {
	value: number | null;
	tone?: "primary" | "warning";
	label: string;
	className?: string;
}) {
	const percent =
		value === null ? 0 : Math.round(Math.max(Math.min(value, 1), 0) * 100);
	return (
		<span
			role="meter"
			aria-label={label}
			aria-valuemin={0}
			aria-valuemax={100}
			aria-valuenow={percent}
			className={cn(
				"block h-1 w-full overflow-hidden rounded-full bg-muted",
				className,
			)}
		>
			<span
				className={cn(
					"block h-full rounded-full",
					tone === "warning" ? "bg-warning" : "bg-primary",
				)}
				style={{ width: `${percent}%` }}
			/>
		</span>
	);
}

export function WorkbenchStatusBar({
	className,
	...props
}: ComponentProps<"div">) {
	return (
		<div
			data-slot="workbench-status-bar"
			className={cn(
				"flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground text-xs",
				className,
			)}
			{...props}
		/>
	);
}

export function WorkbenchStatusChip({
	className,
	...props
}: ComponentProps<"span">) {
	return (
		<span
			data-slot="workbench-status-chip"
			className={cn(
				"inline-flex items-center gap-1.5 rounded-sm border border-workbench-card-border bg-card/70 px-2 py-0.5",
				className,
			)}
			{...props}
		/>
	);
}

export function workbenchMetricClass(interactive: boolean) {
	return cn("flex min-w-0 flex-col gap-1.5 rounded-xl border border-border bg-card p-4 text-left shadow-2xs",
		interactive && "cursor-pointer hover:border-primary/50 hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary");
}

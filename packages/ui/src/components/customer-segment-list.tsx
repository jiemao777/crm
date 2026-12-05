"use client";

import type { ReactNode } from "react";
import { cn } from "@crm/ui/lib/utils";
import { useUiStyle } from "@crm/ui/hooks/use-ui-style";

export function CustomerSegmentList({
	title,
	sectionLabel,
	management,
	items,
	onSelect,
}: {
	title: string;
	sectionLabel?: string;
	management: ReactNode;
	items: { id: string; label: string; active: boolean; count?: number }[];
	onSelect: (id: string) => void;
}) {
	const { uiStyle } = useUiStyle();
	const lark = uiStyle === "lark";
	return (
		<section
			data-slot="customer-segment-list"
			className="flex flex-col"
		>
			{sectionLabel && <div data-slot="customer-segment-heading"><span>{sectionLabel}</span></div>}
			<div className="flex h-12 shrink-0 items-center justify-between gap-2 px-2">
				<h2 className="text-sm font-semibold">{title}</h2>
				{management}
			</div>
			<nav aria-label={title} className="flex flex-col gap-0.5">
				{items.map((item) => (
					<button
						key={item.id}
						type="button"
						aria-pressed={item.active}
						onClick={() => onSelect(item.id)}
						className={cn(
							"flex shrink-0 items-center justify-between gap-2 pr-3 text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
							lark ? "h-8 rounded-lg pl-3 text-[13px]" : "h-10 rounded-sm pl-7 text-sm",
							item.active &&
								(lark
									? "bg-accent font-medium text-accent-foreground"
									: "bg-customer-selection text-primary"),
						)}
					>
						<span className="truncate" title={item.label}>
							{item.label}
						</span>
						{item.count !== undefined && (
							<span className="text-muted-foreground tabular-nums">
								{item.count.toLocaleString()}
							</span>
						)}
					</button>
				))}
			</nav>
		</section>
	);
}

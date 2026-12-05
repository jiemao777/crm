import { cn } from "@crm/ui/lib/utils";
import type { ComponentProps, ReactNode } from "react";
import { CountryFlag } from "./country-flag";
import type { TableDensity } from "./table";

export function CustomerRecycleWorkspace({ children }: { children: ReactNode }) {
	return <section className="flex flex-col gap-4">{children}</section>;
}

export function CustomerRecycleSearch(props: ComponentProps<"form">) {
	return <form {...props} className="flex max-w-lg items-center gap-2" />;
}

export function CustomerRecycleToolbar({ children }: { children: ReactNode }) {
	return <li data-slot="customer-recycle-toolbar" className="flex flex-wrap items-center gap-3 bg-muted/30 px-4 py-3">{children}</li>;
}

export function CustomerRecyclePagination({ summary, children, alignment = "between" }: {
	summary: ReactNode;
	children: ReactNode;
	alignment?: "between" | "end";
}) {
	return (
		<nav aria-label="客户回收箱分页" className={cn("flex flex-wrap items-center gap-2", alignment === "end" && "justify-end")}>
			<p className={cn("text-sm text-muted-foreground", alignment === "between" && "mr-auto")}>{summary}</p>
			{children}
		</nav>
	);
}

export function CustomerRecycleList({ children, density }: { children: ReactNode; density?: TableDensity }) {
	return <ul data-slot="customer-recycle-list" data-density={density} aria-label="回收客户" className="divide-y overflow-hidden rounded-lg border bg-card">{children}</ul>;
}

export function CustomerRecycleListRow({ index, name, country, source, rating, deletedAt, actions, selection }: {
	index: number;
	name: string;
	country: string | null;
	source?: string | null;
	rating?: number | null;
	deletedAt: string;
	actions: ReactNode;
	selection?: ReactNode;
}) {
	return <li data-slot="customer-recycle-row" className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm hover:bg-muted/40">
		{selection}
		<span className="w-8 shrink-0 text-muted-foreground tabular-nums">{index}</span>
		<div className="min-w-0 flex-1"><span className="block truncate font-medium" title={name}>{name}</span>{source && <span aria-label="客户来源" className="block truncate text-xs text-muted-foreground" title={source}>{source}</span>}</div>
		<span role="img" aria-label={rating == null ? "未设置客户星级" : `客户星级 ${rating} / 5`} className="shrink-0 tracking-wide text-muted-foreground">{Array.from({length: 5}, (_, i) => i < (rating ?? 0) ? "★" : "☆").join("")}</span>
		<span className="w-16 shrink-0 text-muted-foreground"><CountryFlag code={country} /></span>
		<time dateTime={deletedAt} title="回收时间" className="shrink-0 text-muted-foreground tabular-nums">{new Date(deletedAt).toLocaleString("zh-CN")}</time>
		<div className="flex shrink-0 items-center gap-2">{actions}</div>
	</li>;
}

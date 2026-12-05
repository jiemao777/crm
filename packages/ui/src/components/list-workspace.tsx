import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@crm/ui/components/empty";
import type { ComponentProps, ReactNode } from "react";

export function ListWorkspace({ children }: { children: ReactNode }) {
	return <section data-slot="list-workspace" className="flex min-w-0 flex-col gap-4 rounded-lg bg-card p-4">{children}</section>;
}

export function ListToolbar({ children, label }: { children: ReactNode; label?: string }) {
	return <div data-slot="list-toolbar" aria-label={label} className="flex min-w-0 flex-wrap items-center gap-3">{children}</div>;
}

export function ListSearch(props: ComponentProps<"form">) {
	return <form data-slot="list-search" className="flex w-full min-w-0 max-w-full items-center gap-2 sm:w-80 [&>[data-slot=input]]:min-w-0 [&>[data-slot=input]]:flex-1" {...props} />;
}

export function ListFilter({ children }: { children: ReactNode }) {
	return <div data-slot="list-filter" className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-2 sm:w-auto [&>[data-slot=select-trigger]]:w-40 [&>[data-slot=select-trigger]]:max-w-full">{children}</div>;
}

export function ListSummary({ children }: { children: ReactNode }) {
	return <div data-slot="list-summary" className="mr-auto min-w-0 break-words text-sm text-muted-foreground">{children}</div>;
}

export function ListFooter({ children, summary }: { children: ReactNode; summary: ReactNode }) {
	return <footer data-slot="list-footer" className="flex flex-wrap items-center justify-end gap-2 border-t pt-3 text-sm"><span className="mr-auto min-w-0 max-w-full break-words text-muted-foreground">{summary}</span>{children}</footer>;
}

export function ListEmpty({ title, description, children }: { title: ReactNode; description?: ReactNode; children?: ReactNode }) {
	return <Empty><EmptyHeader><EmptyTitle>{title}</EmptyTitle>{description && <EmptyDescription>{description}</EmptyDescription>}</EmptyHeader>{children}</Empty>;
}

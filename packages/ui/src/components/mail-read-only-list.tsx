import type { ComponentProps, ReactNode } from "react";

export function MailReadOnlyFilters({ children }: { children: ReactNode }) {
	return <div data-slot="mail-read-only-filters" className="grid min-w-0 grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-4">{children}</div>;
}

export function MailReadOnlyRow({ owner, correspondent, subject, date, selected, snippet, ...props }: Omit<ComponentProps<"button">, "children"> & { owner: string; correspondent: string; subject: string; date: string; selected: boolean; snippet?: string }) {
	return <button type="button" data-slot="mail-read-only-row" aria-pressed={selected} className="grid w-full min-w-0 grid-cols-1 gap-1 border-b px-3 py-3 text-left text-sm hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-muted sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-center sm:gap-3" {...props}>
		<span className="truncate"><span className="font-medium">{owner}</span><span className="block truncate text-xs text-muted-foreground">{correspondent}</span></span>
		<span className="truncate text-primary" data-slot="mail-read-only-subject">{subject}{snippet ? <span data-slot="mail-read-only-snippet">{snippet}</span> : null}</span>
		<time className="shrink-0 text-xs text-muted-foreground">{date}</time>
	</button>;
}

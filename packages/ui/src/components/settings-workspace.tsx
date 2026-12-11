import { cn } from "@crm/ui/lib/utils";
import type { ReactNode } from "react";

export function SettingsContent({ children, width = "form" }: { children: ReactNode; width?: "form" | "wide" | "full" }) {
	return (
		<div
			data-slot="settings-content"
			className={cn("flex min-w-0 flex-col gap-6", { form: "max-w-3xl", wide: "w-full max-w-5xl", full: "w-full" }[width])}
		>
			{children}
		</div>
	);
}

export function SettingsFormCard({ children }: { children: ReactNode }) {
	return (
		<div
			data-slot="settings-form-card"
			className="mx-auto flex w-full max-w-[984px] flex-col gap-4 rounded-lg bg-card p-5"
		>
			{children}
		</div>
	);
}

export function SettingsTabNavigation({ children }: { children: ReactNode }) {
	return (
		<div className="min-w-0 max-w-full overflow-x-auto border-b pb-2">
			{children}
		</div>
	);
}

export function SettingsSection({
	id,
	children,
}: {
	id: string;
	children: ReactNode;
}) {
	return (
		<section id={id} className="min-w-0 scroll-mt-6">
			{children}
		</section>
	);
}

export function SettingsSectionLinks({
	label,
	items,
}: {
	label: string;
	items: { id: string; label: string }[];
}) {
	return (
		<nav aria-label={label} className="flex flex-wrap items-center gap-2">
			<span className="mr-1 text-xs text-muted-foreground">{label}</span>
			{items.map((item) => (
				<a
					key={item.id}
					href={`#${item.id}`}
					className="inline-flex min-h-8 items-center rounded-md border bg-card px-3 text-xs outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
				>
					{item.label}
				</a>
			))}
		</nav>
	);
}

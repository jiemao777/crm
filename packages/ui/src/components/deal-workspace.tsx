import { TONE_COLOR } from "@crm/ui/components/status-indicator";
import { Slot } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";

export function DealHealthScore({ score }: { score: number }) {
	const tone = score >= 67 ? "success" : score >= 34 ? "warning" : "error";
	return (
		<span className="inline-flex items-baseline gap-1.5">
			<span
				className="font-semibold text-2xl tabular-nums"
				style={{ color: TONE_COLOR[tone] }}
			>
				{score}
			</span>
			<span className="text-muted-foreground text-xs">/ 100</span>
		</span>
	);
}

export function DealLinkedMailList({ children }: { children: ReactNode }) {
	return <div className="flex flex-col gap-2">{children}</div>;
}

export function DealLinkedMailLink(props: ComponentProps<"a">) {
	return (
		<Slot.Root
			{...props}
			className="flex min-h-10 items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
		/>
	);
}

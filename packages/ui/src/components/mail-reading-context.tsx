import { Badge } from "@crm/ui/components/badge";
import { Link2, Link2Off, Paperclip } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

export function MailReadingContext({ children }: { children: ReactNode }) {
	return (
		<div
			data-slot="mail-reading-context"
			className="flex flex-wrap items-center gap-2 border-b bg-sidebar px-4 py-3"
		>
			{children}
		</div>
	);
}

export function MailContextStatus({
	linked,
	label,
}: {
	linked: boolean;
	label: string;
}) {
	return (
		<Badge variant="outline">
			{linked ? <Link2 /> : <Link2Off />}
			{label}
		</Badge>
	);
}

export function MailThreadMarkers({
	attachmentCount,
	linked,
	attachmentLabel,
	linkedLabel,
}: {
	attachmentCount?: number;
	linked: boolean;
	attachmentLabel: string;
	linkedLabel: string;
}) {
	if (!attachmentCount && !linked) return null;
	return (
		<span
			data-slot="mail-thread-markers"
			className="inline-flex shrink-0 items-center gap-2 text-muted-foreground"
		>
			{attachmentCount ? (
				<span
					role="img"
					aria-label={attachmentLabel}
					title={attachmentLabel}
					className="inline-flex items-center gap-1 text-xs tabular-nums"
				>
					<Paperclip aria-hidden="true" className="size-3" />
					<span aria-hidden="true">{attachmentCount}</span>
				</span>
			) : null}
			{linked ? (
				<span role="img" aria-label={linkedLabel} title={linkedLabel}>
					<Link2 aria-hidden="true" className="size-3.5" />
				</span>
			) : null}
		</span>
	);
}

export function MailContextHint({ children }: { children: ReactNode }) {
	return <p className="w-full text-xs text-muted-foreground">{children}</p>;
}

export function MailCustomerInsight(props: ComponentProps<"div">) {
	return (
		<div
			data-slot="mail-customer-insight"
			tabIndex={-1}
			className="min-w-0 rounded-lg outline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
			{...props}
		/>
	);
}

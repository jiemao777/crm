import type { ComponentProps } from "react";
import "./timeline-marker.css";

export type TimelineMarkerTone = "default" | "mail" | "note" | "call" | "meeting" | "automation" | "change";
import { cn } from "@crm/ui/lib/utils";

export function TimelineMarker({
	className,
	tone = "default",
	...props
}: ComponentProps<"span"> & { tone?: TimelineMarkerTone }) {
	return (
		<span
			data-slot="timeline-marker"
			data-tone={tone}
			className={cn(
				"flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-primary [&_svg]:size-3.5",
				className,
			)}
			{...props}
		/>
	);
}

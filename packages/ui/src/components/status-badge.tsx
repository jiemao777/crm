import { Badge } from "@crm/ui/components/badge";
import type { StatusTone } from "@crm/ui/components/status-indicator";
import { cn } from "@crm/ui/lib/utils";
import type { ComponentProps } from "react";

const tones: Record<StatusTone, string> = {
	neutral: "border-border bg-muted text-muted-foreground",
	info: "border-info/20 bg-info/10 text-info",
	success: "border-success/20 bg-success/10 text-success",
	warning: "border-warning/20 bg-warning/10 text-warning",
	error: "border-destructive/20 bg-destructive/10 text-destructive",
};

export function StatusBadge({
	tone = "neutral",
	className,
	...props
}: Omit<ComponentProps<typeof Badge>, "variant"> & { tone?: StatusTone }) {
	return (
		<Badge
			variant="outline"
			data-tone={tone}
			className={cn(tones[tone], className)}
			{...props}
		/>
	);
}

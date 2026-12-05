import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@crm/ui/components/tooltip";
import type { ReactElement } from "react";

export function MailToolbarHint({
	children,
}: {
	children: ReactElement<{ "aria-label": string }>;
}) {
	return (
		<Tooltip delayDuration={250}>
			<TooltipTrigger asChild>
				<span className="inline-flex shrink-0">{children}</span>
			</TooltipTrigger>
			<TooltipContent side="bottom" sideOffset={5}>
				{children.props["aria-label"]}
			</TooltipContent>
		</Tooltip>
	);
}

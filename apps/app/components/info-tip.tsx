"use client";

import { Button } from "@crm/ui/components/button";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@crm/ui/components/tooltip";
import { Info } from "lucide-react";

export function InfoTip({ label }: { label: string }) {
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<Button
					variant="ghost"
					size="icon-xs"
					aria-label={label}
					className="align-middle"
				>
					<Info aria-hidden className="text-muted-foreground" />
				</Button>
			</TooltipTrigger>
			<TooltipContent side="top">{label}</TooltipContent>
		</Tooltip>
	);
}

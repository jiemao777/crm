"use client";

import OverflowMenuVertical from "@carbon/icons-react/es/OverflowMenuVertical";
import { Button } from "@crm/ui/components/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { type ReactNode, useState } from "react";
import "./customer-form.css";

export function CustomerRowMenu({
	label,
	children,
}: {
	label: string;
	children: ReactNode;
}) {
	const [opened, setOpened] = useState(false);
	return (
		<div onClick={(event) => event.stopPropagation()}>
			<Popover
				onOpenChange={(open) => {
					if (open) setOpened(true);
				}}
			>
				<PopoverTrigger asChild>
					<Button variant="ghost" size="icon-sm" aria-label={label}>
						<OverflowMenuVertical />
					</Button>
				</PopoverTrigger>
				<PopoverContent
					align="end"
					forceMount
					aria-label={label}
					data-slot="customer-row-menu"
					className="data-[state=closed]:hidden"
				>
					{opened ? children : null}
				</PopoverContent>
			</Popover>
		</div>
	);
}

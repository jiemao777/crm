"use client";

import { useId, useState, type ReactNode } from "react";
import ChevronDown from "@carbon/icons-react/es/ChevronDown";
import { Icon } from "@crm/ui/components/icon";
import "./customer-activity.css";

export function CustomerMailHistoryItem({ time, direction, summary, children }: {
	time: string;
	direction: string;
	summary: string;
	children: ReactNode;
}) {
	const [open, setOpen] = useState(false);
	const id = useId();
	return <div data-slot="activity-history-item" data-open={open}>
		<button type="button" data-slot="activity-history-trigger" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
			<time>{time}</time>
			<span data-slot="activity-history-direction">{direction}</span>
			<span data-slot="activity-history-summary">{summary}</span>
			<Icon icon={ChevronDown} />
		</button>
		<div id={id} hidden={!open} data-slot="activity-history-detail">{open ? children : null}</div>
	</div>;
}

import type { ReactNode } from "react";
import "./customer-record-panel.css";

export function CustomerTipItem({ title, label, time, children, action }: {
	title: ReactNode;
	label: ReactNode;
	time: ReactNode;
	children: ReactNode;
	action?: ReactNode;
}) {
	return <li data-slot="customer-tip-item">
		<span data-slot="customer-tip-label">{label}</span>
		<h4>{title}</h4>
		<div data-slot="customer-tip-description">{children}</div>
		<div data-slot="customer-tip-footer"><span>{time}</span>{action}</div>
	</li>;
}

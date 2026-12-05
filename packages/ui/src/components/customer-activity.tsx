import type { ReactNode } from "react";
import "./customer-activity.css";

export function CustomerActivitySurface({ customer, children }: { customer: boolean; children: ReactNode }) {
	return <div data-slot="activity-surface" data-customer={customer || undefined}>{children}</div>;
}

export function CustomerActivityHeading({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
	return <div data-slot="activity-heading"><h3>{children}</h3>{actions}</div>;
}

export function CustomerActivityGroup({ label, children, defaultOpen = true }: { label: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
	return <details data-slot="activity-year" open={defaultOpen}><summary>{label}</summary><ul>{children}</ul></details>;
}

export { CustomerActivityGroup as CustomerActivityYear };

export function CustomerMailCard({ time, direction, from, to, subject, children, actions }: {
	time: ReactNode;
	direction: "INBOUND" | "OUTBOUND";
	from: ReactNode;
	to: ReactNode;
	subject: ReactNode;
	children: ReactNode;
	actions?: ReactNode;
}) {
	return <div data-slot="activity-mail" data-direction={direction}>
		<div data-slot="activity-mail-meta"><time>{time}</time>{actions}</div>
		<div data-slot="activity-mail-address" title={[from, to].filter(value => typeof value === "string").join(" ")}>{from}<span>{to}</span></div>
		<div data-slot="activity-mail-card"><h4>{subject}</h4>{children}</div>
	</div>;
}

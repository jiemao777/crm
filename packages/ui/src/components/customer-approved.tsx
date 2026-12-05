import type { ReactNode } from "react";
import Email from "@carbon/icons-react/es/Email";
import { Icon } from "@crm/ui/components/icon";
import { EmptyHeader, EmptyTitle, EmptyDescription, EmptyMedia } from "@crm/ui/components/empty";
import "./customer-approved.css";

export function CustomerVisualSurface({ children }: { children: ReactNode }) {
	return <div data-customer-design="approved" className="flex min-h-0 flex-1 flex-col gap-4">{children}</div>;
}

export function CustomerProfile({ title, source, description, fields }: {
	title: ReactNode;
	source: ReactNode;
	description: ReactNode;
	fields: { label: string; value: ReactNode }[];
}) {
	return (
		<section data-slot="customer-profile">
			<div data-slot="customer-profile-heading"><h3>{title}</h3><span>{source}</span></div>
			<p className="text-muted-foreground text-xs">{description}</p>
			<dl>{fields.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
		</section>
	);
}

export function CustomerReminders({ title, children }: { title: ReactNode; children: ReactNode }) {
	return <section data-slot="customer-reminders"><h3>{title}</h3>{children}</section>;
}

export function CustomerReminderEmpty({ title, description, action, tone }: {
	title: ReactNode;
	description: ReactNode;
	action?: ReactNode;
	tone: "reply" | "unopened";
}) {
	return (
		<div data-slot="customer-reminder" data-tone={tone}>
			<EmptyMedia variant="icon"><Icon icon={Email} /></EmptyMedia>
			<EmptyHeader className="min-w-0 flex-1"><EmptyTitle>{title}</EmptyTitle><EmptyDescription>{description}</EmptyDescription></EmptyHeader>
			{action}
		</div>
	);
}

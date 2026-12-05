import { cn } from "@crm/ui/lib/utils";
import type { ReactNode } from "react";
import "./customer-drawer-summary.css";

export function CustomerRecordPageHeader({
	title,
	actions,
}: {
	title: string;
	actions?: ReactNode;
}) {
	return (
		<header
			data-slot="customer-record-page-header"
			className="flex min-w-0 flex-wrap items-center justify-between gap-3"
		>
			<h1 className="wrap-anywhere min-w-0 font-semibold text-xl">{title}</h1>
			{actions ? (
				<div className="flex max-w-full flex-wrap items-center justify-end gap-2">
					{actions}
				</div>
			) : null}
		</header>
	);
}

export function CustomerRecordProfileCard({
	media,
	title,
	titleAction,
	description,
	meta,
	note,
	children,
}: {
	media?: ReactNode;
	title: string;
	titleAction?: ReactNode;
	description?: ReactNode;
	meta?: { id: string; content: ReactNode }[];
	note?: ReactNode;
	children?: ReactNode;
}) {
	const metaItems = (meta ?? []).filter((item) => item.content);
	return (
		<section
			data-slot="customer-record-profile"
			className="flex min-w-0 flex-col gap-4 p-4"
		>
			<div className="flex min-w-0 items-start gap-3">
				{media}
				<div className="flex min-w-0 flex-1 flex-col gap-1">
					<div className="flex min-w-0 items-start justify-between gap-2">
						<h2 className="min-w-0 break-words font-semibold text-lg leading-6">
							{title}
						</h2>
						{titleAction}
					</div>
					{metaItems.length ? (
						<div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
							{metaItems.map((item) => (
								<span
									key={item.id}
									className="inline-flex min-w-0 items-center gap-1.5"
								>
									{item.content}
								</span>
							))}
						</div>
					) : description ? (
						<div className="text-muted-foreground">{description}</div>
					) : null}
					{note ? <div>{note}</div> : null}
				</div>
			</div>
			{children}
		</section>
	);
}

export function CustomerRecordFacts({
	facts,
}: {
	facts: { label: string; value: ReactNode; empty?: boolean; wide?: boolean }[];
}) {
	return (
		<dl
			data-slot="customer-record-facts"
			className="grid grid-cols-2 gap-x-4 gap-y-4"
		>
			{facts.map((fact) => (
				<div
					key={fact.label}
					data-empty={fact.empty || undefined}
					className={cn(
						"flex min-w-0 flex-col gap-1",
						fact.wide && "col-span-2",
					)}
				>
					<dt className="text-sm text-muted-foreground">{fact.label}</dt>
					<dd className="min-w-0 break-words">{fact.value ?? "—"}</dd>
				</div>
			))}
		</dl>
	);
}

export function CustomerRecordProfileRow({
	label,
	empty,
	children,
}: {
	label: string;
	empty?: boolean;
	children: ReactNode;
}) {
	return (
		<div
			data-empty={empty || undefined}
			className="flex min-w-0 items-start gap-2"
		>
			<span className="shrink-0 py-0.5 text-sm text-muted-foreground">
				{label}
			</span>
			<div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
				{children}
			</div>
		</div>
	);
}

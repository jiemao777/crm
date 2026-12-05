import type { ReactNode } from "react";

export function MailSettingsGrid({ children }: { children: ReactNode }) {
	return <div className="grid min-w-0 gap-5 sm:grid-cols-2">{children}</div>;
}
export function MailSettingsActions({ children }: { children: ReactNode }) {
	return (
		<div className="flex flex-wrap items-center justify-end gap-2">
			{children}
		</div>
	);
}
export function MailSettingsList({ children }: { children: ReactNode }) {
	return <div className="flex min-w-0 flex-col divide-y">{children}</div>;
}
export function MailSettingsEntry({
	title,
	description,
	actions,
}: {
	title: ReactNode;
	description: ReactNode;
	actions: ReactNode;
}) {
	return (
		<div className="flex min-w-0 flex-wrap items-start justify-between gap-3 py-3">
			<div className="min-w-0 flex-1">
				<p className="break-words font-medium text-sm">{title}</p>
				<p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
					{description}
				</p>
			</div>
			<div className="flex shrink-0 flex-wrap gap-2">{actions}</div>
		</div>
	);
}

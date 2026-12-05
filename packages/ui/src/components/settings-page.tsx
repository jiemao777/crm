import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Empty, EmptyDescription } from "@crm/ui/components/empty";
import { Info } from "lucide-react";
import type { ReactNode } from "react";

export type SettingsPageVariant = "tabs" | "card";

export function SettingsPage({
	variant,
	children,
}: {
	variant: SettingsPageVariant;
	children: ReactNode;
}) {
	return (
		<div data-slot="settings-page" data-variant={variant}>
			{children}
		</div>
	);
}

export function SettingsPageHeader({
	title,
	description,
	actions,
}: {
	title: ReactNode;
	description?: ReactNode;
	actions?: ReactNode;
}) {
	return (
		<header data-slot="settings-page-header">
			<div data-slot="settings-page-heading">
				<h1 data-slot="settings-page-title">{title}</h1>
				{description && <p data-slot="settings-page-description">{description}</p>}
			</div>
			{actions && <div className="ms-auto flex min-w-0 flex-wrap justify-end gap-2">{actions}</div>}
		</header>
	);
}

export function SettingsNotice({ children }: { children: ReactNode }) {
	return (
		<Alert variant="settings" role="note">
			<Info aria-hidden />
			<AlertDescription>{children}</AlertDescription>
		</Alert>
	);
}

export function SettingsActionBar({
	children,
	actions,
}: {
	children?: ReactNode;
	actions?: ReactNode;
}) {
	return (
		<div data-slot="settings-action-bar" className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
			{children && <div className="min-w-0 grow text-sm">{children}</div>}
			{actions && <div className="ms-auto flex min-w-0 flex-wrap justify-end gap-2">{actions}</div>}
		</div>
	);
}

export function SettingsRowActions({ children }: { children: ReactNode }) {
	return (
		<div data-slot="settings-row-actions" className="inline-flex items-center gap-2">
			{children}
		</div>
	);
}

export function SettingsEmpty({ children }: { children: ReactNode }) {
	return (
		<Empty data-slot="settings-empty">
			<EmptyDescription className="text-sm">{children}</EmptyDescription>
		</Empty>
	);
}

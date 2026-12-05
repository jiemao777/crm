import type { ReactNode } from "react";

export function MailOrganizationStack({ children }: { children: ReactNode }) {
	return <div className="flex min-w-0 flex-col gap-4">{children}</div>;
}
export function MailOrganizationRow({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
	return <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3"><div className="flex min-w-0 basis-48 grow flex-col gap-1 text-sm">{children}</div>{actions ? <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}</div>;
}
export function MailOrganizationFields({ children }: { children: ReactNode }) {
	return <div className="grid min-w-0 grid-cols-1 gap-4 *:min-w-0 sm:grid-cols-2">{children}</div>;
}
export function MailOrganizationHint({ children }: { children: ReactNode }) {
	return <p className="text-sm text-muted-foreground">{children}</p>;
}
export function MailOrganizationActions({ children }: { children: ReactNode }) {
	return <div className="flex flex-wrap items-center gap-2">{children}</div>;
}

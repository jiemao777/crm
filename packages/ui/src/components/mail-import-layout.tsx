import type { ReactNode } from "react";

export function MailImportProgress({ value, label }: { value: number; label: string }) {
	return <div className="flex min-w-0 flex-col gap-2 text-sm" role="status"><span>{label}</span><progress aria-label={label} className="h-2 w-full overflow-hidden rounded-sm accent-primary" max={100} value={value} /></div>;
}
export function MailImportFilename({ children }: { children: ReactNode }) {
	return <span className="break-all font-medium">{children}</span>;
}
export function MailImportLedger({ children }: { children: ReactNode }) {
	return <div className="flex min-w-0 flex-col gap-2 rounded-lg border bg-muted/20 p-3">{children}</div>;
}

export function MailDateDivider({ label }: { label: string }) {
	return <div data-slot="mail-date-divider" className="border-b bg-sidebar px-3 py-2 text-xs font-medium text-muted-foreground">{label}</div>;
}

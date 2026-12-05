import { MailUnreadMark } from "@crm/ui/components/mail-state";
import { Building2, ContactRound, Mail, Users } from "lucide-react";
import type { ReactNode } from "react";

export function MailListContent({ correspondent, correspondentCount, subject, preview, time, unread, unreadLabel, identity, identityLabel, status, markers, correspondentDetail }: {
	correspondent: string;
 correspondentDetail?: string;
 correspondentCount?: string;
	subject: string;
	preview: string;
	time: string;
	unread: boolean;
	unreadLabel: string;
	identity: "CUSTOMER" | "COLLEAGUE" | "ADDRESS_BOOK" | "OTHER";
	identityLabel: string;
	status?: ReactNode;
	markers?: ReactNode;
}) {
	const Icon = { CUSTOMER: Building2, COLLEAGUE: Users, ADDRESS_BOOK: ContactRound, OTHER: Mail }[identity];
	return <>
		<span data-slot="mail-sender">
			<span data-slot="mail-unread-space">{unread ? <MailUnreadMark label={unreadLabel} /> : null}</span>
			<span data-slot="mail-identity" role="img" aria-label={identityLabel} title={identityLabel}><Icon aria-hidden="true" /></span>
			<span data-slot="mail-correspondent" title={correspondent}>{correspondent}</span>
			{correspondentCount ? <span data-slot="mail-correspondent-count" title={correspondentCount}>{correspondentCount}</span> : null}
			{correspondentDetail ? <span data-slot="mail-correspondent-detail" title={correspondentDetail}>{correspondentDetail}</span> : null}<span data-slot="mail-time-stacked">{time}</span>
		</span>
		<span data-slot="mail-overview">
			<span data-slot="mail-subject" title={subject}>{subject}</span>
			{preview ? <span data-slot="mail-preview">{preview}</span> : null}
		</span>
		<span data-slot="mail-row-meta">{status}{markers}<span data-slot="mail-time-inline">{time}</span></span>
	</>;
}

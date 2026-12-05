"use client";

import Email from "@carbon/icons-react/es/Email";
import { Button } from "@crm/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ComposeDialog } from "@/app/(app)/[slug]/mail/compose-dialog";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

export function customerComposeRecipient(
	recipients: {
		email: string | null;
		name: string | null;
		primary?: boolean;
	}[],
) {
	const recipient =
		recipients.find((item) => item.primary && item.email?.trim()) ??
		recipients.find((item) => item.email?.trim());
	return recipient?.email
		? [{ email: recipient.email.trim(), name: recipient.name }]
		: [];
}

export function CustomerComposeButton({
	recipients,
	primary = false,
	icon = false,
}: {
	primary?: boolean;
	icon?: boolean;
	recipients: {
		email: string | null;
		name: string | null;
		primary?: boolean;
	}[];
}) {
	const trpc = useTRPC();
	const access = useAccess();
	const { language } = useLanguage();
	const [open, setOpen] = useState(false);
	const zoho = useQuery(trpc.google.zohoStatus.queryOptions());
	const accounts = useQuery(trpc.mailAccounts.list.queryOptions());
	const mailboxes = useQuery(trpc.access.mailboxes.queryOptions());
	const canSend =
		((zoho.data?.canSend ?? false) ||
			accounts.data?.items.some((entry) => entry.canSend) === true ||
			mailboxes.data?.some((entry) => entry.canSend) === true) &&
		access.can("mail", "create");
	const to = customerComposeRecipient(recipients);
	if (!canSend && !open) return null;
	const label =
		language !== "en" ? localizeUiText(language, "写邮件") : "Write email";
	return (
		<>
			<Button
				variant={primary ? "default" : icon ? "ghost" : "outline"}
				size={icon ? "icon-sm" : "default"}
				disabled={!canSend || !to.length}
				aria-label={icon ? label : undefined}
				title={
					to.length
						? icon
							? label
							: undefined
						: language !== "en"
							? localizeUiText(language, "没有可用的联系人邮箱")
							: "No contact email available"
				}
				onClick={() => setOpen(true)}
			>
				{icon ? <Email /> : label}
			</Button>
			{open ? (
				<ComposeDialog
					initial={{ to, subject: "", body: "", composeMode: "NEW" }}
					onOpenChange={setOpen}
					onSent={() => setOpen(false)}
				/>
			) : null}
		</>
	);
}

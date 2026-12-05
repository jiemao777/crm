"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Spinner } from "@crm/ui/components/spinner";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/lib/i18n";
import { composeFromDraft } from "@/lib/mail-compose-draft";
import { parseRecipientInput } from "@/lib/mail-recipients";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess, useRecordAccess } from "@/lib/use-access";
import { useCustomerFields } from "@/lib/use-customer-fields";
import { ComposeDialog, type ComposeDraft } from "../compose-dialog";

export function ComposeWindow({ draftId }: { draftId: string }) {
	const trpc = useTRPC();
	const draft = useQuery({
		...trpc.google.draft.queryOptions({ draftId }),
		enabled: !!draftId,
		retry: false,
		staleTime: 0,
	});
	if (!draftId || draft.isError)
		return (
			<Alert variant="destructive">
				<AlertDescription>
					{draft.error?.message ?? "请选择有效草稿"}
				</AlertDescription>
			</Alert>
		);
	if (!draft.data) return <Spinner />;
	if (draft.data.status === "SENDING")
		return (
			<Alert>
				<AlertDescription>邮件正在提交，请先核对发送结果。</AlertDescription>
			</Alert>
		);
	return (
		<StandaloneCompose
			key={draft.data.id}
			initial={composeFromDraft(draft.data)}
		/>
	);
}

export function ContactComposeWindow({ contactId }: { contactId: string }) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const access = useAccess();
	const canCompose = access.can("mail", "create");
	const permission = useRecordAccess("contact", contactId, canCompose);
	const canRead = canCompose && permission.can("read");
	const contact = useQuery({
		...trpc.contacts.byId.queryOptions({ id: contactId }),
		enabled: canRead,
		retry: false,
	});
	const fields = useCustomerFields();
	if (
		access.pending ||
		permission.pending ||
		fields.pending ||
		(contact.isPending && canRead)
	)
		return <Spinner />;
	if (canRead && fields.can("contact.email") && contact.data?.email) {
		const { addresses, invalid } = parseRecipientInput(contact.data.email);
		if (addresses.length === 1 && !invalid.length) {
			return (
				<StandaloneCompose
					autosaveOnOpen={false}
					initial={{ to: addresses, subject: "", body: "", composeMode: "NEW" }}
				/>
			);
		}
	}
	return (
		<Alert variant="destructive">
			<AlertDescription>
				{localizeUiText(
					language,
					"没有可用的联系人邮箱",
					"No contact email available",
				)}
			</AlertDescription>
		</Alert>
	);
}

function StandaloneCompose({
	initial,
	autosaveOnOpen,
}: {
	initial: ComposeDraft;
	autosaveOnOpen?: boolean;
}) {
	const router = useRouter();
	const close = () => {
		if (window.opener) window.close();
		else router.replace(window.location.pathname.replace(/\/compose$/, ""));
	};
	return (
		<ComposeDialog
			workspace
			autosaveOnOpen={autosaveOnOpen}
			initial={initial}
			onOpenChange={(open) => {
				if (!open) close();
			}}
			onSent={close}
		/>
	);
}

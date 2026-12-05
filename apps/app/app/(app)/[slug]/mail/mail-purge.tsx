"use client";

import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@crm/ui/components/alert-dialog";
import { Button } from "@crm/ui/components/button";
import { useMutation } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

export function MailPurgeButton({
	threadIds,
	disabled,
	onPurged,
}: {
	threadIds: string[];
	disabled?: boolean;
	onPurged: () => Promise<void> | void;
}) {
	const trpc = useTRPC();
	const access = useAccess();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [open, setOpen] = useState(false);
	const purge = useMutation(trpc.google.purgeThreads.mutationOptions());
	if (!access.can("mail", "purge")) return null;
	const label = zh
		? localizeUiText(language, "彻底删除")
		: "Delete permanently";
	return (
		<>
			<Button
				data-mail-intent="danger"
				size="icon-sm"
				variant="ghost"
				disabled={disabled || purge.isPending || !threadIds.length}
				onClick={() => setOpen(true)}
				title={label}
				aria-label={label}
			>
				<Trash2 />
			</Button>
			<AlertDialog
				open={open}
				onOpenChange={(next) => {
					if (!purge.isPending) setOpen(next);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{zh
								? localizeUiText(language, {
										parts: ["彻底删除 ", " 个会话？"],
										values: [threadIds.length],
									})
								: `Delete ${threadIds.length} conversations permanently?`}
						</AlertDialogTitle>
						<AlertDialogDescription>
							{zh
								? localizeUiText(
										language,
										"将从 CRM 中删除本人邮箱下的这些邮件，无法恢复；以后同步也不会再取回。Gmail/Zoho 中的原邮件和同事收到的副本不受影响。",
									)
								: "Your copies are removed from the CRM and cannot be restored; later syncs will not bring them back. Provider originals and colleagues' copies are not affected."}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={purge.isPending}>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							disabled={purge.isPending}
							onClick={async (event) => {
								event.preventDefault();
								try {
									await purge.mutateAsync({ threadIds });
									setOpen(false);
									toast.success(
										zh
											? localizeUiText(language, "已彻底删除")
											: "Deleted permanently",
									);
									await onPurged();
								} catch (error) {
									toast.error(
										error instanceof Error ? error.message : String(error),
									);
								}
							}}
						>
							{label}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

export function MailExportLink({ messageId }: { messageId: string }) {
	const access = useAccess();
	const { language } = useLanguage();
	if (!access.can("mail", "export")) return null;
	return (
		<Button variant="link" size="sm" asChild>
			<a href={`/api/mail/messages/${encodeURIComponent(messageId)}/eml`}>
				{language !== "en"
					? localizeUiText(language, "导出 .eml")
					: "Export .eml"}
			</a>
		</Button>
	);
}

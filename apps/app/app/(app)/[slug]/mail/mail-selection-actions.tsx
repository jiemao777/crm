"use client";

import { Button } from "@crm/ui/components/button";
import { useMutation } from "@tanstack/react-query";
import {
	Archive,
	Folder,
	Mail,
	MailOpen,
	Star,
	Tag,
	Trash2,
	Undo2,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { MailToolbarHint } from "./mail-toolbar-hint";

export function MailSelectionActions({
	count,
	resolve,
	onUpdated,
	onOrganize,
	trash = false,
	archived = false,
	children,
}: {
	count: number;
	resolve: () => Promise<string[]>;
	onUpdated: () => Promise<unknown>;
	onOrganize: (messageIds: string[], mode: "folder" | "labels") => void;
	trash?: boolean;
	archived?: boolean;
	children?: ReactNode;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const access = useAccess();
	const [resolving, setResolving] = useState(false);
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const undo = useMutation(
		trpc.google.undoMailState.mutationOptions({
			onSuccess: () => {
				void onUpdated();
				toast.success(txt("已撤销", "Undone"));
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const change = useMutation(
		trpc.google.bulkMessageState.mutationOptions({
			onSuccess: async (result) => {
				await onUpdated();
				toast.success(
					txt(
						{ parts: ["已更新 ", " 封邮件"], values: [result.updated] },
						`Updated ${result.updated} messages`,
					),
					{
						duration: 10000,
						action: result.undoToken
							? {
									label: txt("撤销", "Undo"),
									onClick: () => undo.mutate({ token: result.undoToken ?? "" }),
								}
							: undefined,
					},
				);
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const busy = resolving || change.isPending || undo.isPending;
	async function act(
		action:
			| "read"
			| "unread"
			| "star"
			| "unstar"
			| "trash"
			| "restore"
			| "archive"
			| "unarchive"
			| "folder"
			| "labels",
	) {
		if (busy) return;
		setResolving(true);
		try {
			const messageIds = await resolve();
			if (!messageIds.length) return;
			if (action === "folder" || action === "labels")
				onOrganize(messageIds, action);
			else await change.mutateAsync({ messageIds, action });
		} catch (error) {
			if (error instanceof Error) toast.error(error.message);
		} finally {
			setResolving(false);
		}
	}
	return (
		<div
			role="toolbar"
			aria-label={txt("所选邮件操作", "Selected mail actions")}
			className="flex items-center gap-1"
		>
			<span className="sr-only">
				{txt(
					{ parts: ["已选择 ", " 项"], values: [count] },
					`${count} selected`,
				)}
			</span>
			{access.can("mail", "update") ? (
				<>
					<MailToolbarHint>
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label={txt("标为已读", "Mark read")}
							disabled={busy}
							onClick={() => void act("read")}
						>
							<MailOpen />
						</Button>
					</MailToolbarHint>
					<MailToolbarHint>
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label={txt("标为未读", "Mark unread")}
							disabled={busy}
							onClick={() => void act("unread")}
						>
							<Mail />
						</Button>
					</MailToolbarHint>
				</>
			) : null}
			{access.can("mail", "delete") ? (
				<MailToolbarHint>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={
							trash
								? txt("恢复邮件", "Restore")
								: txt("移至 CRM 回收站", "Move to CRM trash")
						}
						disabled={busy}
						onClick={() => void act(trash ? "restore" : "trash")}
					>
						{trash ? <Undo2 /> : <Trash2 />}
					</Button>
				</MailToolbarHint>
			) : null}
			{access.can("mail", "update") ? (
				<>
					<MailToolbarHint>
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label={txt("移动到", "Move to")}
							disabled={busy}
							onClick={() => void act("folder")}
						>
							<Folder />
						</Button>
					</MailToolbarHint>
					<MailToolbarHint>
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label={txt("标签", "Labels")}
							disabled={busy}
							onClick={() => void act("labels")}
						>
							<Tag />
						</Button>
					</MailToolbarHint>
					<MailToolbarHint>
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label={txt("星标邮件", "Star")}
							disabled={busy}
							onClick={() => void act("star")}
						>
							<Star />
						</Button>
					</MailToolbarHint>
					<MailToolbarHint>
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label={txt("取消星标", "Unstar")}
							disabled={busy}
							onClick={() => void act("unstar")}
						>
							<Star className="fill-current" />
						</Button>
					</MailToolbarHint>
					<MailToolbarHint>
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label={
								archived
									? txt("取消归档", "Unarchive")
									: txt("归档邮件", "Archive")
							}
							disabled={busy}
							onClick={() => void act(archived ? "unarchive" : "archive")}
						>
							<Archive />
						</Button>
					</MailToolbarHint>
				</>
			) : null}
			{children}
		</div>
	);
}

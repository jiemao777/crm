"use client";

import { Button } from "@crm/ui/components/button";
import {
	Sheet,
	SheetBody,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@crm/ui/components/sheet";
import { ThreadMessage } from "@crm/ui/components/thread-message";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ExternalLink, Paperclip } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { composeFromDraft } from "@/lib/mail-compose-draft";
import { mailMessagePath } from "@/lib/mail-message-path";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import {
	CustomerClock,
	type HubMail,
	mailZone,
	OrderBadge,
	useHubText,
	useMailAction,
} from "./action-hub-rows";
import type { ComposeDraft, ComposeHandle } from "./mail/compose-dialog";
import { WorkbenchCreateTask } from "./workbench-create-item";

const ComposeDialog = dynamic(() =>
	import("./mail/compose-dialog").then((module) => module.ComposeDialog),
);

export function HubPreview({
	mail,
	close,
}: {
	mail: HubMail;
	close: () => void;
}) {
	const trpc = useTRPC(),
		url = useWorkspaceUrl(),
		t = useHubText(),
		cache = useCrmCache(),
		access = useAccess();
	const detail = useQuery(
			trpc.google.thread.queryOptions({ threadId: mail.threadId }),
		),
		runtime = useQuery(trpc.google.mailRuntime.queryOptions());
	const message = detail.data?.messages.find(
			(item) => item.id === mail.messageId,
		),
		action = useMailAction();
	const [draft, setDraft] = useState<ComposeDraft | null>(null),
		editor = useRef<ComposeHandle>(null);
	const starter = useMutation(
		trpc.google.startCompose.mutationOptions({
			onSuccess: (result) => setDraft(composeFromDraft(result.draft)),
			onError: (e) => toast.error(e.message),
		}),
	);
	const href = url(mailMessagePath(mail));
	async function leave() {
		if (starter.isPending) return;
		if (!editor.current || (await editor.current.close())) close();
	}
	return (
		<Sheet
			open
			onOpenChange={(open) => {
				if (!open) void leave();
			}}
		>
			<SheetContent
				side="right"
				className="min-w-0 data-[side=right]:w-full data-[side=right]:sm:max-w-[520px]"
			>
				<SheetHeader expanded className="pr-12">
					<SheetDescription className="line-clamp-2 [overflow-wrap:anywhere]">
						{mail.company?.name || t("客户邮件", "Customer mail")}
					</SheetDescription>
					<SheetTitle className="line-clamp-3 [overflow-wrap:anywhere]">
						{mail.subject}
					</SheetTitle>
					<Link
						href={href}
						onClick={async (e) => {
							if (draft || starter.isPending) {
								e.preventDefault();
								if (!starter.isPending && (await editor.current?.close()))
									window.location.assign(href);
							}
						}}
						className="inline-flex w-fit items-center gap-1 text-sm text-primary hover:underline"
					>
						{t("完整视图", "Open full message")}
						<ExternalLink size={13} />
					</Link>
				</SheetHeader>
				<SheetBody className="flex flex-col gap-4 break-words">
					<div className="flex flex-wrap gap-2">
						<CustomerClock zone={mailZone(mail)} />
						<OrderBadge order={mail.activeOrder} />
					</div>
					{detail.isError ? (
						<Button variant="outline" onClick={() => void detail.refetch()}>
							{t("邮件读取失败，重试", "Retry loading message")}
						</Button>
					) : detail.isPending ? (
						<p>{t("正在读取邮件…", "Loading message…")}</p>
					) : message ? (
						<>
							<ThreadMessage
								from={message.fromName ?? message.fromEmail}
								fromEmail={message.fromEmail}
								direction={message.direction}
								sentAt={new Intl.DateTimeFormat(t("zh-CN", "en-US"), {
									timeZone: "Asia/Shanghai",
									dateStyle: "medium",
									timeStyle: "short",
								}).format(new Date(message.sentAt))}
								body={message.body || message.snippet}
								html={message.bodyHtml}
								attachments={message.attachments}
							/>
							{message.attachments.length > 0 && (
								<ul className="grid gap-1 border-t pt-2">
									{message.attachments.map((file) => (
										<li
											key={file.id}
											className="flex min-w-0 items-center gap-2 text-xs"
										>
											<Paperclip size={13} />
											<span className="truncate">{file.filename}</span>
										</li>
									))}
								</ul>
							)}
						</>
					) : (
						<p>
							{t("这封邮件已不可查看", "This message is no longer available")}
						</p>
					)}
					<div className="mt-auto grid gap-3 border-t pt-3">
						<div className="flex flex-wrap gap-1.5">
							{message &&
								!draft &&
								detail.data?.canReply &&
								access.can("mail", "create") && (
									<Button
										size="sm"
										disabled={
											!runtime.data?.sendingEnabled || starter.isPending
										}
										onClick={() =>
											starter.mutate({
												mode: "REPLY",
												messageId: mail.messageId,
												omitAttachmentIds: [],
											})
										}
									>
										{runtime.data?.sendingEnabled === false
											? t("此环境已关闭发送", "Sending disabled here")
											: t("快捷回复", "Quick reply")}
									</Button>
								)}
							{mail.company &&
								access.can("company", "read") &&
								access.can("followup", "create") && (
									<WorkbenchCreateTask
										initialCompany={mail.company}
										initialSubject={mail.subject}
										triggerLabel={t("转跟进任务", "Create follow-up task")}
									/>
								)}
							{mail.workItemId && access.can("mail", "update") && (
								<>
									<Button
										size="sm"
										variant="outline"
										disabled={action.busy || !!draft || starter.isPending}
										onClick={() => action.apply(mail, false, close)}
									>
										{t("明天再回", "Snooze one day")}
									</Button>
									<Button
										size="sm"
										variant="outline"
										disabled={action.busy || !!draft || starter.isPending}
										onClick={() => action.apply(mail, true, close)}
									>
										{t("标为已处理", "Mark done")}
									</Button>
								</>
							)}
						</div>
						{draft && (
							<ComposeDialog
								inline
								ref={editor}
								initial={draft}
								onOpenChange={(open) => {
									if (!open) setDraft(null);
								}}
								onSent={() => {
									void cache.mailWork();
									close();
								}}
							/>
						)}
					</div>
				</SheetBody>
			</SheetContent>
		</Sheet>
	);
}

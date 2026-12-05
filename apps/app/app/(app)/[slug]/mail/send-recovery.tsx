"use client";

import { Alert, AlertDescription, AlertTitle } from "@crm/ui/components/alert";
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@crm/ui/components/alert-dialog";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { Textarea } from "@crm/ui/components/textarea";
import { ToggleGroup, ToggleGroupItem } from "@crm/ui/components/toggle-group";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { type TranslationKey, useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";

type Decision = {
	attemptId: string;
	version: number;
	action: "confirm-sent" | "release" | "resolve-partial";
};

export function SendRecovery({
	open,
	onOpenChange,
	hideTrigger = false,
	initialMode = "pending",
	failedOnly = false,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	hideTrigger?: boolean;
	initialMode?: "pending" | "history";
	failedOnly?: boolean;
}) {
	const { t, language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const cache = useCrmCache();
	const [decision, setDecision] = useState<Decision | null>(null);
	const [mode, setMode] = useState(initialMode);
	const [cursor, setCursor] = useState<string>();
	const [previewId, setPreviewId] = useState<string | null>(null);
	const query = useQuery({
		...trpc.google.sendAttempts.queryOptions(),
		enabled: open && mode === "pending",
		retry: false,
		staleTime: 0,
		refetchInterval: open && mode === "pending" ? 30_000 : false,
	});
	const history = useQuery({
		...trpc.google.sendHistory.queryOptions({ cursor, failedOnly }),
		enabled: open && mode === "history",
		retry: false,
		staleTime: 0,
		refetchInterval: open && mode === "history" ? 30_000 : false,
	});
	const active = mode === "history" ? history : query;
	const historyTitle = failedOnly
		? txt("发送失败记录", "Failed send history")
		: txt("发送记录", "Send history");
	const items = active.isError
		? undefined
		: mode === "history"
			? history.data?.items
			: query.data;
	const previewItem = items?.find((item) => item.id === previewId);
	const readablePreview = open && previewItem && !previewItem.contentHidden;
	const decisionItem = items?.find((item) => item.id === decision?.attemptId);
	const currentDecision =
		open &&
		decision &&
		decisionItem?.version === decision.version &&
		!decisionItem.resolvedAt &&
		(decision.action === "resolve-partial"
			? decisionItem.outcome === "PARTIAL"
			: decisionItem.canReview &&
				["SUBMITTING", "UNKNOWN", "REJECTED"].includes(decisionItem.outcome));
	const previewOptions = trpc.google.sendAttempt.queryOptions({
		attemptId: previewId ?? "",
	});
	const previewKeyArgs = {
		...previewOptions.queryKey[1],
		snapshotVersion: previewItem?.version ?? -1,
	};
	const preview = useQuery({
		...previewOptions,
		queryKey: [previewOptions.queryKey[0], previewKeyArgs],
		enabled: !!readablePreview,
		retry: false,
		refetchInterval: readablePreview ? 30_000 : false,
	});
	const recover = useMutation(
		trpc.google.recoverSend.mutationOptions({
			onSuccess: async (result) => {
				setDecision(null);
				if ("message" in result && result.message) toast.info(result.message);
				else if ("outcome" in result && result.outcome === "DRAFT_CREATED")
					toast.success(t("mail.recoveryRetryCreated"));
				else toast.success(t("mail.recoveryUpdated"));
				await cache.mailDelivery();
			},
			onError: async (error) => {
				toast.error(error.message);
				await cache.mailDelivery();
			},
		}),
	);
	return (
		<>
			<Dialog open={open} onOpenChange={onOpenChange}>
				{!hideTrigger ? (
					<DialogTrigger asChild>
						<Button size="sm" variant="outline">
							{t("mail.recovery")}
						</Button>
					</DialogTrigger>
				) : null}
				<DialogContent scrollable>
					<DialogHeader>
						<DialogTitle>
							{mode === "history" ? historyTitle : t("mail.recovery")}
						</DialogTitle>
						<DialogDescription>
							{mode === "pending"
								? t("mail.recoveryHelp")
								: failedOnly
									? txt(
											"这里只显示本人的已确认发送失败记录。",
											"Only your confirmed failed sends are shown.",
										)
									: txt(
											"查看本人的发送结果与记录。",
											"View your send results and history.",
										)}
						</DialogDescription>
					</DialogHeader>
					<ToggleGroup
						type="single"
						value={mode}
						onValueChange={(value) => {
							if (value === "pending" || value === "history") setMode(value);
						}}
					>
						<ToggleGroupItem value="pending">
							{t("mail.recoveryPending")}
						</ToggleGroupItem>
						<ToggleGroupItem value="history">
							{failedOnly ? historyTitle : t("mail.recoveryHistory")}
						</ToggleGroupItem>
					</ToggleGroup>
					<div className="flex max-h-96 flex-col gap-3 overflow-y-auto">
						{active.isPending ? <p>{t("common.loading")}</p> : null}
						{active.isError ? (
							<Alert variant="destructive">
								<AlertTitle>{t("mail.recoveryFailed")}</AlertTitle>
								<AlertDescription>
									{active.error.message}
									<Button
										variant="outline"
										onClick={() => void active.refetch()}
									>
										{t("common.retry")}
									</Button>
								</AlertDescription>
							</Alert>
						) : null}
						{!active.isPending && !active.isError && !items?.length ? (
							<p>
								{mode === "pending"
									? t("mail.recoveryEmpty")
									: failedOnly
										? txt("没有发送失败记录", "No failed send records")
										: txt("没有发送记录", "No send records")}
							</p>
						) : null}
						{!active.isError &&
							items?.map((item) => (
								<Alert key={item.id}>
									<AlertTitle>
										{item.contentHidden
											? txt("源邮箱访问已撤销", "Source mailbox access revoked")
											: item.subject || t("mail.noSubject")}
									</AlertTitle>
									<AlertDescription>
										{item.automaticReply && !item.contentHidden ? (
											<Badge variant="outline">
												{txt("外出自动回复", "Automatic reply")}
											</Badge>
										) : null}
										<Badge variant="outline">
											{item.outcome === "ACCEPTED" &&
											item.resolution === "OWNER_CONFIRMED_ACCEPTED"
												? t("mail.recoveryOwnerConfirmed")
												: item.outcome === "ACCEPTED" && item.archivedAt
													? t("mail.recoveryRecorded")
													: t(`mail.outcome.${item.outcome}` as TranslationKey)}
										</Badge>
										<p>
											{!item.contentHidden
												? `${item.fromEmail ?? "—"} · `
												: null}
											{new Date(item.startedAt).toLocaleString()}
										</p>
										<p className="break-all">{item.messageId}</p>
										{!item.contentHidden && item.error ? (
											<p>{item.error}</p>
										) : null}
										{!item.contentHidden && item.accepted.length ? (
											<p>
												{t("mail.acceptedRecipients")}:{" "}
												{item.accepted.join(", ")}
											</p>
										) : null}
										{!item.contentHidden && item.rejected.length ? (
											<p>
												{t("mail.rejectedRecipients")}:{" "}
												{item.rejected.join(", ")}
											</p>
										) : null}
										{!item.contentHidden &&
											item.readReceipts.map((receipt) => (
												<p key={receipt.id}>
													{t("mail.recipientReport")}: {receipt.finalRecipient}{" "}
													·{" "}
													{t(
														`mail.receipt.${receipt.disposition}` as TranslationKey,
													)}
													{receipt.modifiers.length
														? ` (${receipt.modifiers.join(", ")})`
														: ""}{" "}
													· {new Date(receipt.reportedAt).toLocaleString()}
												</p>
											))}
										<div className="flex flex-wrap gap-2">
											<Button
												size="sm"
												variant="outline"
												disabled={item.contentHidden}
												onClick={() => setPreviewId(item.id)}
											>
												{t("mail.recoverySnapshot")}
											</Button>
											{!item.contentHidden &&
											item.outcome === "ACCEPTED" &&
											!item.archivedAt ? (
												<Button
													size="sm"
													disabled={recover.isPending}
													onClick={() =>
														recover.mutate({
															attemptId: item.id,
															version: item.version,
															action: "archive",
														})
													}
												>
													{t("mail.recoveryArchive")}
												</Button>
											) : null}
											{item.outcome === "PARTIAL" && !item.resolvedAt ? (
												<>
													<Button
														size="sm"
														variant="outline"
														disabled={
															recover.isPending ||
															item.contentHidden ||
															Boolean(item.resolution)
														}
														onClick={() =>
															recover.mutate({
																attemptId: item.id,
																version: item.version,
																action: "retry-rejected",
															})
														}
													>
														{t("mail.recoveryRetryRejected")}
													</Button>
													<Button
														size="sm"
														variant="outline"
														disabled={recover.isPending}
														onClick={() =>
															setDecision({
																attemptId: item.id,
																version: item.version,
																action: "resolve-partial",
															})
														}
													>
														{t("mail.recoveryResolvePartial")}
													</Button>
												</>
											) : null}
											{["SUBMITTING", "UNKNOWN", "REJECTED"].includes(
												item.outcome,
											) && !item.resolvedAt ? (
												<>
													<Button
														size="sm"
														variant="outline"
														disabled={recover.isPending || !item.canReview}
														onClick={() =>
															recover.mutate({
																attemptId: item.id,
																version: item.version,
																action: "check",
															})
														}
													>
														{t("mail.recoveryCheck")}
													</Button>
													<Button
														size="sm"
														variant="outline"
														disabled={recover.isPending || !item.canReview}
														onClick={() =>
															setDecision({
																attemptId: item.id,
																version: item.version,
																action: "confirm-sent",
															})
														}
													>
														{t("mail.recoveryConfirmSent")}
													</Button>
													{item.draftId ? (
														<Button
															size="sm"
															variant="outline"
															disabled={recover.isPending || !item.canReview}
															onClick={() =>
																setDecision({
																	attemptId: item.id,
																	version: item.version,
																	action: "release",
																})
															}
														>
															{t("mail.recoveryRelease")}
														</Button>
													) : null}
												</>
											) : null}
											{item.contentHidden ? (
												<p>
													{txt(
														"邮件内容和收件人已隐藏。核对操作仅记录你在原邮箱确认的发送结果。",
														"Mail content and recipients are hidden. Review actions only record the result you verified in the original mailbox.",
													)}
												</p>
											) : null}
										</div>
									</AlertDescription>
								</Alert>
							))}
					</div>
					{mode === "history" ? (
						<div className="flex gap-2">
							<Button
								variant="outline"
								disabled={!cursor}
								onClick={() => setCursor(undefined)}
							>
								{t("mail.recoveryLatest")}
							</Button>
							<Button
								variant="outline"
								disabled={
									history.isError ||
									!history.data?.nextCursor ||
									history.isFetching
								}
								onClick={() => setCursor(history.data?.nextCursor)}
							>
								{t("mail.recoveryNext")}
							</Button>
						</div>
					) : null}
				</DialogContent>
			</Dialog>
			<Dialog
				open={open && previewId !== null}
				onOpenChange={(value) => {
					if (!value) setPreviewId(null);
				}}
			>
				<DialogContent scrollable>
					<DialogHeader>
						<DialogTitle>{t("mail.recoverySnapshot")}</DialogTitle>
						<DialogDescription>
							{t("mail.recoverySnapshotHelp")}
						</DialogDescription>
					</DialogHeader>
					{!readablePreview ? (
						<Alert>
							<AlertDescription>
								{txt(
									"当前列表中已无法读取此邮件内容。",
									"This mail content is no longer readable in the current list.",
								)}
							</AlertDescription>
						</Alert>
					) : preview.isPending ? (
						<p>{t("common.loading")}</p>
					) : null}
					{readablePreview && preview.isError ? (
						<Alert variant="destructive">
							<AlertDescription>{preview.error.message}</AlertDescription>
						</Alert>
					) : null}
					{readablePreview &&
					preview.data &&
					preview.data.version === previewItem.version &&
					!preview.data.contentHidden &&
					!preview.isError ? (
						<div className="flex max-h-96 flex-col gap-3 overflow-y-auto">
							<p>{preview.data.subject}</p>
							<p>
								{t("mail.to")}: {preview.data.to.map((a) => a.email).join(", ")}
							</p>
							<p>
								{t("mail.cc")}: {preview.data.cc.map((a) => a.email).join(", ")}
							</p>
							<p>
								{t("mail.bcc")}:{" "}
								{preview.data.bcc.map((a) => a.email).join(", ")}
							</p>
							<Textarea
								aria-label={t("mail.recoverySnapshot")}
								value={preview.data.body}
								readOnly
								rows={10}
								className="max-h-72"
							/>
							{preview.data.attachments.map((file) => (
								<Button key={file.id} asChild variant="link">
									<a
										href={`/api/mail/attachments/attempt/${encodeURIComponent(previewId ?? "")}/${encodeURIComponent(file.id)}`}
										download
									>
										{file.filename} · {file.size.toLocaleString()} B
									</a>
								</Button>
							))}
						</div>
					) : null}
				</DialogContent>
			</Dialog>
			<AlertDialog
				open={open && decision !== null}
				onOpenChange={(value) => {
					if (!value && !recover.isPending) setDecision(null);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>{t("mail.recoveryRiskTitle")}</AlertDialogTitle>
						<AlertDialogDescription>
							{t(
								decision?.action === "release"
									? "mail.recoveryReleaseRisk"
									: decision?.action === "resolve-partial"
										? "mail.recoveryPartialRisk"
										: "mail.recoverySentRisk",
							)}
						</AlertDialogDescription>
						{decisionItem?.contentHidden ? (
							<AlertDialogDescription>
								{txt(
									"源邮箱访问已撤销，请在原邮箱核对后确认；此操作仅更新发送审核记录。",
									"Source mailbox access is revoked. Verify the result in the original mailbox before confirming; this only updates the submission review record.",
								)}
							</AlertDialogDescription>
						) : null}
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={recover.isPending}>
							{t("common.cancel")}
						</AlertDialogCancel>
						<Button
							disabled={recover.isPending || !currentDecision}
							onClick={() => {
								if (decision && currentDecision)
									recover.mutate({
										...decision,
										acknowledgment:
											decision.action === "release"
												? "VERIFIED_AND_ACCEPT_DUPLICATE_RISK"
												: decision.action === "resolve-partial"
													? "HANDLED_PARTIAL_RECIPIENTS"
													: "VERIFIED_ALL_RECIPIENTS",
									});
							}}
						>
							{t("common.confirm")}
						</Button>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

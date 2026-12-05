"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import {
	MailOrganizationActions,
	MailOrganizationHint,
	MailOrganizationRow,
	MailOrganizationStack,
} from "@crm/ui/components/mail-organization-layout";
import { MailSettingSelect } from "@crm/ui/components/mail-setting-select";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@crm/ui/components/tabs";
import {
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";
import { MailTrackingPanel } from "./mail-tracking-panel";

export function MailAutomationDialog({
	open,
	onOpenChange,
	onOpenDraft,
	onRecovery,
	bulkView = "tasks",
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onOpenDraft: (draftId: string) => void;
	onRecovery: () => void;
	bulkView?: "tasks" | "messages";
}) {
	const { language, locale } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const cache = useCrmCache();
	const jobs = useQuery({
		...trpc.mailAutomation.jobsList.queryOptions(),
		enabled: open,
		refetchInterval: open ? 5000 : false,
	});
	const [bulkId, setBulkId] = useState<string | null>(null);
	const [viewOverride, setViewOverride] = useState<"tasks" | "messages" | null>(
		null,
	);
	const effectiveBulkView = viewOverride ?? bulkView;
	const selectedBulk = jobs.isError
		? undefined
		: jobs.data?.bulk.find((bulk) => bulk.id === bulkId);
	const readableBulk = selectedBulk && !selectedBulk.contentHidden;
	const bulkItems = useInfiniteQuery(
		trpc.mailAutomation.bulkItems.infiniteQueryOptions(
			{ bulkId: bulkId ?? "", limit: 50 },
			{
				enabled: open && !!readableBulk,
				getNextPageParam: (last) => last.nextCursor ?? undefined,
				refetchInterval: open && readableBulk ? 5000 : false,
			},
		),
	);
	async function refresh() {
		await Promise.all([
			queryClient.invalidateQueries({
				queryKey: trpc.mailAutomation.jobsList.pathKey(),
			}),
			queryClient.invalidateQueries({
				queryKey: trpc.mailAutomation.bulkItems.pathKey(),
			}),
			cache.mailDelivery(),
		]);
	}
	const cancel = useMutation(
		trpc.mailAutomation.cancelSchedule.mutationOptions({
			onSuccess: refresh,
			onError: (error) => toast.error(error.message),
		}),
	);
	const bulkAction = useMutation(
		trpc.mailAutomation.bulkAction.mutationOptions({
			onSuccess: refresh,
			onError: (error) => toast.error(error.message),
		}),
	);
	const statusText = (value: string) =>
		({
			PENDING: txt("等待发送", "Pending"),
			RUNNING: txt("正在提交", "Submitting"),
			SENT: txt("已发送", "Sent"),
			FAILED: txt("发送失败", "Failed"),
			REVIEW: txt("需核对结果", "Review needed"),
			CANCELED: txt("已取消", "Canceled"),
			BLOCKED: txt("权限或草稿已变更", "Blocked"),
			ACTIVE: txt("运行中", "Active"),
			PAUSED: txt("已暂停", "Paused"),
			COMPLETE: txt("已完成", "Complete"),
		})[value] ?? value;
	const date = (value: string | null) =>
		value ? new Date(value).toLocaleString(locale) : "—";
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent size="wide" scrollable>
				<DialogHeader>
					<DialogTitle>
						{txt("发送队列与追踪", "Send queue and tracking")}
					</DialogTitle>
					<DialogDescription>
						{txt(
							"取消仅作用于尚未开始提交的邮件。结果待核对的邮件需确认后再操作。",
							"You can cancel submissions that have not started. Review uncertain outcomes before taking further action.",
						)}
					</DialogDescription>
				</DialogHeader>
				<Tabs defaultValue="queue">
					<TabsList>
						<TabsTrigger value="queue">
							{txt("发送队列", "Send queue")}
						</TabsTrigger>
						<TabsTrigger value="tracking">
							{txt("追踪记录", "Tracking")}
						</TabsTrigger>
					</TabsList>
					<TabsContent value="queue">
						<MailSettingSelect
							label={txt("群发箱视图", "Bulk mailbox view")}
							value={effectiveBulkView}
							choices={[
								{ value: "tasks", label: txt("任务", "Tasks") },
								{ value: "messages", label: txt("邮件", "Messages") },
							]}
							onChange={(value) =>
								setViewOverride(value === "messages" ? "messages" : "tasks")
							}
						/>
						<MailOrganizationStack>
							{jobs.isError ? (
								<Alert variant="destructive">
									<AlertDescription>{jobs.error.message}</AlertDescription>
								</Alert>
							) : !jobs.data ? (
								<p>{txt("加载中…", "Loading…")}</p>
							) : (
								<>
									{jobs.data.jobs.some(
										(job) => !job.contentHidden && job.status === "REVIEW",
									) ||
									jobs.data.bulk.some(
										(bulk) => !bulk.contentHidden && bulk.counts.REVIEW,
									) ? (
										<MailOrganizationActions>
											<Button variant="outline" size="sm" onClick={onRecovery}>
												{txt("处理发送结果", "Review send outcomes")}
											</Button>
										</MailOrganizationActions>
									) : null}
									{(effectiveBulkView === "tasks" ? jobs.data.bulk : []).map(
										(bulk) => (
											<MailOrganizationRow
												key={bulk.id}
												actions={
													<>
														<Button
															variant="outline"
															size="sm"
															disabled={bulk.contentHidden}
															onClick={() => setBulkId(bulk.id)}
														>
															{txt("逐封结果", "Message results")}
														</Button>
														{!bulk.contentHidden && bulk.status === "ACTIVE" ? (
															<Button
																variant="outline"
																size="sm"
																disabled={bulkAction.isPending}
																onClick={() =>
																	bulkAction.mutate({
																		bulkId: bulk.id,
																		version: bulk.version,
																		action: "pause",
																	})
																}
															>
																{txt("暂停", "Pause")}
															</Button>
														) : !bulk.contentHidden &&
															bulk.status === "PAUSED" ? (
															<Button
																variant="outline"
																size="sm"
																disabled={bulkAction.isPending}
																onClick={() =>
																	bulkAction.mutate({
																		bulkId: bulk.id,
																		version: bulk.version,
																		action: "resume",
																	})
																}
															>
																{txt("继续", "Resume")}
															</Button>
														) : null}
														{["ACTIVE", "PAUSED"].includes(bulk.status) ? (
															<Button
																variant="outline"
																size="sm"
																disabled={bulkAction.isPending}
																onClick={() =>
																	bulkAction.mutate({
																		bulkId: bulk.id,
																		version: bulk.version,
																		action: "cancel",
																	})
																}
															>
																{txt("取消待发送", "Cancel pending")}
															</Button>
														) : null}
													</>
												}
											>
												<p>
													{bulk.contentHidden
														? txt(
																"源邮箱访问已撤销",
																"Source mailbox access revoked",
															)
														: bulk.subject ||
															txt(
																"无主题群发",
																"Bulk mail without a subject",
															)}{" "}
													<Badge variant="secondary">
														{statusText(bulk.status)}
													</Badge>
												</p>
												<MailOrganizationHint>
													{txt("总数", "Total")} {bulk.total} ·{" "}
													{txt("已发送", "Sent")} {bulk.counts.SENT} ·{" "}
													{txt("失败", "Failed")} {bulk.counts.FAILED} ·{" "}
													{txt("待核对", "Review")} {bulk.counts.REVIEW} ·{" "}
													{txt("间隔", "Interval")} {bulk.intervalSeconds}s
												</MailOrganizationHint>
											</MailOrganizationRow>
										),
									)}
									{jobs.data.jobs.length ? (
										jobs.data.jobs
											.filter(
												(job) =>
													effectiveBulkView === "messages" || !job.bulkId,
											)
											.map((job) => (
												<MailOrganizationRow
													key={job.id}
													actions={
														<>
															{job.canCancel ? (
																<Button
																	variant="outline"
																	size="sm"
																	disabled={cancel.isPending}
																	onClick={() =>
																		cancel.mutate({
																			jobId: job.id,
																			version: job.version,
																		})
																	}
																>
																	{txt("取消发送", "Cancel send")}
																</Button>
															) : !job.contentHidden &&
																["CANCELED", "FAILED", "BLOCKED"].includes(
																	job.status,
																) ? (
																<Button
																	variant="outline"
																	size="sm"
																	onClick={() => {
																		onOpenChange(false);
																		onOpenDraft(job.draftId);
																	}}
																>
																	{txt("打开草稿", "Open draft")}
																</Button>
															) : null}
															{!job.contentHidden && job.status === "REVIEW" ? (
																<Button
																	variant="outline"
																	size="sm"
																	onClick={onRecovery}
																>
																	{txt("核对结果", "Review outcome")}
																</Button>
															) : null}
														</>
													}
												>
													<p>
														{job.contentHidden
															? txt(
																	"源邮箱访问已撤销",
																	"Source mailbox access revoked",
																)
															: job.draft.subject ||
																txt("无主题", "No subject")}{" "}
														<Badge variant="secondary">
															{statusText(job.status)}
														</Badge>
													</p>
													<MailOrganizationHint>
														{date(job.scheduledAt)}
														{!job.contentHidden
															? ` · ${job.expectedSender} → ${job.draft.to.join(", ")}`
															: null}
													</MailOrganizationHint>
													{!job.contentHidden && job.lastError ? (
														<MailOrganizationHint>
															{job.lastError}
														</MailOrganizationHint>
													) : null}
												</MailOrganizationRow>
											))
									) : (
										<p>{txt("暂无发送任务", "No send jobs")}</p>
									)}
									{bulkId ? (
										<MailOrganizationStack>
											<MailOrganizationActions>
												<Button
													variant="ghost"
													size="sm"
													onClick={() => setBulkId(null)}
												>
													{txt("关闭逐封结果", "Close message results")}
												</Button>
											</MailOrganizationActions>
											{!readableBulk ? (
												<MailOrganizationHint>
													{txt(
														"逐封内容已不可访问",
														"Message content is no longer accessible",
													)}
												</MailOrganizationHint>
											) : bulkItems.isError ? (
												<Alert variant="destructive">
													<AlertDescription>
														{bulkItems.error.message}
													</AlertDescription>
												</Alert>
											) : !bulkItems.data ? (
												<p>{txt("加载中…", "Loading…")}</p>
											) : (
												bulkItems.data.pages
													.flatMap((page) => page.items)
													.map((job) => (
														<MailOrganizationRow key={job.id}>
															<p>
																{job.contentHidden
																	? txt(
																			"源邮箱访问已撤销",
																			"Source mailbox access revoked",
																		)
																	: job.draft.to.join(", ")}{" "}
																<Badge variant="secondary">
																	{statusText(job.status)}
																</Badge>
															</p>
															<MailOrganizationHint>
																{!job.contentHidden
																	? `${job.draft.subject} · `
																	: null}
																{date(job.scheduledAt)}
															</MailOrganizationHint>
															{!job.contentHidden && job.lastError ? (
																<MailOrganizationHint>
																	{job.lastError}
																</MailOrganizationHint>
															) : null}
														</MailOrganizationRow>
													))
											)}
											{readableBulk &&
											!bulkItems.isError &&
											bulkItems.hasNextPage ? (
												<Button
													variant="outline"
													disabled={bulkItems.isFetchingNextPage}
													onClick={() => void bulkItems.fetchNextPage()}
												>
													{txt("加载更多结果", "More results")}
												</Button>
											) : null}
										</MailOrganizationStack>
									) : null}
								</>
							)}
						</MailOrganizationStack>
					</TabsContent>
					<TabsContent value="tracking">
						<MailTrackingPanel open={open} />
					</TabsContent>
				</Tabs>
			</DialogContent>
		</Dialog>
	);
}

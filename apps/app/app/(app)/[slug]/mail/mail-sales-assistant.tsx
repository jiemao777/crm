"use client";

import { Button } from "@crm/ui/components/button";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	LoaderCircle,
	PanelRightOpen,
	Paperclip,
	Sparkles,
} from "lucide-react";
import { Fragment, useCallback, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC, useTRPCClient } from "@/lib/trpc/client";

function salesHistoryKey(messageId: string, kind: "guide" | "analysis") {
	return ["mail-sales-history", messageId, kind] as const;
}

export function MailSalesAnalysis({
	messageId,
	guide = false,
	onOpenAssistant,
}: {
	messageId: string;
	guide?: boolean;
	onOpenAssistant?: () => void;
}) {
	const trpc = useTRPC();
	const { t } = useLanguage();
	const ai = useQuery(trpc.settings.aiStatus.queryOptions());
	const aiDisabled = ai.data?.enabled === false;
	const client = useTRPCClient();
	const cache = useQueryClient();
	const kind = guide ? "guide" : "analysis";
	const key = salesHistoryKey(messageId, kind);
	const result = useQuery({
		queryKey: key,
		enabled: false,
		queryFn: () =>
			client.google.ensureSalesAnalysis.mutate({ messageId, kind }),
		retry: false,
		staleTime: 0,
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
		refetchInterval: false,
	});
	const regenerate = useMutation(
		trpc.google.ensureSalesAnalysis.mutationOptions({
			onSuccess: (data) => cache.setQueryData(key, data),
		}),
	);
	const records = result.error ? [] : (result.data?.records ?? []);
	const pending = records.some((entry) => entry.status === "pending");
	const busy = result.isFetching || regenerate.isPending;
	const title = guide ? "谈单指南" : "询盘分析";
	const error = result.error ?? regenerate.error;
	const freshId =
		result.data?.generatedId ??
		records.find((entry) => entry.status === "pending")?.id;
	const hasHistory = records.some(
		(entry) => entry.status === "succeeded" && entry.id !== freshId,
	);
	const newestId = records[0]?.id;
	const revealLatest = useCallback(
		(node: HTMLElement | null) => {
			if (newestId) node?.scrollIntoView({ block: "end" });
		},
		[newestId],
	);
	const analysisAction = (
		<Button
			variant="outline"
			size="sm"
			disabled={busy}
			onClick={() =>
				aiDisabled || error || !result.data || pending
					? void result.refetch()
					: regenerate.mutate({
							messageId,
							kind,
							requestId: crypto.randomUUID(),
						})
			}
		>
			<Sparkles />
			{aiDisabled
				? "查看历史分析"
				: pending
					? "查看分析进度"
					: !result.data && !error
						? "开始分析"
						: records[0]?.status === "failed" || error
							? "重试分析"
							: "重新生成并保存"}
		</Button>
	);
	if (onOpenAssistant) {
		const latest = records.find(
			(entry) => entry.status === "succeeded" && entry.current,
		);
		return (
			<section data-slot="lark-mail-brief" aria-label="AI 销售助手">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<h3 className="flex items-center gap-1.5 font-semibold text-[13.5px]">
						<Sparkles className="size-4" aria-hidden />
						AI 销售助手 · 邮件分析
					</h3>
					<Button
						type="button"
						className="font-semibold"
						onClick={onOpenAssistant}
					>
						<PanelRightOpen data-icon="inline-start" aria-hidden />
						{t("mail.openFullAssistant")}
					</Button>
				</div>
				{latest?.body ? (
					<p className="line-clamp-3 whitespace-pre-line break-words text-[13px]/[22px]">
						{latest.body}
					</p>
				) : null}
				{error ? (
					<p role="alert" className="text-xs text-destructive">
						{error.message}
					</p>
				) : null}
				<div className="flex flex-wrap items-center gap-2">
					{analysisAction}
					{busy || pending ? <span role="status">正在分析…</span> : null}
				</div>
			</section>
		);
	}
	return (
		<section className="space-y-4" aria-label={`${title}与历史`}>
			<details className="text-xs text-muted-foreground">
				<summary className="cursor-pointer">分析依据</summary>
				<p className="mt-2">
					分析会读取最近 20
					封往来邮件的有限正文摘录，并保存结果。刷新页面或切换邮件不会自动分析；附件内容和外部公司背调不在分析范围内。
				</p>
			</details>
			{result.data?.email ? (
				<p className="break-all text-xs text-muted-foreground">
					{result.data.email}
				</p>
			) : null}
			{records.length ? (
				<div className="space-y-4">
					{[...records].reverse().map((entry) => (
						<Fragment key={entry.id}>
							{entry.id === freshId && hasHistory ? (
								<p className="text-center text-xs text-muted-foreground">
									以上为历史信息
								</p>
							) : null}
							<section
								ref={entry.id === newestId ? revealLatest : undefined}
								data-slot="mail-sales-card"
								data-analysis-id={entry.id}
							>
								<div className="mb-3 flex items-center justify-between gap-2">
									<h4 className="flex items-center gap-2 text-sm font-semibold">
										<Sparkles className="size-4 text-primary" />
										{title}
									</h4>
									<span className="text-xs text-muted-foreground">
										{entry.current && entry.id === newestId
											? "当前版本"
											: "历史版本"}
									</span>
								</div>
								{entry.status === "succeeded" ? (
									<p className="whitespace-pre-wrap break-words text-sm leading-6">
										{entry.body}
									</p>
								) : entry.status === "pending" ? (
									<p role="status" className="flex items-center gap-2">
										<LoaderCircle className="size-4 animate-spin" />
										正在分析并保存…
									</p>
								) : (
									<p role="alert" className="text-sm text-destructive">
										{entry.error || "分析未完成，请重试。"}
									</p>
								)}
								<p className="mt-4 text-xs text-muted-foreground">
									{entry.status === "succeeded"
										? "内容由 AI 生成，已保存，请核实"
										: "分析记录"}{" "}
									·{" "}
									{new Date(
										entry.completedAt ?? entry.createdAt,
									).toLocaleString()}{" "}
									· {entry.sourceCount} 封邮件
								</p>
							</section>
						</Fragment>
					))}
				</div>
			) : null}
			{!freshId && hasHistory ? (
				<p className="text-center text-xs text-muted-foreground">
					以上为历史信息
				</p>
			) : null}
			{busy ? (
				<p
					role="status"
					className="flex items-center gap-2 text-sm text-muted-foreground"
				>
					<LoaderCircle className="size-4 animate-spin" />
					{records.length ? "正在检查／更新分析…" : "正在分析并保存…"}
				</p>
			) : null}
			{error ? (
				<p role="alert" className="text-sm text-destructive">
					{error.message}
				</p>
			) : null}
			{!result.data && !busy ? (
				<p className="text-sm text-muted-foreground">
					{aiDisabled
						? t("settings.aiOff")
						: "点击“开始分析”，根据最近的往来邮件生成询盘分析。"}
				</p>
			) : null}
			{analysisAction}
		</section>
	);
}

export function MailCorrespondence({
	email,
	onOpen,
}: {
	email: string;
	onOpen: (threadId: string, messageId: string) => void;
}) {
	const trpc = useTRPC();
	const [page, setPage] = useState(0);
	const [attachmentsOnly, setAttachmentsOnly] = useState(false);
	const query = useQuery(
		trpc.google.correspondence.queryOptions({ email, page, attachmentsOnly }),
	);
	return (
		<section className="space-y-4" aria-label="往来邮件列表">
			<div
				className="flex items-center gap-4"
				role="radiogroup"
				aria-label="往来内容"
			>
				{[false, true].map((attachments) => (
					<label key={String(attachments)} className="flex items-center gap-2">
						<input
							type="radio"
							name="correspondence-type"
							checked={attachmentsOnly === attachments}
							onChange={() => {
								setAttachmentsOnly(attachments);
								setPage(0);
							}}
						/>
						{attachments ? "附件" : "邮件"}
					</label>
				))}
			</div>
			{query.isPending ? (
				<p role="status">正在加载…</p>
			) : query.error ? (
				<div role="alert">
					<p>{query.error.message}</p>
					<Button
						variant="outline"
						size="sm"
						onClick={() => void query.refetch()}
					>
						重试
					</Button>
				</div>
			) : (
				<>
					<p className="text-muted-foreground">
						共 {query.data.total} 封{attachmentsOnly ? "含附件的" : ""}邮件
					</p>
					{query.data.messages.length ? (
						<ol className="divide-y">
							{query.data.messages.map((message) => (
								<li key={message.id}>
									<button
										type="button"
										className="w-full space-y-2 rounded px-1 py-3 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
										onClick={() => onOpen(message.threadId, message.id)}
									>
										<div className="flex justify-between gap-2">
											<strong className="truncate font-medium">
												{message.subject || "（无主题）"}
											</strong>
											<time className="shrink-0 text-muted-foreground">
												{new Date(message.sentAt).toLocaleDateString()}
											</time>
										</div>
										<p className="truncate text-muted-foreground">
											{message.fromName || message.fromEmail}
										</p>
										{attachmentsOnly ? (
											message.attachments.map((attachment) => (
												<span
													key={attachment.id}
													className="flex items-center gap-1 break-all"
												>
													<Paperclip className="size-3 shrink-0" />
													{attachment.filename}
												</span>
											))
										) : (
											<p className="line-clamp-2 text-muted-foreground">
												{message.snippet}
											</p>
										)}
									</button>
								</li>
							))}
						</ol>
					) : (
						<p className="py-8 text-center text-muted-foreground">
							暂无{attachmentsOnly ? "附件" : "往来邮件"}
						</p>
					)}
					{query.data.total > 20 ? (
						<div className="flex items-center justify-between">
							<Button
								size="sm"
								variant="ghost"
								disabled={page === 0}
								onClick={() => setPage(page - 1)}
							>
								上一页
							</Button>
							<span>
								{page + 1} / {Math.ceil(query.data.total / 20)}
							</span>
							<Button
								size="sm"
								variant="ghost"
								disabled={(page + 1) * 20 >= query.data.total}
								onClick={() => setPage(page + 1)}
							>
								查看更多
							</Button>
						</div>
					) : null}
				</>
			)}
		</section>
	);
}

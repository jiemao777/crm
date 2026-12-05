"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";

type Status = RouterOutputs["companies"]["monitorStatus"];
export type MonitorSignal = Status["signals"][number];

const evidenceSchema = z.array(
	z.object({
		id: z.string(),
		type: z.string(),
		at: z.string(),
		data: z.record(z.string(), z.unknown()),
	}),
);
const evidenceLabels: Record<string, string> = {
	name: "名称",
	description: "客户描述",
	website: "网站",
	industry: "行业",
	country: "国家/地区",
	customerType: "客户类型",
	type: "记录类型",
	subject: "主题",
	body: "内容",
	snippet: "邮件摘要",
	direction: "方向",
	stage: "商机阶段",
	productSummary: "商机摘要",
	changes: "变更内容",
	createdAt: "创建时间",
	updatedAt: "更新时间",
	occurredAt: "发生时间",
	completedAt: "完成时间",
	dueAt: "截止时间",
	expectedCloseDate: "预计成交时间",
	quotedAt: "报价时间",
	lastActivityAt: "最近活动时间",
	sentAt: "邮件时间",
};

function MonitorEvidenceRecords({ value }: { value: string }) {
	const { language } = useLanguage();
	let parsed: z.infer<typeof evidenceSchema> = [];
	try {
		parsed = evidenceSchema.parse(JSON.parse(value));
	} catch {
		return (
			<p role="alert">
				{localizeUiText(
					language,
					"依据格式异常，请刷新监控。",
					"Evidence is unavailable; refresh monitoring.",
				)}
			</p>
		);
	}
	return (
		<div className="space-y-3">
			{parsed.map((record) => (
				<article key={record.id} className="rounded-md border p-3 text-sm">
					<p className="mb-2 text-xs text-muted-foreground">
						{record.id} · {new Date(record.at).toLocaleString()}
					</p>
					<dl className="space-y-2">
						{Object.entries(record.data)
							.filter(
								([key, entry]) =>
									key !== "id" && entry !== null && entry !== "",
							)
							.map(([key, entry]) => (
								<div key={key}>
									<dt className="text-muted-foreground">
										{language === "en" ? key : (evidenceLabels[key] ?? key)}
									</dt>
									<dd className="whitespace-pre-wrap break-words">
										{typeof entry === "object"
											? JSON.stringify(entry, null, 2)
											: String(entry)}
									</dd>
								</div>
							))}
					</dl>
				</article>
			))}
		</div>
	);
}

export function CustomerMonitorStatus({ data }: { data?: Status }) {
	const { language } = useLanguage();
	const trpc = useTRPC();
	const client = useQueryClient();
	const [offline, setOffline] = useState(false);
	const refresh = useMutation(
		trpc.companies.refreshMonitor.mutationOptions({
			onSuccess: async (result) => {
				setOffline(!result.dispatched);
				await client.invalidateQueries({ queryKey: trpc.companies.pathKey() });
			},
		}),
	);
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	return (
		<Alert>
			<AlertDescription>
				<div className="flex flex-wrap items-center gap-2">
					<span>
						{data?.checkedAt
							? `${text("最近监控", "Last checked")}: ${new Date(data.checkedAt).toLocaleString(language === "en" ? "en-US" : "zh-CN")}`
							: text("尚未完成监控", "No completed monitoring run")}
					</span>
					<Button
						size="sm"
						variant="outline"
						disabled={refresh.isPending || data?.latest?.status === "RUNNING"}
						onClick={() => refresh.mutate()}
					>
						{text("刷新监控", "Refresh monitoring")}
					</Button>
				</div>
				<p>
					{text(
						"依据当前可读资料分析，结果保留 24 小时；资料或权限变化后需重新检查。",
						"Analysis uses readable records. Results expire after 24 hours or when source records or permissions change.",
					)}
				</p>
				{data?.stale && (
					<p role="status">
						{text(
							"部分结果已过期或依据变化，请刷新监控。",
							"Results expired or source records changed. Refresh monitoring.",
						)}
					</p>
				)}
				{data?.latest && ["RUNNING", "QUEUED"].includes(data.latest.status) && (
					<p role="status">
						{text("监控处理中，已检查", "Monitoring in progress; checked")}{" "}
						{data.latest.processed}
					</p>
				)}
				{offline && (
					<p role="status">
						{text(
							"Agent 当前离线，任务已保留；恢复连接后可再次刷新。",
							"Agent is offline. The request is saved; refresh after reconnecting.",
						)}
					</p>
				)}
				{data?.latest?.error && <p role="alert">{data.latest.error}</p>}
				{refresh.isError && <p role="alert">{refresh.error.message}</p>}
			</AlertDescription>
		</Alert>
	);
}

export function CustomerMonitorEvidence({
	signal,
	checkedAt,
	modelId,
}: {
	signal: MonitorSignal;
	checkedAt?: string | null;
	modelId?: string | null;
}) {
	const { language } = useLanguage();
	const trpc = useTRPC();
	const client = useQueryClient();
	const ignore = useMutation(
		trpc.companies.ignoreMonitor.mutationOptions({
			onSuccess: () =>
				client.invalidateQueries({ queryKey: trpc.companies.pathKey() }),
		}),
	);
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	return (
		<Dialog>
			<DialogTrigger asChild>
				<Button
					variant="ghost"
					size="sm"
					onClick={(event) => event.stopPropagation()}
				>
					{text("查看依据", "View evidence")}
				</Button>
			</DialogTrigger>
			<DialogContent
				surface="customer"
				size="wide"
				scrollable
				onClick={(event) => event.stopPropagation()}
			>
				<DialogHeader>
					<DialogTitle>
						{text("监控依据与建议", "Monitoring evidence and suggestions")}
					</DialogTitle>
				</DialogHeader>
				<div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
					<p>{signal.summary}</p>
					<p>{signal.reason}</p>
					<p>{signal.action}</p>
					<p className="text-xs text-muted-foreground">
						{text(
							"AI 建议需人工核实，置信度为模型自评。",
							"AI suggestions require review; confidence is self-reported by the model.",
						)}
					</p>
					<p>
						{text("置信度", "Confidence")}:{" "}
						{Math.round(signal.confidence * 100)}% ·{" "}
						{checkedAt ? new Date(checkedAt).toLocaleString() : "—"} · {modelId}
					</p>
					<MonitorEvidenceRecords value={signal.evidence} />
					<Button
						variant="outline"
						disabled={ignore.isPending || ignore.isSuccess}
						onClick={() => ignore.mutate({ id: signal.id })}
					>
						{ignore.isSuccess
							? text("已忽略", "Ignored")
							: text("忽略此结果", "Ignore this result")}
					</Button>
					{ignore.isError && <p role="alert">{ignore.error.message}</p>}
				</div>
			</DialogContent>
		</Dialog>
	);
}

"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardAction,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import {
	Ban,
	CircleAlert,
	CircleCheck,
	CircleX,
	Clock,
	Download,
	ExternalLink,
	Loader2,
	RotateCw,
} from "lucide-react";
import { useState } from "react";
import {
	formatByteSize,
	formatCompressionSummary,
	isConvertJobActive,
	isPdfConvertResult,
	type PdfConvertJob,
	type PdfConvertJobKind,
	type PdfConvertJobState,
	type PhaseThreeApi,
} from "./phase-three-client";
import { phaseThreeErrorMessageFromError } from "./phase-three-errors";

const STATUS_LABELS: Record<PdfConvertJobState, string> = {
	pending: "排队中",
	running: "转换中",
	completed: "已完成",
	failed: "失败",
	cancelled: "已取消",
};

const KIND_LABELS: Record<PdfConvertJobKind, string> = {
	exportImages: "导出图片",
	compress: "压缩 PDF",
	encrypt: "添加密码保护",
	decrypt: "移除密码",
	officeToPdf: "Office 转 PDF",
	pdfToDocx: "PDF 转 Word",
};

function statusIcon(status: PdfConvertJobState) {
	if (status === "running")
		return <Loader2 aria-hidden="true" className="animate-spin" />;
	if (status === "completed") return <CircleCheck aria-hidden="true" />;
	if (status === "failed") return <CircleX aria-hidden="true" />;
	if (status === "cancelled") return <Ban aria-hidden="true" />;
	return <Clock aria-hidden="true" />;
}

function statusBadge(status: PdfConvertJobState) {
	const variant =
		status === "failed"
			? "destructive"
			: status === "completed"
				? "default"
				: status === "cancelled"
					? "outline"
					: "secondary";
	return (
		<Badge variant={variant}>
			{statusIcon(status)}
			{STATUS_LABELS[status]}
		</Badge>
	);
}

function jobDetails(job: PdfConvertJob): string[] {
	const details: string[] = [];
	const stats = job.stats;
	if (
		job.kind === "compress" &&
		typeof stats?.originalBytes === "number" &&
		typeof stats.compressedBytes === "number"
	)
		details.push(
			formatCompressionSummary(stats.originalBytes, stats.compressedBytes),
		);
	else if (typeof stats?.savedBytes === "number" && stats.savedBytes > 0)
		details.push(`已节省 ${formatByteSize(stats.savedBytes)}`);
	if (typeof stats?.pageCount === "number" && stats.pageCount > 0)
		details.push(`共 ${stats.pageCount} 页`);
	if (typeof job.artifactBytes === "number" && job.artifactBytes > 0)
		details.push(`结果大小 ${formatByteSize(job.artifactBytes)}`);
	const fileName = job.resultFileName ?? job.artifactName;
	if (job.status === "completed" && fileName)
		details.push(`结果文件：${fileName}`);
	return details;
}

export function ConvertJobStatus({
	jobs,
	api,
	onOpenPdfFile,
	onRefresh,
	onJobChange,
}: {
	jobs: PdfConvertJob[];
	api: Pick<PhaseThreeApi, "cancelJob" | "artifactDownloadUrl">;
	onOpenPdfFile?: (fileId: string) => void;
	onRefresh?: () => void;
	onJobChange?: (job: PdfConvertJob) => void;
}) {
	const [cancellingId, setCancellingId] = useState<string | null>(null);
	const [error, setError] = useState("");
	if (!jobs.length) return null;

	async function cancel(job: PdfConvertJob) {
		setCancellingId(job.jobId);
		setError("");
		try {
			const updated = await api.cancelJob(job.jobId);
			onJobChange?.(updated);
		} catch (cause) {
			setError(phaseThreeErrorMessageFromError(cause));
		} finally {
			setCancellingId(null);
		}
	}

	return (
		<div className="flex flex-col gap-3">
			{jobs.map((job) => {
				const active = isConvertJobActive(job.status);
				const details = jobDetails(job);
				const pdfResult = isPdfConvertResult(job);
				const resultFileId = job.resultFileId;
				const downloadUrl =
					job.status === "completed" && !pdfResult
						? api.artifactDownloadUrl(job.jobId)
						: "";
				const hasFooter = active || job.status === "completed";
				return (
					<Card key={job.jobId} variant="workspace">
						<CardHeader>
							<CardTitle>{job.sourceName}</CardTitle>
							<CardDescription>{KIND_LABELS[job.kind]}</CardDescription>
							<CardAction>{statusBadge(job.status)}</CardAction>
						</CardHeader>
						{details.length > 0 || job.status === "failed" ? (
							<div className="flex flex-col gap-1">
								{details.map((detail) => (
									<p key={detail} className="text-muted-foreground">
										{detail}
									</p>
								))}
								{job.status === "failed" ? (
									<p role="alert">
										{phaseThreeErrorMessageFromError(job.errorCode)}
									</p>
								) : null}
							</div>
						) : null}
						{hasFooter ? (
							<CardFooter>
								{active ? (
									<Button
										variant="outline"
										size="sm"
										disabled={cancellingId === job.jobId}
										onClick={() => void cancel(job)}
									>
										<Ban aria-hidden="true" />
										{cancellingId === job.jobId ? "正在取消…" : "取消任务"}
									</Button>
								) : pdfResult ? (
									resultFileId && onOpenPdfFile ? (
										<Button
											size="sm"
											onClick={() => onOpenPdfFile(resultFileId)}
										>
											<ExternalLink aria-hidden="true" />
											打开新 PDF
										</Button>
									) : onRefresh ? (
										<Button variant="outline" size="sm" onClick={onRefresh}>
											<RotateCw aria-hidden="true" />
											刷新列表
										</Button>
									) : null
								) : (
									<Button asChild variant="outline" size="sm">
										<a
											href={downloadUrl}
											download={job.artifactName ?? job.resultFileName ?? true}
										>
											<Download aria-hidden="true" />
											下载结果
										</a>
									</Button>
								)}
							</CardFooter>
						) : null}
					</Card>
				);
			})}
			{error ? (
				<Alert variant="destructive">
					<CircleAlert aria-hidden="true" />
					<AlertDescription>{error}</AlertDescription>
				</Alert>
			) : null}
		</div>
	);
}

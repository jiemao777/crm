"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	SettingsActionBar,
	SettingsEmpty,
	SettingsNotice,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localeFor } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

type ExportJob = RouterOutputs["customerExportJobs"]["history"]["rows"][number];

export function CustomerExportTaskList({
	rows,
	zh,
	busy,
	canDownload,
	onCancel,
	onDownload,
}: {
	rows: ExportJob[];
	zh: boolean;
	busy: boolean;
	canDownload: boolean;
	onCancel: (id: string) => void;
	onDownload: (id: string) => void;
}) {
	const { language } = useLanguage();
	const statuses: Record<ExportJob["status"], string> = zh
		? {
				QUEUED: localizeUiText(language, "排队中"),
				RUNNING: localizeUiText(language, "执行中"),
				COMPLETED: localizeUiText(language, "已完成"),
				FAILED: localizeUiText(language, "失败"),
				CANCELED: localizeUiText(language, "已取消"),
			}
		: {
				QUEUED: "Queued",
				RUNNING: "Running",
				COMPLETED: "Completed",
				FAILED: "Failed",
				CANCELED: "Canceled",
			};
	const failures: Record<string, string> = zh
		? {
				INVALID_INPUT: localizeUiText(language, "导出配置无效"),
				ACCESS_DENIED: localizeUiText(language, "导出权限已不可用"),
				STORAGE_FAILED: localizeUiText(language, "文件存储失败"),
				EXECUTION_FAILED: localizeUiText(language, "执行失败"),
				RETRY_LIMIT: localizeUiText(language, "重试次数已耗尽"),
			}
		: {
				INVALID_INPUT: "Invalid export configuration",
				ACCESS_DENIED: "Export permissions unavailable",
				STORAGE_FAILED: "File storage failed",
				EXECUTION_FAILED: "Execution failed",
				RETRY_LIMIT: "Retry limit reached",
			};
	const date = (value: ExportJob["createdAt"]) =>
		new Date(value).toLocaleString(localeFor(language));
	return (
		<SimpleTable
			density="settings"
			columns={[
				{ header: zh ? localizeUiText(language, "任务名称") : "Task name" },
				{ header: zh ? localizeUiText(language, "导出客户数") : "Customers" },
				{ header: zh ? localizeUiText(language, "操作人") : "Operator" },
				{ header: zh ? localizeUiText(language, "导出时间") : "Export time" },
				{ header: zh ? localizeUiText(language, "任务状态") : "Status" },
				{
					header: (
						<span className="sr-only">
							{zh ? localizeUiText(language, "操作") : "Actions"}
						</span>
					),
					align: "right",
				},
			]}
		>
			{rows.length === 0 && (
				<SimpleTableRow>
					<TableCell colSpan={6}>
						<SettingsEmpty>
							{zh
								? localizeUiText(language, "暂无导出任务")
								: "No export tasks"}
						</SettingsEmpty>
					</TableCell>
				</SimpleTableRow>
			)}
			{rows.map((job) => (
				<SimpleTableRow key={job.id}>
					<TableCell>{job.name}</TableCell>
					<TableCell>{job.total}</TableCell>
					<TableCell>{job.operator}</TableCell>
					<TableCell>{date(job.completedAt ?? job.createdAt)}</TableCell>
					<TableCell>
						{statuses[job.status]}
						{job.failureCode && (
							<p>
								{failures[job.failureCode] ??
									(zh ? localizeUiText(language, "导出失败") : "Export failed")}
							</p>
						)}
					</TableCell>
					<TableCell className="text-right">
						<SettingsRowActions>
							{(job.status === "QUEUED" || job.status === "RUNNING") && (
								<Button
									variant="link"
									size="sm"
									disabled={busy}
									onClick={() => onCancel(job.id)}
								>
									{zh ? localizeUiText(language, "取消任务") : "Cancel task"}
								</Button>
							)}
							{job.status === "COMPLETED" && (
								<Button
									variant="link"
									size="sm"
									disabled={busy || !canDownload}
									onClick={() => onDownload(job.id)}
								>
									{zh ? localizeUiText(language, "下载 CSV") : "Download CSV"}
								</Button>
							)}
						</SettingsRowActions>
					</TableCell>
				</SimpleTableRow>
			))}
		</SimpleTable>
	);
}

export function CustomerExportTasks({
	section = false,
}: {
	section?: boolean;
}) {
	const { language } = useLanguage();
	const zh = language !== "en";
	const access = useAccess();
	const trpc = useTRPC();
	const client = useQueryClient();
	const allowed =
		!access.pending &&
		access.can("company", "read") &&
		access.can("company", "export");
	const [page, setPage] = useState(1);
	const [working, setWorking] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const lock = useRef(false);
	const history = useQuery({
		...trpc.customerExportJobs.history.queryOptions({ page, limit: 25 }),
		enabled: allowed,
		refetchInterval: 5000,
	});
	const capabilities = useQuery({
		...trpc.customerExportJobs.capabilities.queryOptions(),
		enabled: allowed,
		refetchInterval: 15000,
	});
	const cancel = useMutation(trpc.customerExportJobs.cancel.mutationOptions());
	const downloadAvailable =
		!capabilities.isError &&
		!capabilities.isPending &&
		capabilities.data?.storageConfigured === true;
	const action = async (jobId: string, download: boolean) => {
		if (lock.current || !allowed || (download && !downloadAvailable)) return;
		lock.current = true;
		setWorking(true);
		setError(null);
		try {
			if (download) {
				const response = await fetch(
					`/api/customer-exports/${encodeURIComponent(jobId)}/download`,
					{ credentials: "include", cache: "no-store" },
				);
				if (!response.ok)
					throw new Error(
						zh
							? localizeUiText(language, {
									parts: ["下载失败（", "），请刷新检查权限或任务状态。"],
									values: [response.status],
								})
							: `Download failed (${response.status}). Refresh permissions or task status.`,
					);
				if (
					!response.headers
						.get("content-type")
						?.toLowerCase()
						.startsWith("text/csv")
				)
					throw new Error(
						zh
							? localizeUiText(language, "下载返回格式异常，请重试。")
							: "Unexpected download format. Retry.",
					);
				const blob = await response.blob();
				const url = URL.createObjectURL(blob);
				try {
					const anchor = document.createElement("a");
					anchor.href = url;
					anchor.download = "customers.csv";
					anchor.click();
				} finally {
					setTimeout(() => URL.revokeObjectURL(url), 1000);
				}
			} else {
				await cancel.mutateAsync({ jobId });
			}
			await client.invalidateQueries({
				queryKey: trpc.customerExportJobs.pathKey(),
			});
		} catch (failure) {
			setError(
				failure instanceof Error
					? failure.message
					: zh
						? localizeUiText(language, "操作失败，请重试")
						: "Action failed. Retry.",
			);
		} finally {
			lock.current = false;
			setWorking(false);
		}
	};
	if (access.pending)
		return (
			<p>
				{zh
					? localizeUiText(language, "正在读取权限…")
					: "Loading permissions…"}
			</p>
		);
	if (!allowed)
		return (
			<Alert>
				<AlertDescription>
					{zh
						? localizeUiText(language, "需要客户读取和导出权限。")
						: "Customer read and export permissions are required."}
				</AlertDescription>
			</Alert>
		);
	return (
		<section className="flex min-w-0 flex-col gap-4">
			<SettingsActionBar
				actions={
					<Button
						variant="outline"
						disabled={history.isFetching || working}
						onClick={() => {
							void history.refetch();
							void capabilities.refetch();
						}}
					>
						{zh ? localizeUiText(language, "刷新任务") : "Refresh tasks"}
					</Button>
				}
			>
				{section ? (
					<h2>
						{zh ? localizeUiText(language, "导出任务列表") : "Export tasks"}
					</h2>
				) : (
					<h1>
						{zh ? localizeUiText(language, "客户导出") : "Customer exports"}
					</h1>
				)}
			</SettingsActionBar>
			<SettingsNotice>
				{zh
					? localizeUiText(
							language,
							"查看本人提交的导出任务。文件下载时会重新检查客户和联系人权限。",
						)
					: "View your export tasks. Customer and contact permissions are checked again on download."}
			</SettingsNotice>
			{capabilities.isError && (
				<Alert>
					<AlertDescription>{capabilities.error.message}</AlertDescription>
				</Alert>
			)}
			{capabilities.data && !capabilities.data.processingEnabled && (
				<Alert>
					<AlertDescription>
						{!capabilities.data.storageConfigured
							? zh
								? localizeUiText(
										language,
										"导出存储尚未配置，后台执行和下载不可用。",
									)
								: "Export storage is not configured. Processing and downloads are unavailable."
							: zh
								? localizeUiText(
										language,
										"后台导出已暂停，任务将保留；已完成的文件仍可下载。",
									)
								: "Export processing is paused. Tasks are retained and completed files remain downloadable."}
					</AlertDescription>
				</Alert>
			)}
			{error && (
				<Alert>
					<AlertDescription>{error}</AlertDescription>
				</Alert>
			)}
			{history.isPending ? (
				<p>
					{zh ? localizeUiText(language, "正在读取任务…") : "Loading tasks…"}
				</p>
			) : history.isError ? (
				<Alert>
					<AlertDescription>{history.error.message}</AlertDescription>
				</Alert>
			) : (
				<>
					<CustomerExportTaskList
						rows={history.data.rows}
						zh={zh}
						busy={working}
						canDownload={downloadAvailable}
						onCancel={(id) => void action(id, false)}
						onDownload={(id) => void action(id, true)}
					/>
					<SettingsActionBar
						actions={
							<>
								<Button
									variant="outline"
									disabled={working || history.isFetching || page === 1}
									onClick={() => setPage(page - 1)}
								>
									{zh ? localizeUiText(language, "上一页") : "Previous"}
								</Button>
								<Button
									variant="outline"
									disabled={
										working ||
										history.isFetching ||
										page * 25 >= history.data.total
									}
									onClick={() => setPage(page + 1)}
								>
									{zh ? localizeUiText(language, "下一页") : "Next"}
								</Button>
							</>
						}
					>
						<p className="text-muted-foreground">
							{zh
								? localizeUiText(language, {
										parts: ["共 ", " 个任务，第 ", " 页"],
										values: [history.data.total, page],
									})
								: `${history.data.total} tasks, page ${page}`}
						</p>
					</SettingsActionBar>
				</>
			)}
		</section>
	);
}

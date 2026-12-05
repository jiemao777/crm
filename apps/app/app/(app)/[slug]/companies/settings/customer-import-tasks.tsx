"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	SettingsActionBar,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { useCustomerDuplicateConfirmation } from "@/components/crm/customer-duplicate-confirmation";
import { useLanguage } from "@/lib/i18n";
import { type Language, localeFor } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { CustomerImportRecovery } from "./customer-import-recovery";

function statusLabel(status: string, language: Language) {
	const labels: Record<string, string> = {
		READY: "待执行",
		RUNNING: "执行中",
		COMPLETED: "已完成",
		PARTIAL: "部分成功",
		FAILED: "失败",
		CANCELED: "已取消",
		PENDING: "待处理",
		IMPORTED: "已导入",
	};
	return language !== "en"
		? localizeUiText(language, labels[status] ?? status)
		: status;
}

export function CustomerImportTasks({
	jobId,
	select,
}: {
	jobId: string | null;
	select: (id: string) => void;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [page, setPage] = useState(1);
	const history = useQuery(
		trpc.customerImport.history.queryOptions({ page, pageSize: 20 }),
	);
	return (
		<>
			<SettingsActionBar>
				<h3 className="font-semibold">
					{zh ? localizeUiText(language, "导入历史") : "Import history"}
				</h3>
			</SettingsActionBar>
			{history.isPending ? (
				<p>{zh ? localizeUiText(language, "正在读取…") : "Loading…"}</p>
			) : history.isError ? (
				<Alert>
					<AlertDescription>{history.error.message}</AlertDescription>
					<Button variant="outline" onClick={() => history.refetch()}>
						{zh ? localizeUiText(language, "重试") : "Retry"}
					</Button>
				</Alert>
			) : (
				<>
					<SimpleTable
						density="settings"
						columns={[
							{ header: zh ? localizeUiText(language, "创建时间") : "Created" },
							{ header: zh ? localizeUiText(language, "状态") : "Status" },
							{ header: zh ? localizeUiText(language, "记录数") : "Records" },
							{
								align: "right",
								header: zh ? localizeUiText(language, "操作") : "Actions",
							},
						]}
					>
						{history.data.rows.map((job) => (
							<SimpleTableRow key={job.id}>
								<TableCell>
									{new Date(job.createdAt).toLocaleString(localeFor(language))}
								</TableCell>
								<TableCell>{statusLabel(job.status, language)}</TableCell>
								<TableCell>{job._count.rows}</TableCell>
								<TableCell className="text-right">
									<SettingsRowActions>
										<Button
											variant="link"
											size="sm"
											onClick={() => select(job.id)}
										>
											{zh ? localizeUiText(language, "查看任务") : "View task"}
										</Button>
									</SettingsRowActions>
								</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
					<SettingsActionBar
						actions={
							<>
								<Button
									variant="outline"
									disabled={page === 1}
									onClick={() => setPage(page - 1)}
								>
									{zh ? localizeUiText(language, "上一页") : "Previous"}
								</Button>
								<Button
									variant="outline"
									disabled={page * 20 >= history.data.total}
									onClick={() => setPage(page + 1)}
								>
									{zh ? localizeUiText(language, "下一页") : "Next"}
								</Button>
							</>
						}
					/>
				</>
			)}
			{jobId && <ImportTask key={jobId} jobId={jobId} />}
		</>
	);
}

function ImportTask({ jobId }: { jobId: string }) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const [running, setRunning] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [progress, setProgress] = useState<
		RouterOutputs["customerImport"]["run"] | null
	>(null);
	const canceled = useRef(false);
	const executing = useRef(false);
	const alive = useRef(false);
	const taskRef = useCallback((node: HTMLElement | null) => {
		alive.current = node !== null;
	}, []);
	const job = useQuery({
		...trpc.customerImport.job.queryOptions({ jobId }),
		refetchInterval: running ? 2000 : 15000,
	});
	const run = useMutation(trpc.customerImport.run.mutationOptions());
	const cancel = useMutation(trpc.customerImport.cancel.mutationOptions());
	const duplicate = useCustomerDuplicateConfirmation<{
		jobId: string;
		rowId: string;
	}>((input, confirmation) => {
		if (input.jobId === jobId && alive.current && !canceled.current)
			void execute({ rowId: input.rowId, confirmation });
	});
	const refresh = () =>
		Promise.all([
			client.invalidateQueries({ queryKey: trpc.customerImport.pathKey() }),
			client.invalidateQueries({ queryKey: trpc.companies.pathKey() }),
			client.invalidateQueries({ queryKey: trpc.contacts.pathKey() }),
		]);
	const execute = async (
		confirmation?: RouterInputs["customerImport"]["run"]["duplicateConfirmation"],
	) => {
		if (executing.current) return;
		if (job.data?.organizationSnapshotIssue) {
			duplicate.clear();
			setError(job.data.organizationSnapshotIssue);
			return;
		}
		executing.current = true;
		canceled.current = false;
		setRunning(true);
		setError(null);
		try {
			for (
				let batch = 0;
				batch < 80 && !canceled.current && alive.current;
				batch += 1
			) {
				const result = await run.mutateAsync({
					jobId,
					duplicateConfirmation: batch === 0 ? confirmation : undefined,
				});
				setProgress(result);
				await refresh();
				if (!result.pending && !result.eventsPending) break;
				if (batch === 79)
					setError(
						zh
							? localizeUiText(language, "仍有待处理记录，请继续执行任务。")
							: "Records remain. Resume the task to continue.",
					);
			}
		} catch (failure) {
			if (!canceled.current && alive.current) {
				const data =
					typeof failure === "object" && failure !== null && "data" in failure
						? failure.data
						: null;
				const rowId =
					typeof data === "object" && data !== null && "importRowId" in data
						? data.importRowId
						: null;
				if (
					typeof rowId !== "string" ||
					!duplicate.handle(failure, { jobId, rowId })
				)
					setError(
						failure instanceof Error ? failure.message : String(failure),
					);
				await refresh();
			}
		} finally {
			executing.current = false;
			setRunning(false);
		}
	};
	const stop = async () => {
		canceled.current = true;
		duplicate.clear();
		setError(null);
		try {
			await cancel.mutateAsync({ jobId });
			await refresh();
		} catch (failure) {
			canceled.current = false;
			setError(failure instanceof Error ? failure.message : String(failure));
		}
	};
	const download = async () => {
		setError(null);
		try {
			const report = await client.fetchQuery(
				trpc.customerImport.errors.queryOptions({ jobId }),
			);
			const url = URL.createObjectURL(
				new Blob([report.csv], { type: "text/csv;charset=utf-8" }),
			);
			const anchor = document.createElement("a");
			anchor.href = url;
			anchor.download = report.filename;
			document.body.append(anchor);
			anchor.click();
			anchor.remove();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
		}
	};
	if (job.isPending)
		return (
			<p>{zh ? localizeUiText(language, "正在读取任务…") : "Loading task…"}</p>
		);
	if (job.isError)
		return (
			<Alert>
				<AlertDescription>{job.error.message}</AlertDescription>
				<Button variant="outline" onClick={() => job.refetch()}>
					{zh ? localizeUiText(language, "重试") : "Retry"}
				</Button>
			</Alert>
		);
	const pending = job.data.rows.filter(
		(row) => row.status === "PENDING",
	).length;
	const imported = job.data.rows.filter(
		(row) => row.status === "IMPORTED",
	).length;
	const failed = job.data.rows.filter((row) => row.status === "FAILED").length;
	return (
		<section ref={taskRef}>
			<h3>{zh ? localizeUiText(language, "当前任务") : "Selected task"}</h3>
			<p>
				{statusLabel(job.data.status, language)} ·{" "}
				{zh
					? localizeUiText(language, {
							parts: ["已导入 ", "，待处理 ", "，错误 ", ""],
							values: [imported, pending, failed],
						})
					: `${imported} imported, ${pending} pending, ${failed} failed`}
			</p>
			{progress && progress.eventsPending > 0 && (
				<p>
					{zh
						? localizeUiText(language, {
								parts: ["待投递事件：", ""],
								values: [progress.eventsPending],
							})
						: `${progress.eventsPending} events pending`}
				</p>
			)}
			{error && (
				<Alert>
					<AlertDescription>{error}</AlertDescription>
				</Alert>
			)}
			{job.data.organizationSnapshotIssue && (
				<Alert>
					<AlertDescription>
						{job.data.organizationSnapshotIssue}
						<p>
							{zh
								? localizeUiText(
										language,
										"请重新预览剩余记录，选择当前公海组并核对联系人归属，确认后继续执行本任务。",
									)
								: "Preview remaining records, select the current pool group and check contact links, then resume this task."}
						</p>
					</AlertDescription>
				</Alert>
			)}
			{pending > 0 && (
				<CustomerImportRecovery
					job={job.data}
					disabled={running || cancel.isPending}
					onSaved={async () => {
						duplicate.clear();
						canceled.current = false;
						setError(null);
						setProgress(null);
						await refresh();
					}}
				/>
			)}
			<Button
				disabled={
					running ||
					cancel.isPending ||
					job.data.status === "CANCELED" ||
					!!job.data.organizationSnapshotIssue
				}
				onClick={() => void execute()}
			>
				{zh
					? localizeUiText(language, "执行／继续导入")
					: "Run / resume import"}
			</Button>
			<Button
				variant="outline"
				disabled={
					cancel.isPending || !["READY", "RUNNING"].includes(job.data.status)
				}
				onClick={stop}
			>
				{zh
					? localizeUiText(language, "取消后续导入")
					: "Cancel remaining import"}
			</Button>
			<Button
				variant="outline"
				disabled={running || failed === 0}
				onClick={download}
			>
				{zh
					? localizeUiText(language, "下载错误报告")
					: "Download error report"}
			</Button>
			<SimpleTable
				density="settings"
				columns={[
					{ header: zh ? localizeUiText(language, "记录号") : "Record" },
					{ header: zh ? localizeUiText(language, "状态") : "Status" },
					{ header: zh ? localizeUiText(language, "错误") : "Errors" },
				]}
			>
				{job.data.rows.map((row) => (
					<SimpleTableRow key={row.id}>
						<TableCell>{row.recordNumber}</TableCell>
						<TableCell>{statusLabel(row.status, language)}</TableCell>
						<TableCell>{row.errors.join("; ")}</TableCell>
					</SimpleTableRow>
				))}
			</SimpleTable>
			{duplicate.dialog}
		</section>
	);
}

"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { SettingsActionBar } from "@crm/ui/components/settings-page";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import {
	clearCustomerExportRequest,
	prepareCustomerExportRequest,
} from "@/lib/customer-export-request";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import {
	type CustomerExportColumn,
	CustomerExportOptions,
} from "./customer-export-options";

export function CustomerFilteredExport({
	appearance,
	filters,
	disabled,
	onPendingChange,
}: {
	appearance?: "settings";
	filters: RouterInputs["customerExportJobs"]["previewFiltered"]["filters"];
	disabled: boolean;
	onPendingChange: (pending: boolean) => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const access = useAccess();
	const { language } = useLanguage();
	const lock = useRef(false);
	const [message, setMessage] = useState<string | null>(null);
	const allowed =
		!access.pending &&
		access.can("company", "read") &&
		access.can("company", "export");
	const preview = useQuery({
		...trpc.customerExportJobs.previewFiltered.queryOptions({ filters }),
		enabled: allowed,
	});
	const capabilities = useQuery({
		...trpc.customerExportJobs.capabilities.queryOptions(),
		enabled: allowed,
		refetchInterval: 15000,
	});
	const start = useMutation(
		trpc.customerExportJobs.startFiltered.mutationOptions(),
	);
	const submit = async (columns: CustomerExportColumn[]) => {
		if (
			lock.current ||
			disabled ||
			!allowed ||
			!access.permission?.userId ||
			!preview.data?.count
		)
			return false;
		lock.current = true;
		onPendingChange(true);
		setMessage(null);
		try {
			const capacity = await client.fetchQuery({
				...trpc.customerExportJobs.capabilities.queryOptions(),
				staleTime: 0,
			});
			if (!capacity.processingEnabled)
				throw new Error(
					language !== "en"
						? localizeUiText(language, "后台导出未配置或已暂停")
						: "Background exports unavailable or paused",
				);
			const selection = {
				filters,
				expectedCount: preview.data.count,
				columns,
				language: language === "en" ? ("en" as const) : ("zh" as const),
			};
			const request = await prepareCustomerExportRequest(
				access.permission.userId,
				selection,
			);
			try {
				await start.mutateAsync({ ...selection, ...request });
			} catch (error) {
				if (
					typeof error === "object" &&
					error !== null &&
					"data" in error &&
					typeof error.data === "object" &&
					error.data !== null &&
					"code" in error.data &&
					error.data.code === "CONFLICT"
				) {
					await clearCustomerExportRequest(
						access.permission.userId,
						selection,
						request.requestId,
					);
					await client.invalidateQueries({
						queryKey: trpc.customerExportJobs.previewFiltered.pathKey(),
					});
				}
				throw error;
			}
			setMessage(
				language !== "en"
					? localizeUiText(language, "筛选导出任务已提交，可到客户导出页查看。")
					: "Export submitted. View it in Customer exports.",
			);
			try {
				await clearCustomerExportRequest(
					access.permission.userId,
					selection,
					request.requestId,
				);
				await client.invalidateQueries({
					queryKey: trpc.customerExportJobs.pathKey(),
				});
			} catch {
				setMessage(
					language !== "en"
						? localizeUiText(
								language,
								"任务已提交，本地确认更新失败，请到客户导出页查看。",
							)
						: "Task submitted; local confirmation failed. Check Customer exports.",
				);
			}
			return true;
		} finally {
			lock.current = false;
			onPendingChange(false);
		}
	};
	if (!allowed) return null;
	const summary = (
		<p>
			{language !== "en"
				? localizeUiText(language, "导出当前筛选范围")
				: "Export current filters"}
			：{preview.data?.count ?? "—"}
		</p>
	);
	const options = (
		<CustomerExportOptions
			appearance={appearance}
			customFields={capabilities.data?.customFields}
			mode="queued"
			target="filtered"
			count={preview.data?.count ?? 0}
			canExportContacts={
				access.can("contact", "read") && access.can("contact", "export")
			}
			disabled={
				disabled ||
				start.isPending ||
				preview.isFetching ||
				preview.isError ||
				!preview.data?.count ||
				preview.data.count > 100000 ||
				capabilities.data?.processingEnabled !== true ||
				capabilities.isError
			}
			onDownload={submit}
		/>
	);
	return (
		<>
			{appearance === "settings" ? (
				<SettingsActionBar actions={options}>{summary}</SettingsActionBar>
			) : (
				<>
					{summary}
					{options}
				</>
			)}
			{preview.isError && <p role="alert">{preview.error.message}</p>}
			{capabilities.data?.processingEnabled === false && (
				<p role="status" className="text-muted-foreground text-sm">
					{localizeUiText(
						language,
						"当前环境未启用后台导出。",
						"Background export is disabled in this environment.",
					)}
				</p>
			)}
			{message && (
				<Alert>
					<AlertDescription>{message}</AlertDescription>
				</Alert>
			)}
		</>
	);
}

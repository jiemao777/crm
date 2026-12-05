"use client";

import { Button } from "@crm/ui/components/button";
import { CustomerSummary } from "@crm/ui/components/customer-workspace";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess, useRecordAccess } from "@/lib/use-access";
import { CustomerScheduleDetail } from "./customer-schedule-detail";

export function CustomerScheduleHistory({ companyId }: { companyId: string }) {
	const { language } = useLanguage();
	const zh = language === "zh";
	const trpc = useTRPC();
	const access = useAccess();
	const recordAccess = useRecordAccess("company", companyId);
	const [status, setStatus] = useState<"ALL" | "COMPLETED" | "CANCELED">("ALL");
	const [cursors, setCursors] = useState<(string | null)[]>([null]);
	const readable = access.can("company", "read") && recordAccess.can("read");
	const { queryKey, queryFn } = trpc.companies.scheduleHistory.queryOptions({
		companyId,
		status,
		cursor: cursors.at(-1) ?? null,
		pageSize: 10,
	});
	const query = useQuery({
		queryKey: [...queryKey, JSON.stringify(access.permission)],
		queryFn: (context) => {
			if (typeof queryFn !== "function")
				throw new Error("Schedule history query is unavailable");
			return queryFn({ ...context, queryKey });
		},
		enabled: readable,
		staleTime: 0,
		retry: false,
	});
	const data =
		readable && !query.isError && !query.isFetching ? query.data : undefined;
	return (
		<CustomerSummary
			title={`${zh ? "日程记录" : "Schedule records"}${data ? ` (${data.total})` : ""}`}
			fields={(data?.rows ?? []).map((row) => ({
				id: row.id,
				label: row.title,
				value: row.completedAt
					? zh
						? "已完成"
						: "Completed"
					: row.canceledAt
						? zh
							? "已取消"
							: "Cancelled"
						: zh
							? "已安排"
							: "Scheduled",
			}))}
		>
			{(["ALL", "COMPLETED", "CANCELED"] as const).map((value) => (
				<Button
					key={value}
					variant={status === value ? "secondary" : "outline"}
					aria-pressed={status === value}
					onClick={() => {
						setStatus(value);
						setCursors([null]);
					}}
				>
					{value === "ALL"
						? zh
							? "全部"
							: "All"
						: value === "COMPLETED"
							? zh
								? "已完成"
								: "Completed"
							: zh
								? "已取消"
								: "Cancelled"}
				</Button>
			))}
			{!readable ? (
				<p role="status">
					{access.can("company", "read") ? recordAccess.reason : access.reason}
				</p>
			) : query.isError ? (
				<>
					<p role="alert">
						{zh ? "日程记录读取失败" : "Could not load schedule records"}
					</p>
					<Button onClick={() => void query.refetch()}>
						{zh ? "重试" : "Retry"}
					</Button>
				</>
			) : query.isFetching ? (
				<p role="status">{zh ? "加载中…" : "Loading…"}</p>
			) : null}
			{data?.rows.map((row) => (
				<CustomerScheduleDetail
					key={row.id}
					companyId={companyId}
					scheduleId={row.id}
					title={row.title}
				/>
			))}
			{data?.total === 0 && (
				<p>{zh ? "暂无日程记录" : "No schedule records"}</p>
			)}
			<Button
				disabled={!readable || query.isFetching || cursors.length === 1}
				onClick={() => setCursors((value) => value.slice(0, -1))}
			>
				{zh ? "上一页" : "Previous"}
			</Button>
			<Button
				disabled={!readable || query.isFetching || !data?.nextCursor}
				onClick={() => {
					if (data?.nextCursor)
						setCursors((value) => [...value, data.nextCursor]);
				}}
			>
				{zh ? "下一页" : "Next"}
			</Button>
		</CustomerSummary>
	);
}

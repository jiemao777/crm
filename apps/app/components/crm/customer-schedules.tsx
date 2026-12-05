"use client";

import { Button } from "@crm/ui/components/button";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess, useRecordAccess } from "@/lib/use-access";
import { CustomerScheduleCreate } from "./customer-schedule-create";
import { CustomerScheduleDetail } from "./customer-schedule-detail";
import { CustomerScheduleHistory } from "./customer-schedule-history";
import { CustomerScheduleSummary } from "./customer-schedule-summary";

export function CustomerSchedules({
	companyId,
	companyName,
}: {
	companyId: string;
	companyName?: string;
}) {
	const { language, locale } = useLanguage();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const access = useAccess();
	const recordAccess = useRecordAccess("company", companyId);
	const readable = access.can("company", "read") && recordAccess.can("read");
	const [showHistory, setShowHistory] = useState(false);
	const [creating, setCreating] = useState(false);
	const canCreate =
		access.can("followup", "create") && Boolean(access.permission);
	const [selectedSchedule, setSelectedSchedule] = useState<{
		id: string;
		title: string;
	} | null>(null);
	const [cursors, setCursors] = useState<
		RouterInputs["companies"]["schedules"]["cursor"][]
	>([null]);
	const cursor = cursors.at(-1) ?? null;
	const { queryKey, queryFn } = trpc.companies.schedules.queryOptions({
		companyId,
		cursor,
		pageSize: 5,
	});
	const schedules = useQuery({
		queryKey: [...queryKey, JSON.stringify(access.permission)],
		queryFn: (context) => {
			if (typeof queryFn !== "function")
				throw new Error("Schedule query is unavailable");
			return queryFn({ ...context, queryKey });
		},
		enabled: readable,
		staleTime: 0,
		retry: false,
	});
	const data =
		!readable || schedules.isError || schedules.isFetching
			? undefined
			: schedules.data;
	const rows = data?.rows ?? [];
	return (
		<CustomerScheduleSummary
			title={`${text("计划日程", "Planned schedules")}${data ? ` (${data.total})` : ""}`}
			rows={rows}
			language={language}
			locale={locale}
			onOpen={setSelectedSchedule}
			text={text}
			action={
				<>
					<Button
						variant="link"
						size="sm"
						aria-expanded={showHistory}
						onClick={() => setShowHistory(!showHistory)}
					>
						{text("日程记录", "Schedule records")}
					</Button>
					{canCreate ? (
						<Button variant="link" size="sm" onClick={() => setCreating(true)}>
							{text("添加日程", "Add schedule")}
						</Button>
					) : null}
				</>
			}
		>
			{showHistory && (
				<CustomerScheduleHistory key={companyId} companyId={companyId} />
			)}
			<CustomerScheduleCreate
				companyId={companyId}
				companyName={companyName}
				open={creating}
				onOpenChange={setCreating}
				onCreated={() => setCursors([null])}
			/>
			{readable && selectedSchedule && (
				<CustomerScheduleDetail
					key={`${companyId}:${selectedSchedule.id}`}
					companyId={companyId}
					scheduleId={selectedSchedule.id}
					title={selectedSchedule.title}
					open
					onOpenChange={(open) => {
						if (!open) setSelectedSchedule(null);
					}}
				/>
			)}
			{!readable ? (
				<p role="status">
					{access.can("company", "read") ? recordAccess.reason : access.reason}
				</p>
			) : schedules.isPending ? (
				<p>{text("加载中…", "Loading…")}</p>
			) : schedules.isError ? (
				<div className="flex flex-wrap items-center gap-2">
					<p>{text("日程加载失败", "Could not load schedules")}</p>
					<Button
						variant="outline"
						size="sm"
						onClick={() => void schedules.refetch()}
					>
						{text("重试", "Retry")}
					</Button>
				</div>
			) : data?.total === 0 ? (
				<p className="text-muted-foreground">
					{text("暂无计划日程", "No planned schedules")}
				</p>
			) : null}
			{data && (cursors.length > 1 || data.nextCursor) ? (
				<div className="flex items-center justify-end gap-2">
					<Button
						variant="outline"
						size="sm"
						disabled={cursors.length === 1 || schedules.isFetching}
						onClick={() => setCursors((value) => value.slice(0, -1))}
					>
						{text("上一页", "Previous")}
					</Button>
					<Button
						variant="outline"
						size="sm"
						disabled={!data.nextCursor || schedules.isFetching}
						onClick={() => {
							if (data.nextCursor)
								setCursors((value) => [...value, data.nextCursor]);
						}}
					>
						{text("下一页", "Next")}
					</Button>
				</div>
			) : null}
		</CustomerScheduleSummary>
	);
}

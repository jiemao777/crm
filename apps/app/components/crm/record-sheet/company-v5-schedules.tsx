"use client";

import Checkmark from "@carbon/icons-react/es/Checkmark";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { CustomerSummaryAction } from "@crm/ui/components/customer-workspace";
import { Icon } from "@crm/ui/components/icon";
import { Spinner } from "@crm/ui/components/spinner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { type ReactNode, useRef, useState } from "react";
import { toast } from "sonner";
import { CustomerScheduleCreate } from "@/components/crm/customer-schedule-create";
import { CustomerScheduleDetail } from "@/components/crm/customer-schedule-detail";
import { CustomerScheduleHistory } from "@/components/crm/customer-schedule-history";
import { computeFollowUpRhythm } from "@/lib/customer-detail-v5-helpers";
import { useLanguage } from "@/lib/i18n";
import { scheduleRangeLabel } from "@/lib/schedule-range";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess, useRecordAccess } from "@/lib/use-access";

type ScheduleRow = RouterOutputs["companies"]["schedules"]["rows"][number];

export function CompanyV5Schedules({
	companyId,
	companyName,
	createdAt,
	lastActivityAt,
}: {
	companyId: string;
	companyName?: string;
	createdAt: string | Date;
	lastActivityAt?: string | Date | null;
}) {
	const { language, locale } = useLanguage();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const cache = useCrmCache();
	const access = useAccess();
	const recordAccess = useRecordAccess("company", companyId);
	const readable = access.can("company", "read") && recordAccess.can("read");
	const canCreate =
		access.can("followup", "create") && Boolean(access.permission);
	const canComplete =
		access.can("followup", "update") &&
		access.can("company", "read") &&
		recordAccess.can("read");
	const rhythm = computeFollowUpRhythm(createdAt, lastActivityAt);
	const [showHistory, setShowHistory] = useState(false);
	const [creating, setCreating] = useState(false);
	const [expanded, setExpanded] = useState(false);
	const [selectedSchedule, setSelectedSchedule] = useState<{
		id: string;
		title: string;
	} | null>(null);
	const [completingId, setCompletingId] = useState<string | null>(null);
	const completeLock = useRef(false);
	const quickLock = useRef(false);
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
	const visibleRows = expanded ? rows : rows.slice(0, 3);
	const title = `${text("计划日程", "Planned schedules")}${data ? ` (${data.total})` : ""}`;
	const complete = useMutation({
		...trpc.companies.completeSchedule.mutationOptions(),
		retry: false,
	});
	const quickCreate = useMutation({
		...trpc.companies.createSchedule.mutationOptions(),
		retry: false,
	});

	function scheduleTitle(row: ScheduleRow) {
		return row.title ?? text("未命名日程", "Untitled schedule");
	}

	function openSchedule(row: ScheduleRow) {
		setSelectedSchedule({ id: row.id, title: scheduleTitle(row) });
	}

	async function completeRow(row: ScheduleRow) {
		if (!canComplete || completeLock.current) return;
		completeLock.current = true;
		setCompletingId(row.id);
		try {
			const detail = await queryClient.fetchQuery({
				...trpc.companies.scheduleDetail.queryOptions({
					companyId,
					scheduleId: row.id,
				}),
				staleTime: 0,
			});
			if (!detail.canComplete || detail.recurrence) {
				openSchedule(row);
				return;
			}
			await complete.mutateAsync({
				companyId,
				scheduleId: row.id,
				version: detail.version,
			});
			await cache.activity();
		} catch (reason) {
			toast.error(
				reason instanceof Error
					? reason.message
					: text("完成日程失败，请重试", "Could not complete the schedule"),
			);
			if (
				reason instanceof TRPCClientError &&
				reason.data?.code === "CONFLICT"
			)
				openSchedule(row);
		} finally {
			completeLock.current = false;
			setCompletingId(null);
		}
	}

	async function addQuickSchedule(offsetDays: number, titlePrefix: string) {
		const userId = access.permission?.userId;
		if (!canCreate || !userId || quickLock.current) return;
		quickLock.current = true;
		try {
			await quickCreate.mutateAsync({
				companyId,
				requestId: crypto.randomUUID(),
				title: companyName
					? `${titlePrefix}${text("：", ": ")}${companyName}`
					: titlePrefix,
				description: null,
				recurrence: null,
				reminders: [],
				documentIds: [],
				startsAt: allDayStart(offsetDays),
				endsAt: allDayStart(offsetDays + 1),
				isAllDay: true,
				timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
				participantIds: [userId],
			});
			setCursors([null]);
			await cache.activity();
		} catch (reason) {
			toast.error(
				reason instanceof Error
					? reason.message
					: text("创建日程失败，请重试", "Could not create the schedule"),
			);
		} finally {
			quickLock.current = false;
		}
	}

	return (
		<ScheduleCard
			title={title}
			rhythm={rhythm}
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
				<div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed p-3">
					<p className="text-muted-foreground text-sm">
						{text(
							"暂无计划日程，建议设定下一次跟进提醒。",
							"No planned schedules. Set the next follow-up reminder.",
						)}
					</p>
					{canCreate ? (
						<div className="flex flex-wrap items-center gap-1.5">
							<Button
								variant="outline"
								size="xs"
								disabled={quickCreate.isPending}
								onClick={() =>
									void addQuickSchedule(
										1,
										text("联系客户", "Contact customer"),
									)
								}
							>
								{text("+ 明天联系", "+ Contact tomorrow")}
							</Button>
							<Button
								variant="outline"
								size="xs"
								disabled={quickCreate.isPending}
								onClick={() =>
									void addQuickSchedule(
										3,
										text("回访客户", "Follow up with customer"),
									)
								}
							>
								{text("+ 3天后回访", "+ Follow up in 3 days")}
							</Button>
						</div>
					) : null}
				</div>
			) : null}
			{visibleRows.length ? (
				<ul className="flex flex-col gap-2">
					{visibleRows.map((row) => {
						const label = scheduleTitle(row);
						const range = scheduleRangeLabel(row, {
							locale,
							language,
							now: new Date(),
						});
						const native = row.source === "NATIVE";
						return (
							<li
								key={`${row.source}:${row.id}`}
								className="flex min-w-0 items-center gap-2 rounded-md border bg-muted/30 px-3 py-2"
							>
								{native && canComplete ? (
									<Button
										variant="ghost"
										size="icon-xs"
										disabled={completingId === row.id}
										aria-busy={completingId === row.id}
										aria-label={`${text("完成日程：", "Complete schedule: ")}${label}`}
										title={text("标记完成", "Mark complete")}
										onClick={() => void completeRow(row)}
									>
										{completingId === row.id ? (
											<Spinner />
										) : (
											<Icon icon={Checkmark} />
										)}
									</Button>
								) : (
									<span aria-hidden className="size-6 shrink-0" />
								)}
								<div className="flex min-w-0 flex-1 flex-col gap-0.5">
									<span className="min-w-0 break-words font-medium text-sm">
										{native ? (
											<CustomerSummaryAction
												aria-label={`${text("查看日程：", "View schedule: ")}${label}`}
												onClick={() => openSchedule(row)}
											>
												{label}
											</CustomerSummaryAction>
										) : (
											label
										)}
									</span>
									<span className="text-muted-foreground text-xs">
										{range}
									</span>
								</div>
								{native ? (
									<Button
										variant="link"
										size="sm"
										onClick={() => openSchedule(row)}
									>
										{text("详情", "Details")}
									</Button>
								) : null}
							</li>
						);
					})}
				</ul>
			) : null}
			{rows.length > 3 ? (
				<Button
					variant="link"
					size="sm"
					className="self-start"
					aria-expanded={expanded}
					onClick={() => setExpanded(!expanded)}
				>
					{expanded
						? text("收起", "Show less")
						: text(`展开全部 ${rows.length} 条`, `Show all ${rows.length}`)}
				</Button>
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
		</ScheduleCard>
	);
}

function ScheduleCard({
	title,
	rhythm,
	action,
	children,
}: {
	title: string;
	rhythm: { tone: "active" | "warning"; label: string };
	action: ReactNode;
	children: ReactNode;
}) {
	return (
		<section className="flex flex-col gap-3 p-4">
			<div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
				<div className="flex min-w-0 flex-wrap items-center gap-2">
					<h3 className="min-w-0 font-semibold text-base">{title}</h3>
					<Badge variant="outline" className="gap-1.5 font-normal">
						<span
							aria-hidden
							className={
								rhythm.tone === "warning"
									? "size-1.5 shrink-0 rounded-full bg-warning"
									: "size-1.5 shrink-0 rounded-full bg-success"
							}
						/>
						{rhythm.label}
					</Badge>
				</div>
				<div className="flex shrink-0 items-center gap-1">{action}</div>
			</div>
			{children}
		</section>
	);
}

function allDayStart(offsetDays: number): string {
	const date = new Date();
	date.setHours(12, 0, 0, 0);
	date.setDate(date.getDate() + offsetDays);
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T00:00:00Z`;
}

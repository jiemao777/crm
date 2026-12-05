"use client";

import { Button } from "@crm/ui/components/button";
import { CustomerSummary } from "@crm/ui/components/customer-workspace";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useRecordAccess } from "@/lib/use-access";
import { CustomerScheduleComplete } from "./customer-schedule-complete";
import { CustomerScheduleEdit } from "./customer-schedule-create";
import { CustomerScheduleOccurrences } from "./customer-schedule-occurrences";

export function CustomerScheduleDetail({
	companyId,
	scheduleId,
	title,
	open: controlledOpen,
	onOpenChange,
}: {
	companyId: string;
	scheduleId: string;
	title: string;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
}) {
	const [localOpen, setLocalOpen] = useState(false);
	const open = controlledOpen ?? localOpen;
	const setOpen = (value: boolean) => {
		setLocalOpen(value);
		onOpenChange?.(value);
	};
	const recordAccess = useRecordAccess("company", companyId, open);
	const [editing, setEditing] = useState<
		RouterOutputs["companies"]["scheduleDetail"] | null
	>(null);
	const [editingOccurrenceIndex, setEditingOccurrenceIndex] = useState<
		number | undefined
	>(undefined);
	const { language } = useLanguage();
	const zh = language === "zh";
	const trpc = useTRPC();
	const cache = useQueryClient();
	const [cancelVersion, setCancelVersion] = useState<number | null>(null);
	const [error, setError] = useState("");
	const locked = useRef(false);
	const cancel = useMutation(trpc.companies.cancelSchedule.mutationOptions());
	const query = useQuery({
		...trpc.companies.scheduleDetail.queryOptions({ companyId, scheduleId }),
		enabled: open,
		staleTime: 0,
		refetchInterval: open ? 15000 : false,
	});
	const data = query.isError ? undefined : query.data;
	async function confirmCancel() {
		if (cancelVersion === null || locked.current) return;
		locked.current = true;
		setError("");
		try {
			await cancel.mutateAsync({
				companyId,
				scheduleId,
				version: cancelVersion,
			});
			setCancelVersion(null);
			setOpen(false);
			await Promise.all([
				cache.invalidateQueries({
					queryKey: trpc.companies.schedules.queryKey(),
				}),
				cache.invalidateQueries({
					queryKey: trpc.companies.scheduleDetail.queryKey({
						companyId,
						scheduleId,
					}),
				}),
			]);
		} catch (reason) {
			setError(
				reason instanceof Error
					? reason.message
					: zh
						? "取消失败，请重试"
						: "Could not cancel; retry",
			);
			if (
				reason instanceof TRPCClientError &&
				["CONFLICT", "FORBIDDEN", "UNAUTHORIZED", "NOT_FOUND"].includes(
					reason.data?.code ?? "",
				)
			) {
				setCancelVersion(null);
				void query.refetch();
			}
		} finally {
			locked.current = false;
		}
	}
	if (editing)
		return (
			<CustomerScheduleEdit
				initial={editing}
				occurrenceIndex={editingOccurrenceIndex}
				onClose={() => {
					setEditing(null);
					void query.refetch();
				}}
				onSaved={() => {
					setEditing(null);
					setOpen(false);
				}}
			/>
		);
	return (
		<>
			{!onOpenChange && (
				<Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
					{zh ? "查看日程：" : "View schedule: "}
					{title}
				</Button>
			)}
			<Dialog
				open={open}
				onOpenChange={(value) => {
					if (!cancel.isPending) {
						setOpen(value);
						if (!value) {
							setCancelVersion(null);
							setError("");
						}
					}
				}}
			>
				<DialogContent scrollable>
					<DialogHeader>
						<DialogTitle>{zh ? "日程详情" : "Schedule details"}</DialogTitle>
						<DialogDescription>
							{zh ? "此客户的计划日程" : "Planned schedule for this customer"}
						</DialogDescription>
					</DialogHeader>
					{query.isPending ? (
						<p>{zh ? "加载中…" : "Loading…"}</p>
					) : query.isError ? (
						<>
							<p role="alert">
								{zh
									? "日程不存在或无法读取，请重试"
									: "Schedule is unavailable; retry"}
							</p>
							<Button variant="outline" onClick={() => void query.refetch()}>
								{zh ? "重试" : "Retry"}
							</Button>
						</>
					) : data ? (
						<CustomerSummary
							title={data.title}
							fields={[
								...(data.occurrenceEdit
									? [
											{
												id: "original-series",
												label: zh ? "原周期日程" : "Original series",
												value: data.occurrenceEdit.parentTitle,
											},
											{
												id: "original-occurrence",
												label: zh
													? "原实例开始时间（UTC）"
													: "Original occurrence starts (UTC)",
												value: new Date(
													data.occurrenceEdit.originalStartsAt,
												).toLocaleString(zh ? "zh-CN" : "en-US", {
													timeZone: "UTC",
												}),
											},
											{
												id: "occurrence-edited",
												label: zh ? "单次修改时间" : "Occurrence edited",
												value: new Date(
													data.occurrenceEdit.editedAt,
												).toLocaleString(zh ? "zh-CN" : "en-US"),
											},
										]
									: []),
								{
									id: "start",
									label: zh ? "开始" : "Starts",
									value: new Date(data.startsAt).toLocaleString(
										zh ? "zh-CN" : "en-US",
										data.isAllDay
											? {
													timeZone: "UTC",
													year: "numeric",
													month: "short",
													day: "numeric",
												}
											: { timeZone: data.timezone },
									),
								},
								{
									id: "end",
									label: zh ? "结束" : "Ends",
									value: new Date(
										new Date(data.endsAt).getTime() - (data.isAllDay ? 1 : 0),
									).toLocaleString(
										zh ? "zh-CN" : "en-US",
										data.isAllDay
											? {
													timeZone: "UTC",
													year: "numeric",
													month: "short",
													day: "numeric",
												}
											: { timeZone: data.timezone },
									),
								},
								{
									id: "timezone",
									label: zh ? "时区" : "Timezone",
									value: data.timezone,
								},
								...(data.recurrence
									? [
											{
												id: "next-occurrence",
												label: zh
													? "当前或下一次日程开始"
													: "Current or next occurrence starts",
												value: data.nextOccurrence
													? new Date(
															data.nextOccurrence.startsAt,
														).toLocaleString(
															zh ? "zh-CN" : "en-US",
															data.isAllDay
																? {
																		year: "numeric",
																		month: "short",
																		day: "numeric",
																		timeZone: "UTC",
																	}
																: { timeZone: data.timezone },
														)
													: zh
														? "无后续日程"
														: "No remaining occurrences",
											},
										]
									: []),
								{
									id: "recurrence",
									label: zh ? "重复周期" : "Recurrence",
									value: data.recurrence
										? `${zh ? "每" : "Every "}${data.recurrence.interval} ${data.recurrence.unit === "DAY" ? (zh ? "天" : "day(s)") : data.recurrence.unit === "WEEK" ? (zh ? "周" : "week(s)") : (zh ? "月" : "month(s)")}${data.recurrence.until ? `${zh ? "，结束日期：" : ", until: "}${data.recurrence.until}` : zh ? "，无结束日期" : ", no end date"}`
										: zh
											? "不重复"
											: "Does not repeat",
								},
								{
									id: "all-day",
									label: zh ? "全天" : "All day",
									value: data.isAllDay ? (zh ? "是" : "Yes") : zh ? "否" : "No",
								},
								{
									id: "participants",
									label: zh ? "参与人" : "Participants",
									value: data.participants.map((row) => row.name).join(", "),
								},
								{
									id: "reminders",
									label: zh ? "提醒" : "Reminders",
									value: data.reminders.length
										? data.reminders
												.map((rule) =>
													rule.kind === "ABSOLUTE"
														? `${new Date(rule.at).toLocaleString(zh ? "zh-CN" : "en-US", { timeZone: data.timezone })} (${data.timezone})`
														: rule.kind === "ALL_DAY"
															? `${zh ? "提前" : "Before: "}${rule.daysBefore}${zh ? "天" : " days"} ${rule.time} (${data.timezone})`
															: rule.minutes === 0
																? zh
																	? "开始时"
																	: "At start"
																: `${zh ? "提前" : "Before: "}${rule.minutes}${zh ? "分钟" : " minutes"}`,
												)
												.join("; ")
										: zh
											? "不提醒"
											: "No reminder",
								},
								{
									id: "description",
									label: zh ? "描述" : "Description",
									value: data.description ?? "—",
								},
								{
									id: "status",
									label: zh ? "状态" : "Status",
									value: data.completedAt
										? zh
											? "已完成"
											: "Completed"
										: data.canceledAt
											? zh
												? "已取消"
												: "Cancelled"
											: zh
												? "已安排"
												: "Scheduled",
								},
							]}
						/>
					) : null}
					{data?.attachments?.length ? (
						<section aria-label={zh ? "日程附件" : "Schedule attachments"}>
							<p>{zh ? "附件" : "Attachments"}</p>
							{data.attachments.map((document) => (
								<div key={document.id}>
									<span>{document.name}</span>
									{recordAccess.can("download") && (
										<Button asChild variant="link">
											<a
												href={`/api/customer-documents/private/${encodeURIComponent(companyId)}/${encodeURIComponent(document.id)}`}
												download={document.name}
											>
												{zh ? "下载" : "Download"}
											</a>
										</Button>
									)}
								</div>
							))}
						</section>
					) : null}
					{data?.recurrence && !data.canceledAt && !data.completedAt ? (
						<CustomerScheduleOccurrences
							key={`occurrences:${data.id}:${data.version}`}
							companyId={companyId}
							scheduleId={scheduleId}
							version={data.version}
							canCancel={data.canCancel}
							onEdit={
								data.canEdit
									? (row) => {
											setEditingOccurrenceIndex(row.index);
											setEditing({
												...data,
												startsAt: row.startsAt,
												endsAt: row.endsAt,
												recurrence: null,
											});
										}
									: undefined
							}
							onReload={() => void query.refetch()}
						/>
					) : null}
					{data?.canEdit && cancelVersion === null && (
						<Button
							variant="outline"
							onClick={() => {
								setEditingOccurrenceIndex(undefined);
								setEditing(data);
							}}
						>
							{zh ? "编辑日程" : "Edit schedule"}
						</Button>
					)}
					{data?.canComplete && cancelVersion === null && (
						<CustomerScheduleComplete
							key={`complete:${data.id}:${data.version}`}
							companyId={companyId}
							scheduleId={scheduleId}
							version={data.version}
							recurring={!!data.recurrence}
							allowed={data.canComplete}
							onCompleted={() => {
								setOpen(false);
							}}
						/>
					)}
					{data?.canCancel && cancelVersion === null && (
						<Button
							variant="destructive"
							onClick={() => {
								setError("");
								setCancelVersion(data.version);
							}}
						>
							{data.recurrence
								? zh
									? "取消整个重复日程"
									: "Cancel recurring series"
								: zh
									? "取消日程"
									: "Cancel schedule"}
						</Button>
					)}
					{cancelVersion !== null && (
						<>
							<p>
								{data?.recurrence
									? zh
										? "确认取消整个重复日程？取消后将停止显示此系列的全部计划实例。"
										: "Cancel the entire recurring series? All planned occurrences in this series will stop appearing."
									: zh
										? "确认取消此日程？取消后将从计划日程列表移除。"
										: "Cancel this schedule? It will be removed from the planned list."}
							</p>
							<Button
								variant="outline"
								disabled={cancel.isPending}
								onClick={() => {
									setCancelVersion(null);
									setError("");
								}}
							>
								{zh ? "返回" : "Back"}
							</Button>
							<Button
								variant="destructive"
								disabled={cancel.isPending}
								onClick={() => void confirmCancel()}
							>
								{cancel.isPending
									? zh
										? "取消中…"
										: "Cancelling…"
									: zh
										? "确认取消日程"
										: "Confirm cancellation"}
							</Button>
						</>
					)}
					{error && <p role="alert">{error}</p>}
				</DialogContent>
			</Dialog>
		</>
	);
}

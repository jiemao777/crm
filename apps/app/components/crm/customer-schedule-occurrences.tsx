"use client";

import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@crm/ui/components/alert-dialog";
import { Button } from "@crm/ui/components/button";
import { CustomerSummary } from "@crm/ui/components/customer-workspace";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";

export function CustomerScheduleOccurrences({
	companyId,
	scheduleId,
	version,
	onReload,
	canCancel = false,
	onEdit,
}: {
	companyId: string;
	scheduleId: string;
	version: number;
	onReload: () => void;
	canCancel?: boolean;
	onEdit?: (row: { index: number; startsAt: string; endsAt: string }) => void;
}) {
	const { language } = useLanguage();
	const zh = language === "zh";
	const trpc = useTRPC();
	const client = useQueryClient();
	const [cancelIndex, setCancelIndex] = useState<number | null>(null);
	const cancel = useMutation({
		...trpc.companies.cancelSchedule.mutationOptions(),
		retry: false,
		onSuccess: async () => {
			setCancelIndex(null);
			await client.invalidateQueries({ queryKey: trpc.companies.pathKey() });
			onReload();
		},
		onError: async () => {
			await client.invalidateQueries({ queryKey: trpc.access.me.pathKey() });
		},
	});
	const [range] = useState(() => {
		const from = new Date();
		return {
			from: from.toISOString(),
			to: new Date(from.getTime() + 90 * 86400000).toISOString(),
		};
	});
	const [cursors, setCursors] = useState<Array<number | null>>([null]);
	const query = useQuery({
		...trpc.companies.scheduleOccurrences.queryOptions({
			companyId,
			scheduleId,
			expectedVersion: version,
			...range,
			pageSize: 5,
			cursor: cursors.at(-1) ?? null,
		}),
		staleTime: 0,
		retry: (count, error) => {
			if (
				error instanceof TRPCClientError &&
				[
					"CONFLICT",
					"FORBIDDEN",
					"UNAUTHORIZED",
					"NOT_FOUND",
					"BAD_REQUEST",
				].includes(error.data?.code ?? "")
			)
				return false;
			return count < 2;
		},
		refetchInterval: 15000,
	});
	const data = query.isError ? undefined : query.data;
	const conflicted =
		query.error instanceof TRPCClientError &&
		query.error.data?.code === "CONFLICT";
	const format = (value: string, end = false) => {
		const date = new Date(
			new Date(value).getTime() - (end && data?.isAllDay ? 1 : 0),
		);
		return date.toLocaleString(
			zh ? "zh-CN" : "en-US",
			data?.isAllDay
				? { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" }
				: { timeZone: data?.timezone, timeZoneName: "short" },
		);
	};
	return (
		<CustomerSummary
			title={zh ? "未来 90 天的重复日程" : "Occurrences in the next 90 days"}
			fields={(data?.items ?? []).map((row) => ({
				id: String(row.index),
				label: zh ? "日程时间" : "Schedule time",
				value: (
					<>
						<span>{`${format(row.startsAt)} – ${format(row.endsAt, true)}`}</span>
						{onEdit ? (
							<Button
								variant="outline"
								disabled={cancel.isPending || query.isFetching}
								onClick={() => onEdit(row)}
							>
								{zh ? "只修改本次" : "Edit this occurrence"}
							</Button>
						) : null}
						{canCancel ? (
							<Button
								variant="outline"
								disabled={cancel.isPending || query.isFetching}
								onClick={() => {
									cancel.reset();
									setCancelIndex(row.index);
								}}
							>
								{zh ? "取消本次日程" : "Cancel this occurrence"}
							</Button>
						) : null}
					</>
				),
			}))}
		>
			<AlertDialog
				open={cancelIndex !== null}
				onOpenChange={(open) => {
					if (!open && !cancel.isPending) setCancelIndex(null);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{zh ? "取消本次日程" : "Cancel this occurrence"}
						</AlertDialogTitle>
						<AlertDialogDescription>
							{data?.items
								.filter((row) => row.index === cancelIndex)
								.map((row) => (
									<span
										key={row.index}
									>{`${format(row.startsAt)} – ${format(row.endsAt, true)}. `}</span>
								))}
							{zh
								? "仅取消所选时间的这一次日程，其他重复日程保持有效。"
								: "Cancel only the selected occurrence. The rest of the series remains active."}
						</AlertDialogDescription>
					</AlertDialogHeader>
					{cancel.error ? <p role="alert">{cancel.error.message}</p> : null}
					<AlertDialogFooter>
						<AlertDialogCancel disabled={cancel.isPending}>
							{zh ? "返回" : "Back"}
						</AlertDialogCancel>
						<Button
							variant="destructive"
							disabled={
								!canCancel ||
								cancel.isPending ||
								query.isFetching ||
								query.isError ||
								cancelIndex === null ||
								!data?.items.some((row) => row.index === cancelIndex)
							}
							onClick={() => {
								if (cancelIndex !== null)
									cancel.mutate({
										companyId,
										scheduleId,
										version,
										occurrenceIndex: cancelIndex,
									});
							}}
						>
							{zh ? "确认取消本次" : "Confirm cancellation"}
						</Button>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
			{query.isPending ? (
				<p>{zh ? "加载中…" : "Loading…"}</p>
			) : query.isError ? (
				<>
					<p>
						{conflicted
							? zh
								? "日程已变更，请重新读取"
								: "Schedule changed; reload it"
							: zh
								? "重复日程加载失败"
								: "Could not load occurrences"}
					</p>
					<Button
						variant="outline"
						size="sm"
						onClick={() => (conflicted ? onReload() : void query.refetch())}
					>
						{conflicted
							? zh
								? "重新读取日程"
								: "Reload schedule"
							: zh
								? "重试"
								: "Retry"}
					</Button>
				</>
			) : data?.items.length === 0 ? (
				<p>
					{zh ? "此日期范围内暂无日程" : "No occurrences in this date range"}
				</p>
			) : null}
			{data && (cursors.length > 1 || data.nextCursor !== null) ? (
				<>
					<Button
						variant="outline"
						size="sm"
						disabled={cursors.length === 1 || query.isFetching}
						onClick={() => setCursors((value) => value.slice(0, -1))}
					>
						{zh ? "上一页" : "Previous"}
					</Button>
					<Button
						variant="outline"
						size="sm"
						disabled={data.nextCursor === null || query.isFetching}
						onClick={() => {
							if (data.nextCursor !== null)
								setCursors((value) => [...value, data.nextCursor]);
						}}
					>
						{zh ? "下一页" : "Next"}
					</Button>
				</>
			) : null}
		</CustomerSummary>
	);
}

"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Empty, EmptyDescription, EmptyMedia } from "@crm/ui/components/empty";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import {
	WorkbenchList,
	WorkbenchListItem,
} from "@crm/ui/components/workbench-list";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock } from "lucide-react";
import { useRef, useState } from "react";
import { CustomerScheduleDetail } from "@/components/crm/customer-schedule-detail";
import { CustomerScheduleNotificationSettings } from "@/components/crm/customer-schedule-notification-settings";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import type { WorkbenchQuery } from "./workbench-query";

type Reminders = RouterOutputs["companies"]["myScheduleReminders"];

export function useScheduleReminders(enabled = true) {
	const trpc = useTRPC();
	const cache = useQueryClient();
	const [cursors, setCursors] = useState<Array<string | null>>([null]);
	const [error, setError] = useState("");
	const locked = useRef(false);
	const query = useQuery({
		...trpc.companies.myScheduleReminders.queryOptions({
			cursor: cursors.at(-1) ?? null,
			pageSize: 6,
		}),
		refetchInterval: 60000,
		staleTime: 0,
		retry: false,
		enabled,
	});
	const markRead = useMutation(
		trpc.companies.markScheduleReminderRead.mutationOptions(),
	);
	async function read(id: string) {
		if (locked.current) return;
		locked.current = true;
		setError("");
		try {
			await markRead.mutateAsync({ id });
			setCursors([null]);
			await cache.invalidateQueries({
				queryKey: trpc.companies.myScheduleReminders.queryKey(),
			});
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
			await query.refetch();
		} finally {
			locked.current = false;
		}
	}
	return {
		query,
		error,
		reading: markRead.isPending,
		canGoBack: cursors.length > 1,
		previous: () => setCursors((values) => values.slice(0, -1)),
		next: () => {
			const next = query.data?.nextCursor;
			if (next) setCursors((values) => [...values, next]);
		},
		read,
	};
}

export function WorkbenchScheduleReminders() {
	const access = useAccess();
	if (access.pending || !access.can("company", "read")) return null;
	return <RemindersBody />;
}

function RemindersBody() {
	const schedule = useScheduleReminders();
	return (
		<WorkbenchSchedulePanel
			query={schedule.query}
			error={schedule.error}
			reading={schedule.reading}
			canGoBack={schedule.canGoBack}
			onPrevious={schedule.previous}
			onNext={schedule.next}
			onRead={(id) => void schedule.read(id)}
		/>
	);
}

export function WorkbenchSchedulePanel({
	query,
	error,
	reading,
	canGoBack,
	onPrevious,
	onNext,
	onRead,
}: {
	query: WorkbenchQuery<Reminders>;
	error: string;
	reading: boolean;
	canGoBack: boolean;
	onPrevious: () => void;
	onNext: () => void;
	onRead: (id: string) => void;
}) {
	const { language } = useLanguage();
	const zh = language === "zh";
	const data = query.data;
	return (
		<div className="flex flex-col gap-3">
			{error ? (
				<Alert>
					<AlertDescription>{error}</AlertDescription>
				</Alert>
			) : null}
			{query.isPending ? (
				<Empty size="compact">
					<EmptyDescription>
						{zh ? "正在读取日程提醒…" : "Loading schedule reminders…"}
					</EmptyDescription>
				</Empty>
			) : query.isError || !data ? (
				<Alert>
					<AlertDescription>
						{query.error?.message ?? (zh ? "读取失败" : "Could not load")}
					</AlertDescription>
					<Button
						variant="outline"
						disabled={query.isFetching}
						onClick={() => void query.refetch()}
					>
						{zh ? "重新读取" : "Reload reminders"}
					</Button>
				</Alert>
			) : data.rows.length === 0 ? (
				<Empty size="compact">
					<EmptyMedia variant="icon">
						<CalendarClock aria-hidden />
					</EmptyMedia>
					<EmptyDescription>
						{zh ? "暂无日程提醒" : "No schedule reminders"}
					</EmptyDescription>
				</Empty>
			) : (
				<WorkbenchList>
					{data.rows.map((notice) => (
						<WorkbenchListItem
							key={notice.id}
							title={notice.title}
							description={
								<>
									{notice.company?.name}
									{notice.company && (
										<CustomerScheduleDetail
											companyId={notice.company.id}
											scheduleId={notice.scheduleId}
											title={notice.title}
										/>
									)}
								</>
							}
							details={
								<>
									<p>
										{new Date(notice.occurrenceStartsAt).toLocaleString(
											zh ? "zh-CN" : "en-US",
											notice.isAllDay
												? {
														timeZone: "UTC",
														year: "numeric",
														month: "short",
														day: "numeric",
													}
												: {
														timeZone: "Asia/Shanghai",
														year: "numeric",
														month: "short",
														day: "numeric",
														hour: "numeric",
														minute: "2-digit",
														timeZoneName: "short",
													},
										)}
									</p>
									<Button
										variant="outline"
										disabled={reading || query.isFetching}
										onClick={() => onRead(notice.id)}
									>
										{zh ? "标为已读" : "Mark as read"}
									</Button>
								</>
							}
						/>
					))}
				</WorkbenchList>
			)}
			<div className="flex flex-wrap items-center justify-between gap-2">
				<Popover>
					<PopoverTrigger asChild>
						<Button variant="outline" size="sm">
							{localizeUiText(language, "通知设置", "Notifications")}
						</Button>
					</PopoverTrigger>
					<PopoverContent
						align="start"
						aria-label={localizeUiText(language, "通知设置", "Notifications")}
					>
						<CustomerScheduleNotificationSettings />
					</PopoverContent>
				</Popover>
				{data && (canGoBack || data.nextCursor) ? (
					<div className="flex items-center gap-2">
						<Button
							variant="outline"
							size="sm"
							disabled={!canGoBack || query.isFetching || reading}
							onClick={onPrevious}
						>
							{zh ? "上一页" : "Previous"}
						</Button>
						<Button
							variant="outline"
							size="sm"
							disabled={!data.nextCursor || query.isFetching || reading}
							onClick={onNext}
						>
							{zh ? "下一页" : "Next"}
						</Button>
					</div>
				) : null}
			</div>
		</div>
	);
}

"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Empty, EmptyDescription, EmptyMedia } from "@crm/ui/components/empty";
import {
	WorkbenchList,
	WorkbenchListItem,
} from "@crm/ui/components/workbench-list";
import { CalendarClock } from "lucide-react";
import Link from "next/link";
import { RecordLink } from "@/components/crm/record-sheet/record-link";
import { useLanguage } from "@/lib/i18n";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import type { WorkbenchQuery } from "./workbench-query";

type Reminders = RouterOutputs["customerSettings"]["myFollowTaskReminders"];

export function WorkbenchFollowTaskPanel({
	query,
}: {
	query: WorkbenchQuery<Reminders>;
}) {
	const { language } = useLanguage();
	const url = useWorkspaceUrl();
	const zh = language === "zh";
	const data = query.data;
	return (
		<div className="flex flex-col gap-3">
			{query.isPending ? (
				<Empty size="compact">
					<EmptyDescription>
						{zh ? "正在读取跟进提醒…" : "Loading reminders…"}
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
						{zh ? "重试" : "Retry"}
					</Button>
				</Alert>
			) : data.total === 0 ? (
				<Empty size="compact">
					<EmptyMedia variant="icon">
						<CalendarClock aria-hidden />
					</EmptyMedia>
					<EmptyDescription>
						{zh ? "暂无需要提醒的跟进任务" : "No follow-up reminders"}
					</EmptyDescription>
				</Empty>
			) : (
				<WorkbenchList>
					{data.rows.map((task) => (
						<WorkbenchListItem
							key={task.id}
							title={
								task.company ? (
									<RecordLink kind="company" id={task.company.id}>
										{task.company.name}
									</RecordLink>
								) : (
									task.rule.name
								)
							}
							description={task.rule.name}
							details={`${new Date(task.dueAt) <= new Date(data.checkedAt) ? (zh ? "已逾期" : "Overdue") : zh ? "截止时间" : "Due"} · ${new Date(task.dueAt).toLocaleString(zh ? "zh-CN" : "en-US", { timeZone: "Asia/Shanghai" })}`}
						/>
					))}
				</WorkbenchList>
			)}
			<div className="flex justify-end">
				<Button asChild variant="link" size="sm">
					<Link href={url("/companies/tasks")}>
						{zh ? "查看全部" : "View all"}
					</Link>
				</Button>
			</div>
		</div>
	);
}

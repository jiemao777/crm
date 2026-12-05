"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Empty, EmptyDescription, EmptyMedia } from "@crm/ui/components/empty";
import {
	WorkbenchList,
	WorkbenchListItem,
} from "@crm/ui/components/workbench-list";
import { Inbox } from "lucide-react";
import { RecordLink } from "@/components/crm/record-sheet/record-link";
import { useLanguage } from "@/lib/i18n";
import type { RouterOutputs } from "@/lib/trpc/types";
import type { WorkbenchQuery } from "./workbench-query";

type Reminders = RouterOutputs["customerSettings"]["myMailReplyTaskReminders"];

export function WorkbenchMailReplyPanel({
	query,
}: {
	query: WorkbenchQuery<Reminders>;
}) {
	const { language } = useLanguage();
	const zh = language === "zh";
	const data = query.data;
	return (
		<div className="flex flex-col gap-3">
			{query.isPending ? (
				<Empty size="compact">
					<EmptyDescription>
						{zh ? "正在读取邮件回复提醒…" : "Loading reminders…"}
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
						<Inbox aria-hidden />
					</EmptyMedia>
					<EmptyDescription>
						{zh ? "暂无需要提醒的邮件回复任务" : "No email reply reminders"}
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
		</div>
	);
}

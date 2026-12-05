"use client";

import { CUSTOMER_FOLLOW_EVENT_LABELS } from "@crm/db/customer-follow-rules";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import {
	ListEmpty,
	ListFilter,
	ListFooter,
	ListSearch,
	ListSummary,
	ListToolbar,
	ListWorkspace,
} from "@crm/ui/components/list-workspace";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localeFor } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

export function CustomerMailReplyTaskList({ slug }: { slug: string }) {
	const access = useAccess();
	if (access.pending) return <p>正在读取任务权限…</p>;
	if (!access.can("company", "read"))
		return (
			<Alert>
				<AlertDescription>{access.reason}</AlertDescription>
				<Button variant="outline" onClick={() => void access.retry()}>
					重试
				</Button>
			</Alert>
		);
	return <TaskList key={JSON.stringify(access.permission)} slug={slug} />;
}

function TaskList({ slug }: { slug: string }) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const w = (cn: string, en: string) => localizeUiText(language, cn, en);
	const id = useId();
	const [text, setText] = useState("");
	const [q, setQ] = useState("");
	const [status, setStatus] = useState<
		"ALL" | "PENDING" | "COMPLETED" | "CANCELED"
	>("PENDING");
	const [page, setPage] = useState(1);
	const query = useQuery({
		...trpc.customerSettings.myMailReplyTasks.queryOptions({
			q,
			status: status === "ALL" ? undefined : status,
			page,
			pageSize: 50,
		}),
		refetchInterval: 15000,
		retry: false,
	});
	const states = {
		ALL: w("全部", "All"),
		PENDING: w("待回复", "Pending"),
		COMPLETED: w("已完成", "Completed"),
		CANCELED: w("已取消", "Canceled"),
	};
	const date = (value: Date | string | null) =>
		value ? new Date(value).toLocaleString(localeFor(language)) : "—";
	return (
		<ListWorkspace>
			<ListToolbar>
				<ListSummary>
					{w("我的邮件回复任务", "My email reply tasks")}
				</ListSummary>
				<ListSearch
					onSubmit={(event) => {
						event.preventDefault();
						setQ(text.trim());
						setPage(1);
					}}
				>
					<Input
						id={`${id}-search`}
						aria-label={w("客户或规则名称", "Customer or rule name")}
						placeholder={w("客户或规则名称", "Customer or rule name")}
						value={text}
						maxLength={500}
						onChange={(event) => setText(event.target.value)}
					/>
					<Button type="submit">{w("搜索", "Search")}</Button>
				</ListSearch>
				<ListFilter>
					<Select
						value={status}
						onValueChange={(value) => {
							if (
								value === "ALL" ||
								value === "PENDING" ||
								value === "COMPLETED" ||
								value === "CANCELED"
							) {
								setStatus(value);
								setPage(1);
							}
						}}
					>
						<SelectTrigger
							id={`${id}-status`}
							aria-label={w("任务状态", "Status")}
						>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectGroup>
								{Object.entries(states).map(([value, label]) => (
									<SelectItem key={value} value={value}>
										{label}
									</SelectItem>
								))}
							</SelectGroup>
						</SelectContent>
					</Select>
				</ListFilter>
			</ListToolbar>
			{query.isPending ? (
				<p>{w("正在读取任务…", "Loading tasks…")}</p>
			) : query.isError ? (
				<Alert>
					<AlertDescription>{query.error.message}</AlertDescription>
					<Button
						variant="outline"
						disabled={query.isFetching}
						onClick={() => void query.refetch()}
					>
						{w("重试", "Retry")}
					</Button>
				</Alert>
			) : (
				<>
					<SimpleTable
						variant="list"
						columns={[
							{ header: w("状态", "Status") },
							{ header: w("客户", "Customer") },
							{ header: w("规则名称", "Rule") },
							{ header: w("执行人", "Executor") },
							{ header: w("最近动态", "Latest activity") },
							{ header: w("最近跟进", "Latest follow-up") },
							{ header: w("最近跟进时间", "Last follow-up") },
							{ header: w("创建时间", "Created") },
							{ header: w("源邮件", "Source email") },
							{ header: w("收到时间", "Received") },
							{ header: w("提醒时间", "Reminder") },
							{ header: w("截止时间", "Due") },
							{ header: w("完成时间", "Completed") },
						]}
					>
						{query.data.rows.map((row) => (
							<SimpleTableRow key={row.id}>
								<TableCell>{states[row.status]}</TableCell>
								<TableCell>
									{row.company && (
										<Link
											href={`/${encodeURIComponent(slug)}/companies/${encodeURIComponent(row.company.id)}`}
										>
											{row.company.name}
										</Link>
									)}
								</TableCell>
								<TableCell>{row.rule.name}</TableCell>
								<TableCell>{query.data.executor.name}</TableCell>
								<TableCell>{date(row.company.lastActivityAt)}</TableCell>
								<TableCell>
									{row.latestFollowUp
										? CUSTOMER_FOLLOW_EVENT_LABELS[row.latestFollowUp.source][
												zh ? "zh" : "en"
											]
										: query.data.followUpStatus === "AVAILABLE"
											? "—"
											: w("暂无法计算", "Unavailable")}
								</TableCell>
								<TableCell>{date(row.latestFollowUp?.at ?? null)}</TableCell>
								<TableCell>{date(row.createdAt)}</TableCell>
								<TableCell>
									<Link
										href={`/${encodeURIComponent(slug)}/mail?folder=all&thread=${encodeURIComponent(row.sourceThreadId)}`}
									>
										{w("打开邮件", "Open email")}
									</Link>
								</TableCell>
								<TableCell>{date(row.receivedAt)}</TableCell>
								<TableCell>{date(row.reminderAt)}</TableCell>
								<TableCell>{date(row.dueAt)}</TableCell>
								<TableCell>{date(row.completedAt)}</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
					{query.data.rows.length === 0 && (
						<ListEmpty
							title={w(
								"暂无符合条件的邮件回复任务",
								"No matching email reply tasks",
							)}
							description={w(
								"可以调整搜索条件或任务状态",
								"Try another search or task status",
							)}
						/>
					)}
					<ListFooter
						summary={localizeUiText(
							language,
							{
								parts: ["共 ", " 项，第 ", " 页"],
								values: [query.data.total, page],
							},
							`${query.data.total} tasks, page ${page}`,
						)}
					>
						<Button
							variant="outline"
							disabled={page === 1 || query.isFetching}
							onClick={() => setPage(page - 1)}
						>
							{w("上一页", "Previous")}
						</Button>
						<Button
							variant="outline"
							disabled={page * 50 >= query.data.total || query.isFetching}
							onClick={() => setPage(page + 1)}
						>
							{w("下一页", "Next")}
						</Button>
					</ListFooter>
				</>
			)}
		</ListWorkspace>
	);
}

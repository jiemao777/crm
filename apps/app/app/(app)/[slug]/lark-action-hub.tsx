"use client";

import { Button } from "@crm/ui/components/button";
import { Card, CardTitle } from "@crm/ui/components/card";
import { Input } from "@crm/ui/components/input";
import { Tabs, TabsList, TabsTrigger } from "@crm/ui/components/tabs";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ArrowRight, Search, Settings2 } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { isBuyerWorkingHours } from "@/lib/timezones";
import { useTRPC, useTRPCClient } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { HubPreview } from "./action-hub-preview";
import {
	type HubMail,
	type HubTask,
	MailRow,
	mailHours,
	mailZone,
	TaskRow,
	useHubText,
	type Zone,
} from "./action-hub-rows";
import { WorkbenchCreateTask } from "./workbench-create-item";

type Summary = RouterOutputs["dashboard"]["summary"];
type Insights = RouterOutputs["dashboard"]["insights"];
type Page = RouterOutputs["dashboard"]["tasks"];

function useTaskPages(summary: Summary, bucket: "overdue" | "today") {
	const rpc = useTRPCClient(),
		trpc = useTRPC();
	const first =
		bucket === "overdue" ? summary.overdueTasks : summary.todayTasks;
	const count =
		bucket === "overdue" ? summary.overdueTaskCount : summary.todayTaskCount;
	const last = first.at(-1);
	const anchor = last?.dueAt ? { id: last.id, dueAt: last.dueAt } : null;
	const [requested, setRequested] = useState<string | null>(null);
	const query = useInfiniteQuery({
		queryKey: [
			...trpc.dashboard.tasks.pathKey(),
			{ actionHub: true, bucket, scope: summary.scope, anchor },
		],
		initialPageParam: anchor,
		enabled: !!anchor && requested === anchor.id,
		queryFn: ({ pageParam }): Promise<Page> =>
			pageParam
				? rpc.dashboard.tasks.query({
						bucket,
						scope: summary.scope,
						cursor: pageParam,
						actionHub: true,
					})
				: Promise.resolve({ items: [], hasMore: false }),
		getNextPageParam: (page) => {
			const tail = page.items.at(-1);
			return page.hasMore && tail?.dueAt
				? { id: tail.id, dueAt: tail.dueAt }
				: undefined;
		},
	});
	const pages = query.data?.pages ?? [];
	const seen = new Set<string>();
	const rows = [...first, ...pages.flatMap((p) => p.items)].filter((task) => {
		if (seen.has(task.id)) return false;
		seen.add(task.id);
		return true;
	});
	return {
		rows,
		more: pages.length
			? Boolean(query.hasNextPage)
			: Boolean(anchor && count > first.length),
		busy: query.isFetching,
		failed: query.isError,
		load: () => {
			if (!pages.length && anchor && requested !== anchor.id)
				setRequested(anchor.id);
			else void query.fetchNextPage();
		},
	};
}

export function LarkActionHub({
	summary,
	insights,
	insightsError,
	retry,
	replyCount,
	reminders,
}: {
	summary: Summary;
	insights?: Insights;
	insightsError: boolean;
	retry: () => void;
	replyCount?: number;
	reminders: ReactNode;
}) {
	const t = useHubText(),
		url = useWorkspaceUrl(),
		access = useAccess(),
		trpc = useTRPC();
	const [tab, setTab] = useState("all"),
		[search, setSearch] = useState(""),
		[urgent, setUrgent] = useState(false),
		[working, setWorking] = useState(false),
		[orders, setOrders] = useState(false),
		[settings, setSettings] = useState(false);
	const [preview, setPreview] = useState<HubMail | null>(null);
	const preferences = useQuery(
		trpc.dashboard.reminderPreferences.queryOptions(),
	);
	const hidden = preferences.data?.hidden ?? [];
	const overdue = useTaskPages(summary, "overdue"),
		today = useTaskPages(summary, "today");
	const showOverdue = !hidden.includes("overdueTasks"),
		showToday = !hidden.includes("todayTasks");
	const canMail = access.can("company", "read") && access.can("mail", "read");
	const inbound =
		canMail && !hidden.includes("replyQueue")
			? (insights?.inboundMail.items ?? [])
			: [];
	const waiting = canMail ? (insights?.waitingReply?.items ?? []) : [];
	const recent = insights?.inboundMail.source === "recent";
	const urgentCount =
		(showOverdue ? summary.overdueTaskCount : 0) +
		(recent ? 0 : inbound.filter((row) => mailHours(row) >= 12).length);
	const needle = search.trim().toLocaleLowerCase();
	const matches = (
		keywords: (string | null | undefined)[],
		late: boolean,
		zone: Zone | undefined,
		order: boolean,
	) =>
		(!urgent || late) &&
		(!orders || order) &&
		(!working || (!!zone && isBuyerWorkingHours(zone.timeZone, new Date()))) &&
		(!needle || keywords.some((k) => k?.toLocaleLowerCase().includes(needle)));
	const showMail = tab === "all" || tab === "mail" || tab === "waiting",
		showTasks = tab === "all" || tab === "tasks";
	const mailRows: HubMail[] = showMail
		? tab === "waiting"
			? waiting
			: inbound
		: [];
	const filteredMail = mailRows.filter((m) =>
		matches(
			[
				m.subject,
				m.snippet,
				m.company?.name,
				...("toEmail" in m ? [m.toName, m.toEmail] : [m.fromName, m.fromEmail]),
			],
			"daysSilent" in m ? m.daysSilent >= 4 : !recent && mailHours(m) >= 12,
			mailZone(m),
			Boolean(m.activeOrder),
		),
	);
	const tasks = (rows: HubTask[], late: boolean) =>
		showTasks
			? rows.filter((r) =>
					matches(
						[r.subject, r.company?.name, r.deal?.name],
						late,
						r.customerContext?.localTimeZone,
						Boolean(r.customerContext?.activeOrder),
					),
				)
			: [];
	const taskRows = [
		...(showOverdue
			? tasks(overdue.rows, true).map((task) => ({ task, late: true }))
			: []),
		...(showToday
			? tasks(today.rows, false).map((task) => ({ task, late: false }))
			: []),
	];
	const totalTasks =
		(showOverdue ? summary.overdueTaskCount : 0) +
		(showToday ? summary.todayTaskCount : 0);
	const tabs = [
		["all", t("全部", "All"), inbound.length + totalTasks],
		["mail", t("客户邮件", "Customer mail"), inbound.length],
		["tasks", t("我的任务", "My tasks"), totalTasks],
		["waiting", t("等待对方回复", "Awaiting their reply"), waiting.length],
	] as const;
	const dataLoading =
		preferences.isPending ||
		(showMail && canMail && !insights && !insightsError);
	return (
		<Card
			variant="workbench"
			id="workbench-pending"
			tabIndex={-1}
			className="min-w-0 gap-3"
		>
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="flex flex-wrap items-center gap-2">
					<CardTitle>
						{t("跟进任务与客户邮件", "Follow-up tasks and customer mail")}
					</CardTitle>
					{urgentCount > 0 && (
						<span className="rounded-full bg-amber-500/10 px-2 py-1 text-xs font-medium text-amber-700 dark:text-amber-400">
							{t(`${urgentCount} 项需优先处理`, `${urgentCount} urgent`)}
						</span>
					)}
				</div>
				<div className="flex flex-wrap items-center gap-1.5">
					<div className="relative w-full sm:w-44 sm:focus-within:w-52 sm:transition-all">
						<Search
							aria-hidden
							size={14}
							className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
						/>
						<Input
							type="search"
							aria-label={t("搜索邮件或任务", "Search mail or tasks")}
							placeholder={t("搜索客户 / 主题…", "Filter mail or tasks")}
							value={search}
							onChange={(e) => setSearch(e.target.value)}
							className="h-8 pl-8 text-xs"
						/>
					</div>
					{access.can("followup", "create") &&
						access.can("company", "read") && <WorkbenchCreateTask />}
					{canMail && (
						<Button asChild variant="ghost" size="sm">
							<Link href={url("/mail")}>
								{t("进入邮箱", "Open mail")}
								<ArrowRight size={14} />
							</Link>
						</Button>
					)}
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={t("提醒与规则", "Reminders and rules")}
						title={t("提醒与规则", "Reminders and rules")}
						aria-expanded={settings}
						onClick={() => setSettings(!settings)}
					>
						<Settings2 size={15} />
					</Button>
				</div>
			</div>
			{settings && reminders}
			<div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-1.5">
				<Tabs value={tab} onValueChange={setTab}>
					<TabsList variant="line" scrollable className="border-b-0">
						{tabs.map(([key, label, n]) => (
							<TabsTrigger key={key} value={key}>
								{label}
								<span className="ml-1 text-xs tabular-nums">{n}</span>
							</TabsTrigger>
						))}
					</TabsList>
				</Tabs>
				<div className="flex flex-wrap items-center gap-1.5">
					{(
						[
							[t("仅看超时/逾期", "Overdue only"), urgent, setUrgent],
							[t("对方上班中", "Customer working hours"), working, setWorking],
							[t("有在手订单", "Open orders"), orders, setOrders],
						] as const
					).map(([label, active, toggle]) => (
						<Button
							key={label}
							size="xs"
							variant={active ? "secondary" : "outline"}
							className={
								active
									? "h-6 rounded-md bg-primary/10 px-2 text-[11px] font-medium text-primary"
									: "h-6 rounded-md px-2 text-[11px] text-muted-foreground"
							}
							aria-pressed={active}
							onClick={() => toggle(!active)}
						>
							{label}
						</Button>
					))}
				</div>
			</div>
			{preferences.isError && (
				<Button
					size="sm"
					variant="outline"
					onClick={() => void preferences.refetch()}
				>
					{t("重试读取提醒设置", "Retry reminder preferences")}
				</Button>
			)}
			{showMail && canMail && insightsError && (
				<Button size="sm" variant="outline" onClick={retry}>
					{t("邮件暂时无法读取，重试", "Retry loading mail")}
				</Button>
			)}
			<div className="grid min-w-0 gap-2">
				{showMail &&
					tab !== "waiting" &&
					canMail &&
					!hidden.includes("replyQueue") && (
						<div className="flex flex-wrap items-center justify-between text-xs text-muted-foreground">
							<span>
								{recent
									? t("最新客户来信", "Latest customer mail")
									: t("待回复邮件", "Mail awaiting reply")}
							</span>
							{(replyCount ?? 0) > 0 ? (
								<Link
									className="text-primary hover:underline"
									href={url("/mail?queue=reply")}
								>
									{t("查看待我回复", "View mail awaiting my reply")} (
									{replyCount})
								</Link>
							) : replyCount === 0 ? (
								<span>
									{t("查看待我回复", "View mail awaiting my reply")} (0)
								</span>
							) : null}
						</div>
					)}
				{filteredMail.map((mail) => (
					<MailRow
						key={mail.threadId}
						mail={mail}
						recent={recent}
						onPreview={() => setPreview(mail)}
					/>
				))}
				{taskRows.map(({ task, late }) => (
					<TaskRow key={task.id} task={task} overdue={late} />
				))}
				{!filteredMail.length && !taskRows.length && (
					<p className="rounded-md bg-muted/40 px-3 py-5 text-center text-sm text-muted-foreground">
						{dataLoading
							? t("正在加载…", "Loading…")
							: needle || orders || working || urgent
								? t(
										"没有符合当前筛选条件的记录",
										"No records match these filters",
									)
								: t("这里暂时没有记录", "No records here yet")}
					</p>
				)}
				{showTasks &&
					(
						[
							[overdue, showOverdue, t("逾期任务", "overdue tasks")],
							[today, showToday, t("今日任务", "today’s tasks")],
						] as const
					).map(
						([page, visible, label]) =>
							visible &&
							page.more && (
								<Button
									key={label}
									disabled={page.busy}
									variant="outline"
									size="sm"
									onClick={page.load}
								>
									{page.failed
										? t("重试", "Retry")
										: t("加载更多", "Load more")}{" "}
									· {label}
								</Button>
							),
					)}
			</div>
			{preview && (
				<HubPreview
					key={preview.messageId}
					mail={preview}
					close={() => setPreview(null)}
				/>
			)}
		</Card>
	);
}

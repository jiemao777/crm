"use client";

import { zonedDateFormat } from "@crm/db/zoned-date-format";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardAction,
	CardHeader,
	CardPanel,
	CardTitle,
} from "@crm/ui/components/card";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Empty, EmptyDescription, EmptyMedia } from "@crm/ui/components/empty";
import {
	EntityLogo,
	type EntityLogoTone,
} from "@crm/ui/components/entity-logo";
import { StatusIndicator } from "@crm/ui/components/status-indicator";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@crm/ui/components/tabs";
import {
	WorkbenchList,
	WorkbenchListItem,
} from "@crm/ui/components/workbench-list";
import { useQuery } from "@tanstack/react-query";
import { Users } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { RecordLink } from "@/components/crm/record-sheet/record-link";
import { InfoTip } from "@/components/info-tip";
import { useLanguage } from "@/lib/i18n";
import { formatRelativeTime } from "@/lib/i18n-core";
import { mailMessagePath } from "@/lib/mail-message-path";
import { isBuyerWorkingHours } from "@/lib/timezones";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { customerTaskRuleAccess, useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { WorkbenchCreateTask } from "./workbench-create-item";
import { WorkbenchFollowTaskPanel } from "./workbench-follow-task-reminders";
import { WorkbenchMailReplyPanel } from "./workbench-mail-reply-task-reminders";
import {
	type DisplayOption,
	type ReminderKind,
	WorkbenchReminderDisplay,
} from "./workbench-reminder-display";

type Summary = RouterOutputs["dashboard"]["summary"];
type InboundMail = RouterOutputs["dashboard"]["insights"]["inboundMail"];
type Task = Summary["todayTasks"][number];
export function WorkbenchPending({
	picked,
	setPicked,
	summary,
	inboundMail,
	completing,
	onComplete,
	heading,
	allowUrgentFilter = false,
}: {
	summary: Summary;
	inboundMail?: InboundMail;
	completing: boolean;
	onComplete: (id: string) => void;
	picked: string;
	setPicked: (tab: string) => void;
	heading?: string;
	allowUrgentFilter?: boolean;
}) {
	const { language } = useLanguage();
	const zh = language !== "en";
	const trpc = useTRPC();
	const access = useAccess();
	const url = useWorkspaceUrl();
	const rules = customerTaskRuleAccess(access.permission);
	const canReadCustomers = !access.pending && access.can("company", "read");
	const [urgentOnly, setUrgentOnly] = useState(false);

	const mailSummary = useQuery({
		...trpc.mailWork.summary.queryOptions(),
		refetchInterval: 60000,
	});
	const follow = useQuery({
		...trpc.customerSettings.myFollowTaskReminders.queryOptions(),
		refetchInterval: 60000,
		enabled: canReadCustomers,
	});
	const mailReply = useQuery({
		...trpc.customerSettings.myMailReplyTaskReminders.queryOptions(),
		refetchInterval: 60000,
		enabled: canReadCustomers,
	});
	const settings = useQuery(trpc.dashboard.reminderPreferences.queryOptions());

	const mailLabel = zh ? "消息回复" : "Replies",
		followLabel = zh ? "客户跟进" : "Follow-ups",
		taskLabel = zh ? "我的任务" : "My tasks";
	const replyQueueLabel = zh ? "待回复邮件" : "Mail awaiting reply";
	const options: DisplayOption[] = [
		...(canReadCustomers
			? [
					{
						kind: "replyQueue" as const,
						group: mailLabel,
						label: replyQueueLabel,
					},
					{
						kind: "replyRules" as const,
						group: mailLabel,
						label: zh ? "邮件回复规则提醒" : "Reply rule reminders",
					},
					{
						kind: "followRules" as const,
						group: followLabel,
						label: zh ? "客户跟进规则提醒" : "Follow-up rule reminders",
					},
					{
						kind: "dueMail" as const,
						group: followLabel,
						label: zh ? "到期邮件跟进" : "Mail follow-ups due",
					},
				]
			: []),
		{
			kind: "overdueTasks",
			group: taskLabel,
			label: zh ? "逾期任务" : "Overdue tasks",
		},
		{
			kind: "todayTasks",
			group: taskLabel,
			label: zh ? "今日任务" : "Tasks due today",
		},
	];
	const visible = (kind: ReminderKind) => !settings.data?.hidden.includes(kind);
	const tabs: {
		id: string;
		label: string;
		count: number | null;
		content: ReactNode;
	}[] = [];
	function queueLink(label: string, count: number | undefined, path: string) {
		return (
			<Button asChild variant="link" size="sm" className="self-start">
				<Link href={url(path)}>
					{label} ({count ?? "—"})
				</Link>
			</Button>
		);
	}
	function sum(sources: (number | undefined)[]) {
		return sources.some((x) => x === undefined)
			? null
			: sources.reduce<number>((a, x) => a + (x ?? 0), 0);
	}
	const inboundItems = inboundMail?.items ?? [];
	const showingRecentMail =
		inboundMail?.source === "recent" &&
		inboundItems.length > 0 &&
		mailSummary.data?.needsReply === 0;
	const viewReplies = zh ? "查看待我回复" : "View mail awaiting my reply";
	const mailQueueCount =
		(mailSummary.data?.needsReply ?? 0) > 0
			? mailSummary.data?.needsReply
			: inboundItems.length > 0
				? inboundItems.length
				: mailSummary.data?.needsReply;
	if (canReadCustomers && (visible("replyQueue") || visible("replyRules")))
		tabs.push({
			id: "mail",
			label: mailLabel,
			count: sum([
				visible("replyQueue") ? mailQueueCount : 0,
				visible("replyRules") ? mailReply.data?.total : 0,
			]),
			content: (
				<div className="grid gap-2">
					{visible("replyQueue") && (
						<div className="grid gap-1.5">
							<div className="flex items-center justify-between gap-2">
								<span className="text-muted-foreground text-xs">
									{showingRecentMail
										? zh
											? "最新客户来信（未回复）"
											: "Recent inbound customer mail"
										: replyQueueLabel}
								</span>
								{showingRecentMail ? (
									<span className="text-muted-foreground text-xs">
										{viewReplies} (0)
									</span>
								) : (
									queueLink(
										viewReplies,
										mailSummary.data?.needsReply,
										"/mail?queue=reply",
									)
								)}
							</div>
							{inboundItems.length > 0 ? (
								<WorkbenchList>
									{inboundItems.map((item) => (
										<WorkbenchListItem
											key={item.threadId}
											leading={
												<span
													className="mt-1.5 size-2 shrink-0 rounded-full bg-primary"
													aria-hidden
												/>
											}
											title={
												<Link
													href={url(mailMessagePath(item))}
													className="hover:text-primary hover:underline"
												>
													{item.subject}
												</Link>
											}
											description={
												<span className="flex flex-wrap items-center gap-1.5">
													{item.company ? (
														<RecordLink kind="company" id={item.company.id}>
															{item.company.name}
														</RecordLink>
													) : null}
													<span>
														{item.fromName
															? `${item.fromName} <${item.fromEmail}>`
															: item.fromEmail}
													</span>
												</span>
											}
											details={
												<div className="flex items-center gap-2">
													<span
														className="text-muted-foreground text-xs tabular-nums"
														suppressHydrationWarning
													>
														{formatRelativeTime(item.lastMessageAt, language)}
													</span>
													<Button asChild size="xs" variant="secondary">
														<Link href={url(mailMessagePath(item))}>
															{zh ? "去回复" : "Reply"}
														</Link>
													</Button>
												</div>
											}
										/>
									))}
								</WorkbenchList>
							) : null}
						</div>
					)}
					{visible("replyRules") && (
						<WorkbenchMailReplyPanel query={mailReply} />
					)}
				</div>
			),
		});
	if (canReadCustomers && (visible("followRules") || visible("dueMail")))
		tabs.push({
			id: "follow",
			label: followLabel,
			count: sum([
				visible("followRules") ? follow.data?.total : 0,
				visible("dueMail") ? mailSummary.data?.due : 0,
			]),
			content: (
				<div className="grid gap-2">
					{visible("dueMail") &&
						queueLink(
							zh ? "到期邮件跟进" : "Mail follow-ups due",
							mailSummary.data?.due,
							"/mail?queue=due",
						)}
					{visible("followRules") && (
						<WorkbenchFollowTaskPanel query={follow} />
					)}
				</div>
			),
		});
	const showTaskGroup = (kind: "overdueTasks" | "todayTasks") =>
		(!urgentOnly || kind === "overdueTasks") &&
		(picked === "tasks" || visible(kind));
	if (showTaskGroup("overdueTasks") || showTaskGroup("todayTasks"))
		tabs.push({
			id: "tasks",
			label: taskLabel,
			count:
				(showTaskGroup("overdueTasks") ? summary.overdueTaskCount : 0) +
				(showTaskGroup("todayTasks") ? summary.todayTaskCount : 0),
			content: (
				<WorkbenchTaskPanel
					summary={summary}
					completing={completing}
					onComplete={onComplete}
					overdue={showTaskGroup("overdueTasks")}
					today={showTaskGroup("todayTasks")}
				/>
			),
		});
	const active = tabs.some((t) => t.id === picked) ? picked : "all";
	const shown = active === "all" ? tabs : tabs.filter((t) => t.id === active);
	const all = sum(tabs.map((tab) => tab.count ?? undefined));
	return (
		<Card
			id={allowUrgentFilter || !heading ? "workbench-pending" : undefined}
			tabIndex={-1}
			variant="workbench"
		>
			<CardHeader>
				<CardTitle>
					{heading ?? (zh ? "跟进任务" : "Follow-up tasks")}
				</CardTitle>
				<CardAction className="flex-wrap justify-end">
					{allowUrgentFilter &&
						(urgentOnly || summary.overdueTaskCount > 0) && (
							<label className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-muted-foreground text-xs">
								<input
									type="checkbox"
									checked={urgentOnly}
									onChange={(event) => setUrgentOnly(event.target.checked)}
									className="accent-primary"
								/>
								{zh ? "仅看逾期" : "Overdue only"}
							</label>
						)}
					{canReadCustomers && access.can("followup", "create") && (
						<WorkbenchCreateTask />
					)}
					<WorkbenchReminderDisplay
						options={options}
						settings={settings.data}
					/>
					{rules.read && rules.manage && (
						<Button asChild variant="outline" size="sm">
							<Link href={url("/settings/tasks")}>
								{zh ? "任务规则" : "Task rules"}
							</Link>
						</Button>
					)}
				</CardAction>
			</CardHeader>
			{settings.isError && (
				<Button variant="outline" onClick={() => void settings.refetch()}>
					{zh ? "显示设置读取失败，重试" : "Retry display settings"}
				</Button>
			)}
			{settings.isPending ? (
				<p>{zh ? "正在读取显示设置…" : "Loading display settings…"}</p>
			) : (
				<Tabs value={active} onValueChange={setPicked} className="gap-3">
					<TabsList variant="line" scrollable>
						{[
							{ id: "all", label: zh ? "全部" : "All", count: all },
							...tabs,
						].map((tab) => (
							<TabsTrigger key={tab.id} value={tab.id}>
								{tab.label}{" "}
								<span className="tabular-nums">{tab.count ?? "—"}</span>
							</TabsTrigger>
						))}
					</TabsList>
					<TabsContent key={active} value={active} className="grid gap-4">
						{!shown.length && (
							<Empty size="compact">
								<EmptyDescription>
									{zh
										? "当前未显示任何提醒，可在「显示设置」中勾选。"
										: "Choose reminders in Display settings."}
								</EmptyDescription>
							</Empty>
						)}
						{shown.map((tab) => (
							<section key={tab.id} className="grid gap-2">
								{active === "all" && (
									<h3 className="text-sm font-medium">{tab.label}</h3>
								)}
								{tab.content}
							</section>
						))}
					</TabsContent>
				</Tabs>
			)}
		</Card>
	);
}

export function WorkbenchTaskPanel({
	overdue,
	today,
	summary,
	completing,
	onComplete,
}: {
	overdue: boolean;
	today: boolean;
	summary: Summary;
	completing: boolean;
	onComplete: (id: string) => void;
}) {
	const { language } = useLanguage();
	const zh = language === "zh";
	const time = new Intl.DateTimeFormat(zh ? "zh-CN" : "en-US", {
		timeZone: summary.workday.timeZone,
		hour: "2-digit",
		minute: "2-digit",
	});
	return (
		<div className="flex flex-col gap-4">
			{overdue && (
				<WorkbenchTaskGroup
					title={zh ? "逾期" : "Overdue"}
					count={summary.overdueTaskCount}
					tasks={summary.overdueTasks}
					completing={completing}
					onComplete={onComplete}
					dueLabel={(task) => formatRelativeTime(task.dueAt, language)}
					empty={zh ? "没有逾期任务" : "No overdue tasks"}
					overdue
				/>
			)}
			{today && (
				<WorkbenchTaskGroup
					title={zh ? "今日" : "Today"}
					count={summary.todayTaskCount}
					tasks={summary.todayTasks}
					completing={completing}
					onComplete={onComplete}
					dueLabel={(task) =>
						task.dueAt ? time.format(new Date(task.dueAt)) : "—"
					}
					empty={zh ? "今天没有剩余到期任务" : "No remaining tasks due today"}
				/>
			)}
		</div>
	);
}

function WorkbenchTaskGroup({
	title,
	count,
	tasks,
	completing,
	onComplete,
	dueLabel,
	empty,
	overdue = false,
}: {
	title: string;
	count: number;
	tasks: Task[];
	completing: boolean;
	onComplete: (id: string) => void;
	dueLabel: (task: Task) => string;
	empty: string;
	overdue?: boolean;
}) {
	const last = tasks.at(-1);
	return (
		<div className="flex flex-col gap-1">
			<div className="flex items-baseline justify-between gap-2 text-muted-foreground text-xs">
				<span>
					{title}
					<span className="ml-1.5 font-medium text-foreground tabular-nums">
						{count}
					</span>
				</span>
			</div>
			{tasks.length === 0 ? (
				<Empty size="compact">
					<EmptyDescription>{empty}</EmptyDescription>
				</Empty>
			) : (
				<TaskRows
					{...{ tasks, title, completing, onComplete, dueLabel, overdue }}
				/>
			)}
			{count > tasks.length && last?.dueAt && (
				<MoreTasks
					after={{ id: last.id, dueAt: last.dueAt }}
					{...{ title, completing, onComplete, dueLabel, overdue }}
				/>
			)}
		</div>
	);
}

type TaskRowProps = {
	title: string;
	completing: boolean;
	onComplete: (id: string) => void;
	dueLabel: (task: Task) => string;
	overdue: boolean;
};

function TaskRows({
	tasks,
	title,
	completing,
	onComplete,
	dueLabel,
	overdue,
}: TaskRowProps & { tasks: Task[] }) {
	const { language } = useLanguage();
	const zh = language === "zh";
	const url = useWorkspaceUrl();
	return (
		<WorkbenchList>
			{tasks.map((task) => (
				<WorkbenchListItem
					key={task.id}
					leading={
						<Checkbox
							checked={false}
							disabled={completing}
							aria-label={`${zh ? "完成" : "Complete"}: ${task.subject ?? title}`}
							onCheckedChange={(checked) => {
								if (checked === true) onComplete(task.id);
							}}
						/>
					}
					title={task.subject ?? (zh ? "未命名任务" : "Untitled task")}
					description={
						task.quotationId ? (
							<Link
								className="hover:text-foreground hover:underline"
								href={url(
									`/quotations?id=${encodeURIComponent(task.quotationId)}`,
								)}
							>
								{zh ? "打开报价" : "Open quotation"}
							</Link>
						) : task.sampleTarget ? (
							<Link
								className="hover:text-foreground hover:underline"
								href={url(
									`/samples/${encodeURIComponent(task.sampleTarget.sampleId)}?revision=${encodeURIComponent(task.sampleTarget.revisionId)}`,
								)}
							>
								打开样品
							</Link>
						) : task.company ? (
							<RecordLink kind="company" id={task.company.id}>
								{task.company.name}
							</RecordLink>
						) : (
							(task.deal?.name ?? null)
						)
					}
					details={
						<StatusIndicator
							tone={overdue ? "error" : "neutral"}
							label={dueLabel(task)}
						/>
					}
				/>
			))}
		</WorkbenchList>
	);
}

function MoreTasks({
	after,
	...props
}: TaskRowProps & {
	after: { id: string; dueAt: NonNullable<Task["dueAt"]> };
}) {
	const [expanded, setExpanded] = useState(false);
	const trpc = useTRPC();
	const page = useQuery({
		...trpc.dashboard.tasks.queryOptions({
			bucket: props.overdue ? "overdue" : "today",
			cursor: { dueAt: after.dueAt, id: after.id },
		}),
		enabled: expanded,
		refetchInterval: expanded ? 60000 : false,
	});
	if (!expanded || !page.data)
		return (
			<Button
				type="button"
				variant="outline"
				size="sm"
				className="self-start"
				disabled={expanded && page.isFetching}
				onClick={() => (expanded ? void page.refetch() : setExpanded(true))}
			>
				{expanded
					? page.isError
						? "读取失败，重试"
						: "正在加载…"
					: "加载更多"}
			</Button>
		);
	const last = page.data.items.at(-1);
	return (
		<>
			<TaskRows tasks={page.data.items} {...props} />
			{page.data.hasMore && last?.dueAt && (
				<MoreTasks after={{ id: last.id, dueAt: last.dueAt }} {...props} />
			)}
		</>
	);
}

type PrioritySignal =
	RouterOutputs["dashboard"]["insights"]["prioritySignals"][number];
type FocusRow = Pick<
	PrioritySignal,
	| "id"
	| "name"
	| "iconUrl"
	| "iconDarkUrl"
	| "iconTone"
	| "localTimeZone"
	| "overdueDate"
	| "poolDate"
> & {
	dueTaskCount: number | null;
	openOrderCount: number | null;
	nextDueAt: string | null;
	nextDeliveryDate: string | null;
};

function focusCustomers(summary: Summary, signals: PrioritySignal[]) {
	const rows = new Map<string, FocusRow>(
		summary.priorityCustomers.map((row) => [
			row.id,
			{ ...row, overdueDate: null, poolDate: null },
		]),
	);
	for (const signal of signals) {
		const existing = rows.get(signal.id);
		rows.set(signal.id, {
			nextDueAt: null,
			nextDeliveryDate: null,
			dueTaskCount: null,
			openOrderCount: null,
			...existing,
			...signal,
		});
	}
	const keys = [
		"overdueDate",
		"nextDueAt",
		"poolDate",
		"nextDeliveryDate",
	] as const;
	return [...rows.values()]
		.sort((a, b) => {
			for (const key of keys) {
				const left = a[key],
					right = b[key];
				if (left || right)
					return left && right
						? left.localeCompare(right) || a.id.localeCompare(b.id)
						: left
							? -1
							: 1;
			}
			return a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
		})
		.slice(0, 6);
}

export function WorkbenchFocusCustomers({
	summary,
	signals = [],
}: {
	summary: Summary;
	signals?: PrioritySignal[];
}) {
	const { language } = useLanguage();
	const zh = language === "zh";
	const { workday } = summary;
	const priorityCustomers = focusCustomers(summary, signals);
	const day = new Intl.DateTimeFormat(zh ? "zh-CN" : "en-US", {
		timeZone: workday.timeZone,
		month: "short",
		day: "numeric",
	});
	const orderDay = new Intl.DateTimeFormat(zh ? "zh-CN" : "en-US", {
		timeZone: "UTC",
		month: "short",
		day: "numeric",
	});
	const hint =
		"按逾期回款、我的待办截止时间、7 天内将掉公海、预计交货日期排序，同类按日期从早到晚，显示上限为 6。";
	return (
		<Card variant="workbench">
			<CardHeader>
				<CardTitle>
					<span className="flex min-w-0 items-center gap-1">
						{zh ? "重点客户" : "Customers to focus on"}
						<InfoTip label={hint} />
					</span>
				</CardTitle>
			</CardHeader>
			<CardPanel size="auto">
				{priorityCustomers.length === 0 ? (
					<Empty size="compact">
						<EmptyMedia variant="icon">
							<Users aria-hidden />
						</EmptyMedia>
						<EmptyDescription>
							{zh
								? "当前可见客户暂无逾期回款、到期待办、公海提醒或进行中订单"
								: "No visible customers with due tasks or open orders"}
						</EmptyDescription>
					</Empty>
				) : (
					<WorkbenchList>
						{priorityCustomers.map((company) => (
							<WorkbenchListItem
								key={company.id}
								leading={
									<EntityLogo
										src={company.iconUrl}
										darkSrc={company.iconDarkUrl}
										tone={company.iconTone as EntityLogoTone | null}
										name={company.name}
										size="sm"
									/>
								}
								title={
									<RecordLink kind="company" id={company.id}>
										{company.name}
									</RecordLink>
								}
								description={
									company.overdueDate
										? "逾期未收回款 · " +
											orderDay.format(new Date(company.overdueDate))
										: company.poolDate && !company.nextDueAt
											? `即将掉公海 · ${day.format(new Date(company.poolDate))}`
											: zh
												? `${company.dueTaskCount} 项今日或逾期待办 · ${company.openOrderCount} 个进行中订单`
												: `${company.dueTaskCount} due tasks · ${company.openOrderCount} open orders`
								}
								details={
									company.localTimeZone ? (
										<CustomerClock
											timeZone={company.localTimeZone.timeZone}
											inferred={company.localTimeZone.inferred}
											fallback={
												company.nextDueAt
													? `待办截止 ${day.format(new Date(company.nextDueAt))}`
													: null
											}
										/>
									) : company.nextDueAt ? (
										zh ? (
											`待办截止 ${day.format(new Date(company.nextDueAt))}`
										) : (
											`Task due ${day.format(new Date(company.nextDueAt))}`
										)
									) : company.nextDeliveryDate ? (
										zh ? (
											`预计交货 ${orderDay.format(new Date(company.nextDeliveryDate))}`
										) : (
											`Delivery expected ${orderDay.format(new Date(company.nextDeliveryDate))}`
										)
									) : company.overdueDate || company.poolDate ? null : (
										<span className="text-muted-foreground/70">
											{zh ? "交货日期未填写" : "No expected delivery date"}
										</span>
									)
								}
							/>
						))}
					</WorkbenchList>
				)}
			</CardPanel>
		</Card>
	);
}

function CustomerClock({
	timeZone,
	inferred,
	fallback,
}: {
	timeZone: string;
	inferred: boolean;
	fallback: string | null;
}) {
	const now = new Date();
	let time: string;
	try {
		time = zonedDateFormat("zh-CN", {
			timeZone,
			hour: "2-digit",
			minute: "2-digit",
			hourCycle: "h23",
		}).format(now);
	} catch {
		return fallback;
	}
	const working = isBuyerWorkingHours(timeZone, now);
	return (
		<span
			className="flex flex-col items-end gap-0.5"
			title={`客户时区（${timeZone}${inferred ? "，按国家推算" : ""}）`}
			suppressHydrationWarning
		>
			<span
				className={
					working
						? "font-mono font-semibold text-foreground text-sm tabular-nums"
						: "font-mono font-semibold text-muted-foreground text-sm tabular-nums"
				}
				suppressHydrationWarning
			>
				{time}
			</span>
			<StatusIndicator
				tone={working ? "success" : "neutral"}
				label={working ? "工作时间" : "非工作时间"}
			/>
			{fallback ? <span>{fallback}</span> : null}
		</span>
	);
}

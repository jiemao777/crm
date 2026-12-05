"use client";

import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardAction,
	CardDescription,
	CardHeader,
	CardPanel,
	CardTitle,
} from "@crm/ui/components/card";
import { WorkbenchColumns } from "@crm/ui/components/dashboard";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
} from "@crm/ui/components/empty";
import { EmptyCellValue } from "@crm/ui/components/empty-cell";
import {
	SimpleTable,
	type SimpleTableColumn,
	SimpleTableRow,
} from "@crm/ui/components/simple-table";
import { Spinner } from "@crm/ui/components/spinner";
import { TableCell } from "@crm/ui/components/table";
import { WorkbenchMeter } from "@crm/ui/components/workbench-metric";
import { useUiStyle } from "@crm/ui/hooks/use-ui-style";
import { useMutation, useQuery } from "@tanstack/react-query";
import { History } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryState } from "nuqs";
import { useState } from "react";
import { toast } from "sonner";
import { RecordLink } from "@/components/crm/record-sheet/record-link";
import { activityLabel } from "@/components/crm/timeline/activity-icon";
import { useLanguage } from "@/lib/i18n";
import { formatRelativeTime } from "@/lib/i18n-core";
import { mailMessagePath } from "@/lib/mail-message-path";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { LarkActionHub } from "./lark-action-hub";
import {
	LarkCockpitBento,
	LarkFocusCustomers,
	LarkOrdersCard,
	LarkPriorityStrip,
	LarkScheduleActivityCard,
	LarkTeamReportCard,
} from "./lark-cockpit";
import { LarkWorkbenchColumns } from "./lark-workbench";
import { overviewParsers } from "./overview-search-params";
import { useWorkbenchSummary } from "./use-workbench-summary";
import { WorkbenchAgenda } from "./workbench-agenda";
import { WorkbenchCreateTask } from "./workbench-create-item";
import {
	type InsightsPeriod,
	PoolSoonCard,
	ReceivablesCard,
	TeamReportCard,
} from "./workbench-insights";
import {
	WorkbenchFocusCustomers,
	WorkbenchPending,
	WorkbenchTaskPanel,
} from "./workbench-priorities";

type Summary = RouterOutputs["dashboard"]["summary"];

const CELL = "px-3 py-2.5 align-middle";

export function DashboardSummary() {
	const { language } = useLanguage();
	const trpc = useTRPC();
	const cache = useCrmCache();
	const workspaceUrl = useWorkspaceUrl();
	const router = useRouter();
	const access = useAccess();
	const [view] = useQueryState("workbench");
	const [taskTab, setTaskTab] = useState("all");
	const [orderTab, setOrderTab] = useState<"fulfillment" | "payments">(
		"fulfillment",
	);
	const [period, setPeriod] = useState<InsightsPeriod>("month");
	const { uiStyle } = useUiStyle();

	const [scope] = useQueryState("scope", overviewParsers.scope);
	const overviewHref =
		workspaceUrl() + (scope === "everyone" ? "?scope=everyone" : "");
	const tasksHref =
		overviewHref + (scope === "everyone" ? "&" : "?") + "workbench=tasks";
	const summaryQuery = useWorkbenchSummary(
		uiStyle === "lark" && view !== "tasks",
	);

	const insightsQuery = useQuery({
		...trpc.dashboard.insights.queryOptions({
			scope,
			period,
			...(uiStyle === "lark" ? { actionHub: true } : {}),
		}),
		placeholderData: (previous) => previous,
		refetchInterval: 5 * 60000,
		staleTime: 60000,
	});
	const mailSummaryQuery = useQuery({
		...trpc.mailWork.summary.queryOptions(),
		refetchInterval: 60000,
		enabled: uiStyle === "lark",
	});
	const insights =
		insightsQuery.data?.scope === scope ? insightsQuery.data : undefined;

	const complete = useMutation(
		trpc.activities.complete.mutationOptions({
			onSuccess: () => cache.activity(),
			onError: (error) => toast.error(error.message),
		}),
	);

	const summary = summaryQuery.data;

	if (!summary) {
		if (summaryQuery.isError) {
			return (
				<Card variant="workbench">
					<CardHeader>
						<CardTitle>
							{language === "zh" ? "工作台暂时不可用" : "Workbench unavailable"}
						</CardTitle>
						<CardDescription>{summaryQuery.error.message}</CardDescription>
					</CardHeader>
					<Button variant="outline" onClick={() => summaryQuery.refetch()}>
						{language === "zh" ? "重试" : "Try again"}
					</Button>
				</Card>
			);
		}
		return (
			<div className="flex flex-1 justify-center py-12">
				<Spinner />
			</div>
		);
	}

	if (view === "tasks") {
		return (
			<Card variant="workbench" className="mx-auto w-full max-w-7xl">
				<CardHeader>
					<CardTitle>
						{language === "en" ? "My tasks due today and overdue" : "今日待办"}
					</CardTitle>
					<CardAction className="flex-wrap">
						{access.can("company", "read") &&
							access.can("followup", "create") && <WorkbenchCreateTask />}
						<Button asChild variant="outline" size="sm">
							<Link href={overviewHref}>
								{language === "en" ? "Back to overview" : "返回工作台"}
							</Link>
						</Button>
					</CardAction>
				</CardHeader>
				<CardPanel>
					<WorkbenchTaskPanel
						overdue
						today
						summary={summary}
						completing={complete.isPending}
						onComplete={(id) => complete.mutate({ id, completed: true })}
					/>
				</CardPanel>
			</Card>
		);
	}
	const items = [
		...(insights?.team
			? [
					{
						key: "team",
						column: "left" as const,
						children: (
							<TeamReportCard
								team={insights.team}
								period={period}
								onPeriod={setPeriod}
							/>
						),
					},
				]
			: []),
		{ key: "agenda", column: "right" as const, children: <WorkbenchAgenda /> },
		{
			key: "pending",
			column: "left" as const,
			children: (
				<WorkbenchPending
					heading={
						uiStyle === "lark"
							? language === "en"
								? "Reminders and rules"
								: "提醒与规则"
							: undefined
					}
					picked={taskTab}
					inboundMail={insights?.inboundMail}
					setPicked={setTaskTab}
					summary={summary}
					completing={complete.isPending}
					onComplete={(id) => complete.mutate({ id, completed: true })}
				/>
			),
		},
		...(insights
			? [
					{
						key: "receivables",
						column: "right" as const,
						children: (
							<ReceivablesCard
								receivables={insights.receivables}
								showMetrics={uiStyle !== "lark"}
								everyone={scope === "everyone"}
							/>
						),
					},
				]
			: []),
		...(insights?.poolSoon
			? [
					{
						key: "poolSoon",
						column: "right" as const,
						children: (
							<PoolSoonCard
								pool={insights.poolSoon}
								everyone={scope === "everyone"}
							/>
						),
					},
				]
			: []),
		{
			key: "timeliness",
			column: "right" as const,
			children: (
				<TimelinessCard summary={summary} showFollowUp={uiStyle !== "lark"} />
			),
		},
		{
			key: "focus",
			column: "left" as const,
			children: (
				<WorkbenchFocusCustomers
					summary={summary}
					signals={insights?.prioritySignals}
				/>
			),
		},
		{
			key: "activity",
			column: "left" as const,
			children: (
				<RecentActivityCard
					summary={summary}
					customersHref={workspaceUrl("/companies")}
				/>
			),
		},
	];

	if (uiStyle === "lark") {
		const preview = insights?.inboundMail;
		const latestIncoming =
			mailSummaryQuery.data?.needsReply === 0 && preview?.source === "recent"
				? preview.items[0]
				: undefined;
		const singleReply =
			mailSummaryQuery.data?.needsReply === 1 &&
			preview?.source === "queue" &&
			preview.items.length === 1
				? preview.items[0]
				: undefined;
		const targetMessage = latestIncoming ?? singleReply;
		const replyQueueHref = workspaceUrl("/mail?queue=reply");
		const mailHref = targetMessage
			? workspaceUrl(mailMessagePath(targetMessage))
			: replyQueueHref;
		const missingInsights = insightsQuery.error?.data?.code === "NOT_FOUND";
		const insightsStatus = missingInsights
			? "当前服务版本未提供经营数据"
			: insightsQuery.isError
				? "暂时无法读取"
				: "加载中";
		const showPoolCard =
			Boolean(insights?.poolSoon) &&
			((insights?.customerStats?.poolRuleEnabledCount ?? 0) > 0 ||
				(insights?.poolSoon?.total ?? 0) > 0);
		const larkItems = [
			{
				key: "pending",
				column: "left" as const,
				children: (
					<LarkActionHub
						summary={summary}
						insights={insights}
						insightsError={insightsQuery.isError}
						retry={() => void insightsQuery.refetch()}
						replyCount={mailSummaryQuery.data?.needsReply}
						reminders={items.find((item) => item.key === "pending")?.children}
					/>
				),
			},
			{
				key: "focus",
				column: "left" as const,
				children: (
					<LarkFocusCustomers
						summary={summary}
						signals={insights?.prioritySignals}
					/>
				),
			},
			...(insights
				? [
						{
							key: "orders",
							column: "right" as const,
							children: (
								<LarkOrdersCard
									insights={insights}
									everyone={scope === "everyone"}
									activeTab={orderTab}
									onTabChange={setOrderTab}
								/>
							),
						},
					]
				: []),
			...(showPoolCard && insights?.poolSoon
				? [
						{
							key: "poolSoon",
							column: "right" as const,
							children: (
								<div id="workbench-pool">
									<PoolSoonCard
										pool={insights.poolSoon}
										everyone={scope === "everyone"}
									/>
								</div>
							),
						},
					]
				: []),
			{
				key: "agenda",
				column: "right" as const,
				children: <LarkScheduleActivityCard summary={summary} />,
			},
		];
		return (
			<div
				data-slot="lark-workbench"
				className="flex w-full min-w-0 flex-col gap-4"
			>
				<LarkPriorityStrip
					summary={summary}
					insights={insights}
					mailNeedsReply={mailSummaryQuery.data?.needsReply}
					latestIncomingHref={latestIncoming ? mailHref : undefined}
					replyQueueHref={replyQueueHref}
					onOpenMail={() => router.push(mailHref)}
					onOpenTasks={() => router.push(tasksHref)}
					onOpenOrderTab={setOrderTab}
				/>
				<LarkCockpitBento
					summary={summary}
					insights={insights}
					insightsStatus={insightsStatus}
					mailNeedsReply={mailSummaryQuery.data?.needsReply}
					mailHref={mailHref}
					tasksHref={tasksHref}
				/>
				{insightsQuery.isError && !missingInsights ? (
					<div
						role="alert"
						className="flex flex-wrap items-center gap-2 text-sm"
					>
						经营数据暂时无法读取
						<Button
							variant="outline"
							size="sm"
							onClick={() => void insightsQuery.refetch()}
						>
							重试
						</Button>
					</div>
				) : null}
				{insights?.team ? (
					<div data-workbench-section="team" className="min-w-0">
						<LarkTeamReportCard
							team={insights.team}
							period={period}
							onPeriod={setPeriod}
						/>
					</div>
				) : null}
				<LarkWorkbenchColumns items={larkItems} />
			</div>
		);
	}

	return (
		<div className="mx-auto flex w-full max-w-7xl flex-col gap-4">
			<WorkbenchColumns items={items} />
		</div>
	);
}

function TimelinessCard({
	summary,
	showFollowUp,
}: {
	summary: Summary;
	showFollowUp: boolean;
}) {
	const { t } = useLanguage();
	const items = [
		...(showFollowUp
			? [
					{
						key: "followUp",
						label: t("dashboard.followUpTimeliness"),
						rates: summary.timeliness.followUp,
					},
				]
			: []),
		{
			key: "mailReply",
			label: t("dashboard.mailReplyTimeliness"),
			rates: summary.timeliness.mailReply,
		},
	];
	return (
		<Card variant="workbench">
			<CardHeader>
				<CardTitle>{t("dashboard.timeliness")}</CardTitle>
				<CardDescription>
					{t("dashboard.timelinessWindow", {
						days: summary.timeliness.windowDays,
					})}
				</CardDescription>
			</CardHeader>
			<CardPanel size="auto">
				<div className="flex flex-col gap-4">
					{items.map((item) => (
						<div key={item.key} className="flex flex-col gap-0.5">
							<span className="text-muted-foreground text-xs">
								{item.label}
							</span>
							<span className="font-mono font-semibold text-xl tabular-nums">
								{item.rates.rate === null
									? "—"
									: `${Math.round(item.rates.rate * 100)}%`}
							</span>
							<WorkbenchMeter
								value={item.rates.rate}
								label={item.label}
								className="my-1"
							/>
							<span className="text-muted-foreground text-xs">
								{t("dashboard.timelinessCounts", {
									onTime: item.rates.onTime,
									late: item.rates.late,
									overdue: item.rates.overdue,
								})}
							</span>
						</div>
					))}
				</div>
			</CardPanel>
		</Card>
	);
}

function RecentActivityCard({
	summary,
	customersHref,
}: {
	summary: Summary;
	customersHref: string;
}) {
	const { language, t } = useLanguage();
	const { recentActivity } = summary;
	const mine = summary.scope === "me";
	const columns: SimpleTableColumn[] = [
		{ header: t("dashboard.activity") },
		{
			header: t("common.company"),
			width: "w-44",
			className: "hidden md:table-cell",
		},
		{
			header: t("dashboard.who"),
			width: "w-32",
			className: "hidden md:table-cell",
		},
		{ header: t("dashboard.when"), width: "w-20", align: "right" },
	];
	return (
		<Card variant="workbench">
			<CardHeader>
				<CardTitle>
					{mine
						? t("dashboard.yourRecentActivity")
						: t("dashboard.recentActivity")}
				</CardTitle>
				<CardAction>
					<Button asChild variant="contrast" size="sm">
						<Link href={customersHref}>{t("dashboard.allCustomers")}</Link>
					</Button>
				</CardAction>
			</CardHeader>
			<CardPanel size="auto">
				{recentActivity.length === 0 ? (
					<Empty>
						<EmptyHeader>
							<EmptyMedia variant="icon">
								<History aria-hidden />
							</EmptyMedia>
							<EmptyDescription>{t("dashboard.noActivity")}</EmptyDescription>
						</EmptyHeader>
					</Empty>
				) : (
					<SimpleTable variant="panel" surface="popover" columns={columns}>
						{recentActivity.map((entry) => (
							<SimpleTableRow key={entry.id}>
								<TableCell className={CELL}>
									<span className="truncate">
										{entry.subject ?? activityLabel(entry.type, language)}
									</span>
								</TableCell>
								<TableCell className={`${CELL} hidden md:table-cell`}>
									{entry.company ? (
										<RecordLink kind="company" id={entry.company.id}>
											{entry.company.name}
										</RecordLink>
									) : (
										<EmptyCellValue />
									)}
								</TableCell>
								<TableCell
									className={`${CELL} hidden truncate text-muted-foreground md:table-cell`}
								>
									{entry.createdBy.name}
								</TableCell>
								<TableCell
									className={`${CELL} text-right text-muted-foreground`}
								>
									<span suppressHydrationWarning>
										{formatRelativeTime(entry.createdAt, language)}
									</span>
								</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
				)}
			</CardPanel>
		</Card>
	);
}

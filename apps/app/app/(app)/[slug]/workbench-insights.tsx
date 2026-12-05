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
import { Empty, EmptyDescription, EmptyMedia } from "@crm/ui/components/empty";
import { StatusIndicator } from "@crm/ui/components/status-indicator";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { ToggleGroup, ToggleGroupItem } from "@crm/ui/components/toggle-group";
import {
	WorkbenchList,
	WorkbenchListItem,
} from "@crm/ui/components/workbench-list";
import {
	WorkbenchMeter,
	WorkbenchMetric,
	WorkbenchMetricGrid,
} from "@crm/ui/components/workbench-metric";
import { formatMoneyCompact } from "@crm/ui/lib/format";
import { ArrowDown, CircleCheck, Wallet } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { RecordLink } from "@/components/crm/record-sheet/record-link";
import { InfoTip } from "@/components/info-tip";
import { formatBusinessCalendarDay } from "@/lib/business-date";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

type Insights = RouterOutputs["dashboard"]["insights"];
type Receivables = Insights["receivables"];
type PoolSoon = NonNullable<Insights["poolSoon"]>;
type Team = NonNullable<Insights["team"]>;
type TeamRow = Team["rows"][number];
export type InsightsPeriod = Team["period"];

const DAY_MS = 24 * 60 * 60 * 1000;

const PAYMENT_KIND: Record<string, string> = {
	DEPOSIT: "定金",
	BALANCE: "尾款",
	INSTALLMENT: "分期",
};

const PERIOD_LABEL: Record<InsightsPeriod, string> = {
	week: "近 7 天",
	month: "本月",
	"30d": "近 30 天",
};

const cnyCompact = new Intl.NumberFormat("zh-CN", {
	style: "currency",
	currency: "CNY",
	notation: "compact",
	maximumFractionDigits: 1,
});

function cny(cents: number) {
	return cnyCompact.format(cents / 100);
}

function daysUntil(iso: string, now = Date.now()) {
	return Math.max(Math.ceil((new Date(iso).getTime() - now) / DAY_MS), 0);
}

function percent(rate: number | null) {
	return rate === null ? "—" : `${Math.round(rate * 100)}%`;
}

export function ReceivablesCard({
	receivables,
	everyone,
	showMetrics = true,
}: {
	receivables: Receivables;
	showMetrics?: boolean;
	everyone: boolean;
}) {
	const workspaceUrl = useWorkspaceUrl();
	const now = Date.now();
	return (
		<Card variant="workbench">
			<CardHeader>
				<CardTitle>
					<span className="flex min-w-0 items-center gap-1">
						回款情况
						<InfoTip label="按订单汇率折算为人民币，不含已取消订单和公海客户订单。本月已回款只统计在 CRM 登记了回款日期的记录。" />
					</span>
				</CardTitle>
				<CardAction>
					<Button asChild variant="contrast" size="sm">
						<Link href={workspaceUrl("/orders")}>订单</Link>
					</Button>
				</CardAction>
			</CardHeader>
			<CardPanel size="auto">
				<div className="flex flex-col gap-3">
					{showMetrics ? (
						<WorkbenchMetricGrid>
							<WorkbenchMetric
								label="待回款"
								value={cny(receivables.outstandingCents)}
								tone={receivables.outstandingCents > 0 ? "warning" : "muted"}
								hint={
									receivables.unconvertedCount
										? `${receivables.orderCount} 笔订单，${receivables.unconvertedCount} 笔缺汇率未计入`
										: `${receivables.orderCount} 笔订单`
								}
							/>
							<WorkbenchMetric
								label="本月已回款"
								value={cny(receivables.receivedThisMonthCents)}
								tone={
									receivables.receivedThisMonthCents > 0 ? "default" : "muted"
								}
								hint={
									receivables.overdueCount
										? `${receivables.overdueCount} 期已过期未收`
										: "没有过期未收的期次"
								}
							/>
						</WorkbenchMetricGrid>
					) : null}
					<div className="flex flex-col gap-1">
						<span className="text-muted-foreground text-xs">
							14 天内到期及已过期的付款期次
						</span>
						{receivables.upcoming.length === 0 ? (
							<Empty size="compact">
								<EmptyMedia variant="icon">
									<Wallet aria-hidden />
								</EmptyMedia>
								<EmptyDescription>
									没有填写了预计日期、尚未收款的期次
								</EmptyDescription>
							</Empty>
						) : (
							<WorkbenchList>
								{receivables.upcoming.map((payment) => (
									<WorkbenchListItem
										key={payment.id}
										leading={
											<span
												className={
													payment.overdue
														? "w-11 shrink-0 font-mono text-warning text-xs tabular-nums"
														: "w-11 shrink-0 font-mono text-muted-foreground text-xs tabular-nums"
												}
											>
												{payment.expectedAt
													? formatBusinessCalendarDay(payment.expectedAt)
													: "—"}
											</span>
										}
										title={
											<RecordLink kind="company" id={payment.company.id}>
												{payment.company.name}
											</RecordLink>
										}
										description={`${payment.order.orderNumber} · ${PAYMENT_KIND[payment.kind] ?? "回款"}${everyone && payment.owner ? ` · ${payment.owner.name}` : ""}`}
										details={
											!showMetrics ? (
												<div className="flex flex-col items-end gap-1">
													<span className="text-sm font-semibold text-foreground tabular-nums">
														{formatMoneyCompact(
															payment.amountCents,
															payment.currency,
														)}
													</span>
													{payment.expectedAt ? (
														<StatusIndicator
															tone={payment.overdue ? "error" : "neutral"}
															label={
																payment.overdue
																	? `已过期 ${Math.max(Math.floor((now - new Date(payment.expectedAt).getTime()) / DAY_MS), 1)} 天`
																	: `${daysUntil(payment.expectedAt, now)} 天后到期`
															}
														/>
													) : null}
												</div>
											) : payment.overdue && payment.expectedAt ? (
												<StatusIndicator
													tone="warning"
													label={`已过期 ${Math.max(Math.floor((now - new Date(payment.expectedAt).getTime()) / DAY_MS), 1)} 天`}
												/>
											) : (
												<span className="font-mono text-foreground tabular-nums">
													{formatMoneyCompact(
														payment.amountCents,
														payment.currency,
													)}
												</span>
											)
										}
									/>
								))}
							</WorkbenchList>
						)}
					</div>
				</div>
			</CardPanel>
		</Card>
	);
}

export function PoolSoonCard({
	pool,
	everyone,
}: {
	pool: PoolSoon;
	everyone: boolean;
}) {
	const workspaceUrl = useWorkspaceUrl();
	const now = Date.now();
	return (
		<Card variant="workbench">
			<CardHeader>
				<CardTitle>
					<span className="flex min-w-0 items-center gap-1">
						即将掉入公海
						<InfoTip label="按当前启用的公海规则预测 7 天内会被收回公海的私海客户。及时跟进可以避免被收回。" />
					</span>
				</CardTitle>
				<CardDescription>
					7 天内预计转入公海的客户数 {pool.total}
				</CardDescription>
				{pool.total > pool.rows.length ? (
					<CardAction>
						<Button asChild variant="contrast" size="sm">
							<Link href={workspaceUrl("/companies?view=poolSoon")}>
								查看全部
							</Link>
						</Button>
					</CardAction>
				) : null}
			</CardHeader>
			<CardPanel size="auto">
				{pool.rows.length === 0 ? (
					<Empty size="compact">
						<EmptyMedia variant="icon">
							<CircleCheck aria-hidden />
						</EmptyMedia>
						<EmptyDescription>暂时不用担心客户被收回公海</EmptyDescription>
					</Empty>
				) : (
					<WorkbenchList>
						{pool.rows.map((company) => {
							const days = daysUntil(company.dueAt, now);
							return (
								<WorkbenchListItem
									key={company.id}
									leading={
										<span
											className={
												days <= 3
													? "w-12 shrink-0 font-mono font-semibold text-lg text-warning tabular-nums"
													: "w-12 shrink-0 font-mono font-semibold text-lg tabular-nums"
											}
										>
											{days}
											<span className="ml-0.5 font-sans font-normal text-xs">
												天
											</span>
										</span>
									}
									title={
										<RecordLink kind="company" id={company.id}>
											{company.name}
										</RecordLink>
									}
									description={[
										company.lastActivityAt
											? `最后往来 ${Math.floor((now - new Date(company.lastActivityAt).getTime()) / DAY_MS)} 天前`
											: "没有往来记录",
										everyone && company.owner ? company.owner.name : null,
									]
										.filter(Boolean)
										.join(" · ")}
								/>
							);
						})}
					</WorkbenchList>
				)}
			</CardPanel>
		</Card>
	);
}

type SortKey =
	| "followUp"
	| "mailReply"
	| "newCustomers"
	| "newFollowUps"
	| "orderCents"
	| "outstandingCents"
	| "poolSoon";

const SORT_VALUE: Record<SortKey, (row: TeamRow) => number> = {
	followUp: (row) => row.followUp.rate ?? -1,
	mailReply: (row) => row.mailReply.rate ?? -1,
	newCustomers: (row) => row.newCustomers,
	newFollowUps: (row) => row.newFollowUps,
	orderCents: (row) => row.orderCents,
	outstandingCents: (row) => row.outstandingCents,
	poolSoon: (row) => row.poolSoon,
};

const COLUMNS: { key: SortKey; label: string }[] = [
	{ key: "followUp", label: "跟进及时率" },
	{ key: "mailReply", label: "邮件及时回复率" },
	{ key: "newCustomers", label: "新建客户" },
	{ key: "newFollowUps", label: "新建跟进" },
	{ key: "orderCents", label: "订单金额" },
	{ key: "outstandingCents", label: "待回款" },
	{ key: "poolSoon", label: "将掉公海" },
];

function RateCell({ rate }: { rate: number | null }) {
	const low = rate !== null && rate < 0.7;
	return (
		<span className="inline-flex items-center justify-end gap-2">
			<WorkbenchMeter
				value={rate}
				tone={low ? "warning" : "primary"}
				label={percent(rate)}
				className="w-14"
			/>
			<span
				className={
					low
						? "w-10 font-mono text-warning tabular-nums"
						: "w-10 font-mono tabular-nums"
				}
			>
				{percent(rate)}
			</span>
		</span>
	);
}

export function TeamReportCard({
	team,
	period,
	onPeriod,
}: {
	team: Team;
	period: InsightsPeriod;
	onPeriod: (period: InsightsPeriod) => void;
}) {
	const [sort, setSort] = useState<SortKey>("orderCents");
	const rows = useMemo(
		() =>
			[...team.rows].sort(
				(a, b) =>
					SORT_VALUE[sort](b) - SORT_VALUE[sort](a) ||
					a.user.name.localeCompare(b.user.name),
			),
		[team.rows, sort],
	);
	const totals = team.rows.reduce(
		(sum, row) => ({
			newCustomers: sum.newCustomers + row.newCustomers,
			newFollowUps: sum.newFollowUps + row.newFollowUps,
			orderCents: sum.orderCents + row.orderCents,
			outstandingCents: sum.outstandingCents + row.outstandingCents,
			poolSoon: sum.poolSoon + row.poolSoon,
		}),
		{
			newCustomers: 0,
			newFollowUps: 0,
			orderCents: 0,
			outstandingCents: 0,
			poolSoon: 0,
		},
	);
	const unconverted = team.rows.reduce(
		(sum, row) => sum + row.unconvertedOrders,
		0,
	);
	return (
		<Card variant="workbench">
			<CardHeader>
				<CardTitle>
					<span className="flex min-w-0 items-center gap-1">
						团队工作报告
						<InfoTip
							label={`${team.scope === "all" ? "所有在职成员" : "你管理的部门成员"}。及时率、新建客户、新建跟进和订单金额统计${PERIOD_LABEL[period]}；待回款为当前余额。新建客户按当前负责人归属，新建跟进按创建人统计（不含同步邮件）；订单按负责人归属，按订单汇率折算为人民币${unconverted ? `，${unconverted} 笔订单缺汇率未计入` : ""}。`}
						/>
					</span>
				</CardTitle>
				<CardDescription>
					{team.scope === "all" ? "全公司" : "我管理的部门"} ·{" "}
					{team.rows.length} 人
				</CardDescription>
				<CardAction>
					<ToggleGroup
						type="single"
						variant="outline"
						size="sm"
						spacing={0}
						value={period}
						onValueChange={(next) => {
							if (next === "week" || next === "month" || next === "30d")
								onPeriod(next);
						}}
						aria-label="统计周期"
					>
						{(["week", "month", "30d"] as const).map((value) => (
							<ToggleGroupItem key={value} value={value}>
								{PERIOD_LABEL[value]}
							</ToggleGroupItem>
						))}
					</ToggleGroup>
				</CardAction>
			</CardHeader>
			<CardPanel size="auto">
				<div className="flex flex-col gap-4">
					<WorkbenchMetricGrid columns={5}>
						<WorkbenchMetric
							label={`新建客户 · ${PERIOD_LABEL[period]}`}
							value={totals.newCustomers}
						/>
						<WorkbenchMetric
							label={`新建跟进 · ${PERIOD_LABEL[period]}`}
							value={totals.newFollowUps}
						/>
						<WorkbenchMetric
							label={`订单金额 · ${PERIOD_LABEL[period]}`}
							value={cny(totals.orderCents)}
							tone="primary"
						/>
						<WorkbenchMetric
							label="待回款"
							value={cny(totals.outstandingCents)}
							tone={totals.outstandingCents > 0 ? "warning" : "muted"}
						/>
						<WorkbenchMetric
							label="7 天内将掉公海"
							value={totals.poolSoon}
							tone={totals.poolSoon > 0 ? "warning" : "muted"}
						/>
					</WorkbenchMetricGrid>
					<div className="overflow-x-auto">
						<Table className="text-sm">
							<TableHeader>
								<TableRow>
									<TableHead className="text-xs">成员</TableHead>
									{COLUMNS.map((column) => (
										<TableHead
											key={column.key}
											className="text-right text-xs"
											aria-sort={sort === column.key ? "descending" : "none"}
										>
											<button
												type="button"
												onClick={() => setSort(column.key)}
												className={
													sort === column.key
														? "inline-flex items-center gap-1 whitespace-nowrap font-medium text-primary"
														: "inline-flex items-center gap-1 whitespace-nowrap hover:text-foreground"
												}
											>
												{column.label}
												{sort === column.key ? (
													<ArrowDown className="size-3" aria-hidden />
												) : null}
											</button>
										</TableHead>
									))}
								</TableRow>
							</TableHeader>
							<TableBody>
								{rows.map((row) => (
									<TableRow key={row.user.id}>
										<TableCell className="whitespace-nowrap font-medium">
											{row.user.name}
										</TableCell>
										<TableCell className="text-right">
											<RateCell rate={row.followUp.rate} />
										</TableCell>
										<TableCell className="text-right">
											<RateCell rate={row.mailReply.rate} />
										</TableCell>
										<TableCell className="text-right font-mono tabular-nums">
											{row.newCustomers}
										</TableCell>
										<TableCell className="text-right font-mono tabular-nums">
											{row.newFollowUps}
										</TableCell>
										<TableCell className="whitespace-nowrap text-right font-mono font-semibold tabular-nums">
											{cny(row.orderCents)}
										</TableCell>
										<TableCell className="whitespace-nowrap text-right font-mono tabular-nums">
											{cny(row.outstandingCents)}
										</TableCell>
										<TableCell
											className={
												row.poolSoon > 0
													? "text-right font-mono text-warning tabular-nums"
													: "text-right font-mono text-muted-foreground tabular-nums"
											}
										>
											{row.poolSoon}
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</div>
				</div>
			</CardPanel>
		</Card>
	);
}

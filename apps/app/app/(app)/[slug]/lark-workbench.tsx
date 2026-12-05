"use client";

import {
	WorkbenchMeter,
	workbenchMetricClass,
} from "@crm/ui/components/workbench-metric";
import {
	Gauge,
	ListChecks,
	type LucideIcon,
	Wallet,
	WalletCards,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { useFinanceAccess } from "@/components/finance/finance-ui";
import type { RouterOutputs } from "@/lib/trpc/types";
import { customerTaskRuleAccess, useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

type Summary = RouterOutputs["dashboard"]["summary"];
type Insights = RouterOutputs["dashboard"]["insights"];

const cnyCompact = new Intl.NumberFormat("zh-CN", {
	style: "currency",
	currency: "CNY",
	notation: "compact",
	maximumFractionDigits: 1,
});

function cny(cents: number) {
	return cnyCompact.format(cents / 100);
}

function Kpi({
	icon: Icon,
	label,
	href,
	onOpen,
	action,
	value,
	hint,
	children,
}: {
	icon: LucideIcon;
	label: string;
	href?: string;
	onOpen?: () => void;
	action: string;
	value: string;
	hint: string;
	children?: ReactNode;
}) {
	const content = (
		<>
			<div className="flex items-center gap-2">
				<span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
					<Icon className="size-4" aria-hidden />
				</span>
				<span className="truncate font-medium text-muted-foreground text-xs">
					{label}
				</span>
			</div>
			<span className="truncate font-semibold text-[26px]/[34px] tabular-nums tracking-[-0.02em]">
				{value}
			</span>
			{children}
			<span className="truncate text-muted-foreground text-xs" title={hint}>
				{hint}
			</span>
		</>
	);
	const props = {
		"data-slot": "lark-kpi",
		className: workbenchMetricClass(Boolean(href || onOpen)),
	};
	const name = [label, value, action].join("，");
	if (href)
		return (
			<Link href={href} aria-label={name} {...props}>
				{content}
			</Link>
		);
	if (onOpen)
		return (
			<button type="button" aria-label={name} onClick={onOpen} {...props}>
				{content}
			</button>
		);
	return <div {...props}>{content}</div>;
}

export function LarkKpiStrip({
	summary,
	insights,
	insightsStatus,
	onOpenTasks,
}: {
	onOpenTasks: () => void;
	insightsStatus: string;
	summary: Summary;
	insights: Insights | undefined;
}) {
	const url = useWorkspaceUrl();
	const finance = useFinanceAccess();
	const rules = customerTaskRuleAccess(useAccess().permission);
	const pending = summary.todayTaskCount + summary.overdueTaskCount;
	const receivables = insights?.receivables;
	const followUp = summary.timeliness.followUp;
	const own = summary.scope === "everyone" ? "我的" : "";
	const team = summary.scope === "everyone" ? "团队" : "";
	return (
		<div
			data-slot="lark-kpi-strip"
			className="grid grid-cols-2 gap-3 min-[1101px]:grid-cols-4"
		>
			<Kpi
				icon={ListChecks}
				onOpen={onOpenTasks}
				action="打开我的任务"
				label={`${own}待处理任务`}
				value={String(pending)}
				hint={`今日到期 ${summary.todayTaskCount} 项 · 已逾期 ${summary.overdueTaskCount} 项`}
			/>
			<Kpi
				icon={Wallet}
				href={finance.reportRead ? url("/finance/receivables") : undefined}
				action="查看应收报表"
				label={`${team}待回款`}
				value={receivables ? cny(receivables.outstandingCents) : "—"}
				hint={
					receivables
						? `${receivables.orderCount} 笔订单${receivables.unconvertedCount ? `，${receivables.unconvertedCount} 笔缺汇率未计入` : ""}`
						: insightsStatus
				}
			/>
			<Kpi
				icon={WalletCards}
				href={finance.receiptRead ? url("/receipts") : undefined}
				action="查看收款列表"
				label={`${team}本月已回款`}
				value={receivables ? cny(receivables.receivedThisMonthCents) : "—"}
				hint={
					receivables
						? receivables.overdueCount
							? `${receivables.overdueCount} 期已过期未收`
							: "没有过期未收的期次"
						: insightsStatus
				}
			/>
			<Kpi
				icon={Gauge}
				href={rules.read && rules.manage ? url("/settings/tasks") : undefined}
				action="查看任务规则"
				label={`${own}跟进及时率`}
				value={
					followUp.rate === null ? "—" : `${Math.round(followUp.rate * 100)}%`
				}
				hint={`近 ${summary.timeliness.windowDays} 天 · 按时 ${followUp.onTime} · 逾期 ${followUp.late} · 未完成 ${followUp.overdue}`}
			>
				<WorkbenchMeter value={followUp.rate} label="跟进及时率" />
			</Kpi>
		</div>
	);
}

export function LarkWorkbenchColumns({
	items,
}: {
	items: Array<{
		key: string;
		column: "left" | "right";
		children: ReactNode;
	}>;
}) {
	return (
		<div
			data-slot="lark-workbench-columns"
			className="grid grid-cols-1 items-start gap-4 min-[1101px]:grid-cols-[minmax(0,1.65fr)_minmax(300px,1fr)]"
		>
			{(["left", "right"] as const).map((column) => (
				<div key={column} className="flex min-w-0 flex-col gap-4">
					{items
						.filter((item) => item.column === column)
						.map((item) => (
							<div
								key={item.key}
								data-workbench-section={item.key}
								className="min-w-0"
							>
								{item.children}
							</div>
						))}
				</div>
			))}
		</div>
	);
}

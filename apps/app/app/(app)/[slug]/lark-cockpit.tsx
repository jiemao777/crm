"use client";

import { zonedDateFormat } from "@crm/db/zoned-date-format";
import { Empty, EmptyDescription, EmptyMedia } from "@crm/ui/components/empty";
import {
	EntityLogo,
	type EntityLogoTone,
} from "@crm/ui/components/entity-logo";
import { StatusIndicator } from "@crm/ui/components/status-indicator";
import { formatMoneyCompact } from "@crm/ui/lib/format";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
	ArrowDown,
	ArrowUpRight,
	Calendar,
	ChevronLeft,
	ChevronRight,
	History,
	ListChecks,
	Mail,
	Package,
	Plus,
	Sparkles,
	TrendingUp,
	Users,
	Wallet,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { RecordLink } from "@/components/crm/record-sheet/record-link";
import { activityLabel } from "@/components/crm/timeline/activity-icon";
import { useFinanceAccess } from "@/components/finance/finance-ui";
import {
	formatBusinessCalendarDay,
	SHANGHAI_TIME_ZONE,
	shanghaiDate,
} from "@/lib/business-date";
import { useLanguage } from "@/lib/i18n";
import { formatRelativeTime } from "@/lib/i18n-core";
import { isBuyerWorkingHours } from "@/lib/timezones";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import type { InsightsPeriod } from "./workbench-insights";

const CreateSchedule = dynamic(() =>
	import("@/components/crm/customer-schedule-create").then(
		(m) => m.CustomerScheduleCreate,
	),
);

type Summary = RouterOutputs["dashboard"]["summary"];
type Insights = RouterOutputs["dashboard"]["insights"];
type TrendPoint = Insights["trends"]["months6"][number];
type PrioritySignal = Insights["prioritySignals"][number];
type Team = NonNullable<Insights["team"]>;
type TeamRow = Team["rows"][number];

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

const WEEKDAY_LABELS = ["一", "二", "三", "四", "五", "六", "日"];

const AVATAR_TONES = [
	"bg-blue-600",
	"bg-emerald-600",
	"bg-amber-600",
	"bg-violet-600",
	"bg-cyan-600",
	"bg-rose-600",
];

const shortDay = new Intl.DateTimeFormat("zh-CN", {
	month: "2-digit",
	day: "2-digit",
});

const cnyCompact = new Intl.NumberFormat("zh-CN", {
	style: "currency",
	currency: "CNY",
	notation: "compact",
	maximumFractionDigits: 1,
});

function cny(cents: number) {
	return cnyCompact.format(cents / 100);
}

function wan(cents: number) {
	return Number((cents / 1000000).toFixed(1));
}

function daysUntil(iso: string, now = Date.now()) {
	return Math.max(Math.ceil((new Date(iso).getTime() - now) / DAY_MS), 0);
}

function scrollAndFocus(id: string) {
	const el = document.getElementById(id);
	if (!el) return;
	el.scrollIntoView({ behavior: "smooth", block: "center" });
}

function localDayKey(date: Date) {
	return [
		date.getFullYear(),
		String(date.getMonth() + 1).padStart(2, "0"),
		String(date.getDate()).padStart(2, "0"),
	].join("-");
}

function addLocalDays(date: Date, n: number) {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n, 12);
}

function avatarTone(name: string) {
	let hash = 0;
	for (let i = 0; i < name.length; i += 1) hash += name.charCodeAt(i);
	return AVATAR_TONES[hash % AVATAR_TONES.length] ?? "bg-blue-600";
}

function percentText(rate: number | null) {
	return rate === null ? "—" : `${Math.round(rate * 100)}%`;
}

const CARD_CLASS =
	"rounded-[14px] border border-border bg-card p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-colors";

const SEG_WRAP = "inline-flex shrink-0 rounded-lg bg-muted p-[3px] text-xs";

const SEG_ITEM =
	"h-6 cursor-pointer whitespace-nowrap rounded-md px-2.5 font-medium text-muted-foreground transition data-[active=true]:bg-card data-[active=true]:font-semibold data-[active=true]:text-foreground data-[active=true]:shadow-[0_1px_3px_rgba(15,23,42,0.10)]";

export const TRUNCATE_LINK =
	"min-w-0 flex-1 overflow-hidden [&_a]:block [&_a]:max-w-full [&_a]:truncate [&_button]:block [&_button]:max-w-full [&_button]:truncate";

export function LarkPriorityStrip({
	summary,
	insights,
	mailNeedsReply,
	latestIncomingHref,
	replyQueueHref,
	onOpenMail,
	onOpenTasks,
	onOpenOrderTab,
}: {
	summary: Summary;
	insights: Insights | undefined;
	mailNeedsReply: number | undefined;
	latestIncomingHref?: string;
	replyQueueHref: string;
	onOpenMail: () => void;
	onOpenTasks: () => void;
	onOpenOrderTab: (tab: "fulfillment" | "payments") => void;
}) {
	const inbound = insights?.inboundMail;
	const mailCount =
		mailNeedsReply && mailNeedsReply > 0
			? mailNeedsReply
			: (inbound?.count ?? 0);
	const mailText =
		mailNeedsReply && mailNeedsReply > 0
			? `${mailCount} 封待回复客户邮件`
			: `${mailCount} 封客户新来信待查看`;
	const taskCount = summary.todayTaskCount + summary.overdueTaskCount;
	const overduePayments = insights?.receivables.overdueCount ?? 0;
	const poolCount = insights?.poolSoon?.total ?? 0;
	const scheduledCount =
		insights?.fulfillment.mode === "scheduled"
			? insights.fulfillment.items.length
			: 0;

	const chips: Array<{
		key: string;
		label: string;
		tone: "primary" | "warning" | "danger";
		onClick: () => void;
	}> = [];

	if (mailCount > 0) {
		chips.push({
			key: "mail",
			label: mailText,
			tone: "primary",
			onClick: onOpenMail,
		});
	}
	if (taskCount > 0) {
		chips.push({
			key: "tasks",
			label:
				summary.overdueTaskCount > 0
					? `${summary.overdueTaskCount} 项逾期任务`
					: `${summary.todayTaskCount} 项今日任务`,
			tone: summary.overdueTaskCount > 0 ? "danger" : "primary",
			onClick: onOpenTasks,
		});
	}
	if (scheduledCount > 0) {
		chips.push({
			key: "ship",
			label: `${scheduledCount} 笔近期交期/出运`,
			tone: "warning",
			onClick: () => {
				onOpenOrderTab("fulfillment");
				scrollAndFocus("workbench-orders");
			},
		});
	}
	if (poolCount > 0) {
		chips.push({
			key: "pool",
			label: `7 天内将转入公海的客户数 ${poolCount}`,
			tone: "warning",
			onClick: () => scrollAndFocus("workbench-pool"),
		});
	}
	if (overduePayments > 0) {
		chips.push({
			key: "overdue",
			label: `${overduePayments} 期回款已逾期`,
			tone: "danger",
			onClick: () => {
				onOpenOrderTab("payments");
				scrollAndFocus("workbench-orders");
			},
		});
	}

	if (chips.length === 0) return null;

	const toneClasses: Record<"primary" | "warning" | "danger", string> = {
		primary: "bg-card text-primary border border-primary/20 hover:bg-primary/8",
		warning:
			"bg-card text-amber-600 border border-amber-500/25 hover:bg-amber-500/10 dark:text-amber-400",
		danger:
			"bg-card text-rose-600 border border-rose-500/25 hover:bg-rose-500/10 dark:text-rose-400",
	};

	const dotClasses: Record<"primary" | "warning" | "danger", string> = {
		primary: "bg-primary",
		warning: "bg-amber-500",
		danger: "bg-rose-500",
	};

	return (
		<div
			data-slot="lark-priority-strip"
			className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/15 bg-primary/[0.04] px-3.5 py-2 text-xs"
		>
			<div className="flex flex-wrap items-center gap-2">
				<span className="inline-flex items-center gap-1.5 font-semibold text-primary">
					<Sparkles className="size-3.5" aria-hidden />
					今日优先
				</span>
				{chips.map((chip) => (
					<button
						key={chip.key}
						type="button"
						onClick={chip.onClick}
						className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 font-medium transition ${toneClasses[chip.tone]}`}
					>
						<span
							className={`size-1.5 rounded-full ${dotClasses[chip.tone]}`}
							aria-hidden
						/>
						{chip.label}
					</button>
				))}
			</div>
			<Link
				href={latestIncomingHref ?? replyQueueHref}
				className="shrink-0 font-medium text-primary hover:underline"
			>
				{latestIncomingHref ? "查看最新来信" : "查看待我回复"} →
			</Link>
		</div>
	);
}

function TrendChart({
	points,
	mode,
	useMailBars,
}: {
	points: TrendPoint[];
	mode: "sales" | "finance";
	useMailBars: boolean;
}) {
	const [hovered, setHovered] = useState<number | null>(null);
	const barValues = points.map((p) =>
		mode === "sales"
			? useMailBars
				? p.mailThreads
				: p.followUps
			: wan(p.orderCents),
	);
	const lineValues = points.map((p) =>
		mode === "sales" ? wan(p.orderCents) : wan(p.receivedCents),
	);
	const rawMaxBar = Math.max(...barValues, 0);
	const maxBar = rawMaxBar > 0 ? Math.ceil((rawMaxBar * 1.18) / 5) * 5 : 10;
	const rawMaxLine = Math.max(...lineValues, 0);
	const maxLine = rawMaxLine > 0 ? rawMaxLine * 1.18 : 10;
	const hasLine = rawMaxLine > 0;

	const count = Math.max(points.length, 1);
	const coords = points.map((point, idx) => {
		const xPct = ((idx + 0.5) / count) * 100;
		const barVal = barValues[idx] ?? 0;
		const barHeightPct = barVal > 0 ? Math.max(4, (barVal / maxBar) * 100) : 0;
		const lineYPct = hasLine
			? 100 - ((lineValues[idx] ?? 0) / maxLine) * 100
			: 98;
		return {
			xPct,
			barHeightPct,
			lineYPct,
			point,
		};
	});

	let linePath = "";
	const firstCoord = coords[0];
	const lastCoord = coords.at(-1);
	if (firstCoord && hasLine) {
		linePath = `M ${firstCoord.xPct} ${firstCoord.lineYPct}`;
		for (let i = 0; i < coords.length - 1; i += 1) {
			const p0 = coords[i];
			const p1 = coords[i + 1];
			if (!p0 || !p1) continue;
			const mx = (p0.xPct + p1.xPct) / 2;
			linePath += ` C ${mx} ${p0.lineYPct}, ${mx} ${p1.lineYPct}, ${p1.xPct} ${p1.lineYPct}`;
		}
	}
	const areaPath =
		firstCoord && lastCoord && hasLine
			? `${linePath} L ${lastCoord.xPct} 100 L ${firstCoord.xPct} 100 Z`
			: "";

	const yTicks = [
		maxBar,
		Math.round((maxBar * 2) / 3),
		Math.round(maxBar / 3),
		0,
	];
	const active = hovered !== null ? coords[hovered] : null;
	const flipTooltip = hovered !== null && (hovered + 0.5) / count > 0.6;

	return (
		<div className="relative flex flex-col gap-2 select-none">
			<div className="flex gap-2.5">
				<div className="flex h-[168px] w-8 shrink-0 flex-col justify-between text-right text-muted-foreground/80 text-[11px] tabular-nums">
					{yTicks.map((t) => (
						<span key={t} className="leading-none">
							{t}
						</span>
					))}
				</div>

				<div className="relative h-[168px] min-w-0 flex-1">
					<div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
						{[0, 1, 2, 3].map((i) => (
							<div
								key={i}
								className={
									i === 3
										? "w-full border-b border-border/80"
										: "w-full border-b border-dashed border-border/60"
								}
							/>
						))}
					</div>

					<div className="absolute inset-0 grid grid-cols-6 items-end">
						{coords.map((c, idx) => (
							<button
								type="button"
								aria-label={c.point.label}
								onFocus={() => setHovered(idx)}
								onBlur={() => setHovered(null)}
								onClick={() => setHovered(idx)}
								key={c.point.key}
								onMouseEnter={() => setHovered(idx)}
								onMouseLeave={() => setHovered(null)}
								className="relative flex h-full cursor-pointer items-end justify-center"
							>
								{hovered === idx ? (
									<div className="pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 border-l border-dashed border-primary/50" />
								) : null}
								{c.barHeightPct > 0 ? (
									<div
										className={
											hovered === idx
												? "w-8 max-w-[54%] rounded-t-md bg-primary/35 transition-all"
												: "w-8 max-w-[54%] rounded-t-md bg-primary/22 transition-all"
										}
										style={{ height: `${c.barHeightPct}%` }}
									/>
								) : null}
							</button>
						))}
					</div>

					{hasLine ? (
						<>
							<svg
								role="presentation"
								className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
								viewBox="0 0 100 100"
								preserveAspectRatio="none"
								aria-hidden
							>
								<defs>
									<linearGradient
										id="cockpitAreaGrad"
										x1="0"
										y1="0"
										x2="0"
										y2="1"
									>
										<stop offset="0%" stopColor="#10b981" stopOpacity="0.20" />
										<stop
											offset="100%"
											stopColor="#10b981"
											stopOpacity="0.01"
										/>
									</linearGradient>
								</defs>
								{areaPath ? (
									<path d={areaPath} fill="url(#cockpitAreaGrad)" />
								) : null}
								{linePath ? (
									<path
										d={linePath}
										fill="none"
										stroke="#10b981"
										strokeWidth="2.5"
										vectorEffect="non-scaling-stroke"
										strokeLinecap="round"
									/>
								) : null}
							</svg>

							<div className="pointer-events-none absolute inset-0">
								{coords.map((c, idx) => (
									<span
										key={`dot-${c.point.key}`}
										className={
											hovered === idx
												? "absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-[2.5px] border-emerald-500 bg-card shadow-xs transition-transform"
												: "absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-emerald-500 bg-card transition-transform"
										}
										style={{ left: `${c.xPct}%`, top: `${c.lineYPct}%` }}
									/>
								))}
							</div>
						</>
					) : null}

					{active ? (
						<div
							className="pointer-events-none absolute top-1 z-20 min-w-[172px] rounded-xl border border-border bg-popover px-3 py-2 text-xs shadow-lg"
							style={
								flipTooltip
									? { right: 8 }
									: {
											left: `${Math.min(Math.round(active.xPct), 56)}%`,
										}
							}
						>
							<div className="mb-1 font-semibold text-foreground">
								{active.point.label} 业务明细
							</div>
							{mode === "sales" ? (
								<>
									<div className="flex justify-between gap-4 tabular-nums">
										<span className="text-muted-foreground">
											{useMailBars ? "客户邮件往来" : "有效跟进"}
										</span>
										<strong className="text-foreground">
											{useMailBars
												? `${active.point.mailThreads} 封`
												: `${active.point.followUps} 次`}
										</strong>
									</div>
									<div className="mt-0.5 flex justify-between gap-4 tabular-nums">
										<span className="text-muted-foreground">新建客户</span>
										<strong className="text-foreground">
											{active.point.newCustomers}
										</strong>
									</div>
									<div className="mt-0.5 flex justify-between gap-4 tabular-nums">
										<span className="text-muted-foreground">新签订单</span>
										<strong className="text-emerald-600 dark:text-emerald-400">
											{cny(active.point.orderCents)}
										</strong>
									</div>
								</>
							) : (
								<>
									<div className="flex justify-between gap-4 tabular-nums">
										<span className="text-muted-foreground">新签订单</span>
										<strong className="text-foreground">
											{cny(active.point.orderCents)} ({active.point.orderCount}{" "}
											笔)
										</strong>
									</div>
									<div className="mt-0.5 flex justify-between gap-4 tabular-nums">
										<span className="text-muted-foreground">实际回款</span>
										<strong className="text-emerald-600 dark:text-emerald-400">
											{cny(active.point.receivedCents)}
										</strong>
									</div>
								</>
							)}
						</div>
					) : null}
				</div>
			</div>

			<div className="grid grid-cols-6 pl-10 text-center text-muted-foreground text-xs tabular-nums">
				{coords.map((c, idx) => (
					<span
						key={`x-${c.point.key}`}
						className={hovered === idx ? "font-semibold text-foreground" : ""}
					>
						{c.point.label}
					</span>
				))}
			</div>
		</div>
	);
}

function CircularRing({ percent }: { percent: number }) {
	const r = 24;
	const circ = 2 * Math.PI * r;
	const offset = circ * (1 - Math.max(0, Math.min(percent, 100)) / 100);
	return (
		<div className="relative size-[54px] shrink-0">
			<svg
				role="presentation"
				className="size-full -rotate-90"
				viewBox="0 0 60 60"
				aria-hidden
			>
				<circle
					cx="30"
					cy="30"
					r={r}
					fill="none"
					stroke="var(--muted)"
					strokeWidth="5.5"
				/>
				<circle
					cx="30"
					cy="30"
					r={r}
					fill="none"
					stroke="var(--primary)"
					strokeWidth="5.5"
					strokeLinecap="round"
					strokeDasharray={circ}
					strokeDashoffset={offset}
				/>
			</svg>
			<span className="absolute inset-0 flex items-center justify-center font-bold text-xs tabular-nums">
				{percent}%
			</span>
		</div>
	);
}

export function LarkCockpitBento({
	summary,
	insights,
	insightsStatus,
	mailNeedsReply,
	mailHref,
	tasksHref,
}: {
	summary: Summary;
	insights: Insights | undefined;
	insightsStatus: string;
	mailNeedsReply: number | undefined;
	mailHref: string;
	tasksHref: string;
}) {
	const url = useWorkspaceUrl();
	const finance = useFinanceAccess();
	const [vizMode, setVizMode] = useState<"sales" | "finance">("sales");
	const [range, setRange] = useState<"6m" | "30d">("6m");

	const trends = insights?.trends;
	const points = trends
		? range === "6m"
			? trends.months6
			: trends.days30
		: [];
	const useMailBars =
		points.every((p) => p.followUps === 0) &&
		points.some((p) => p.mailThreads > 0);
	const hasTrendData = points.some(
		(p) =>
			p.followUps > 0 ||
			p.mailThreads > 0 ||
			p.newCustomers > 0 ||
			p.orderCents > 0 ||
			p.receivedCents > 0,
	);

	const rangeTotals = useMemo(
		() =>
			points.reduce(
				(acc, p) => ({
					orderCents: acc.orderCents + p.orderCents,
					orderCount: acc.orderCount + p.orderCount,
					newCustomers: acc.newCustomers + p.newCustomers,
					followUps: acc.followUps + p.followUps,
					mailThreads: acc.mailThreads + p.mailThreads,
					receivedCents: acc.receivedCents + p.receivedCents,
				}),
				{
					orderCents: 0,
					orderCount: 0,
					newCustomers: 0,
					followUps: 0,
					mailThreads: 0,
					receivedCents: 0,
				},
			),
		[points],
	);

	const receivables = insights?.receivables;
	const customerStats = insights?.customerStats;
	const poolSoon = insights?.poolSoon;
	const inbound = insights?.inboundMail;

	const own = summary.scope === "everyone" ? "我的" : "";
	const team = summary.scope === "everyone" ? "团队" : "";
	const rangeLabel = range === "6m" ? "近 6 月" : "近 30 天";

	const showIncoming = mailNeedsReply === 0 && (inbound?.count ?? 0) > 0;
	const mailDisplayCount = showIncoming
		? inbound?.count
		: (mailNeedsReply ?? "—");
	const mailTitle = showIncoming ? "客户新来信" : `${own}待回复邮件`;
	const mailRate = summary.timeliness.mailReply.rate;

	const pendingTasks = summary.todayTaskCount + summary.overdueTaskCount;
	const followRate = summary.timeliness.followUp.rate;

	const poolEnabled = (customerStats?.poolRuleEnabledCount ?? 0) > 0;

	return (
		<div
			data-slot="lark-cockpit-bento"
			className="grid grid-cols-1 items-stretch gap-4 min-[1100px]:grid-cols-[minmax(0,1.25fr)_minmax(420px,1fr)]"
		>
			<div className={`${CARD_CLASS} flex flex-col justify-between gap-3.5`}>
				<div className="flex flex-wrap items-center justify-between gap-2.5">
					<div className={SEG_WRAP}>
						<button
							type="button"
							data-active={vizMode === "sales"}
							onClick={() => setVizMode("sales")}
							className={SEG_ITEM}
						>
							{useMailBars ? "邮件与成单趋势" : "成单与跟进趋势"}
						</button>
						<button
							type="button"
							data-active={vizMode === "finance"}
							onClick={() => setVizMode("finance")}
							className={SEG_ITEM}
						>
							订单与回款趋势
						</button>
					</div>
					<div className={SEG_WRAP}>
						<button
							type="button"
							data-active={range === "6m"}
							onClick={() => setRange("6m")}
							className={SEG_ITEM}
						>
							近 6 个月
						</button>
						<button
							type="button"
							data-active={range === "30d"}
							onClick={() => setRange("30d")}
							className={SEG_ITEM}
						>
							近 30 天
						</button>
					</div>
				</div>

				<div className="flex flex-wrap items-center gap-4 text-muted-foreground text-xs">
					<span className="inline-flex items-center gap-1.5">
						<span className="size-2.5 rounded-xs bg-primary/30" aria-hidden />
						{vizMode === "sales"
							? useMailBars
								? "客户邮件往来（封）"
								: "有效跟进次数"
							: "新签订单额（万元）"}
					</span>
					<span className="inline-flex items-center gap-1.5">
						<span
							className="h-0.5 w-3 rounded-full bg-emerald-500"
							aria-hidden
						/>
						{vizMode === "sales" ? "新签订单额（万元）" : "实际回款额（万元）"}
					</span>
				</div>

				{!trends ? (
					<div className="flex h-[196px] items-center justify-center text-muted-foreground text-xs">
						{insightsStatus}
					</div>
				) : !hasTrendData ? (
					<div className="flex h-[196px] flex-col items-center justify-center gap-2 text-muted-foreground text-xs">
						<TrendingUp className="size-6 opacity-40" aria-hidden />
						<span>当前周期暂无业务往来或成单记录</span>
					</div>
				) : (
					<TrendChart
						points={points}
						mode={vizMode}
						useMailBars={useMailBars}
					/>
				)}

				<div className="grid grid-cols-3 gap-3 border-t border-border/70 pt-3 text-xs">
					<div className="min-w-0">
						<div className="truncate text-muted-foreground">
							{rangeLabel}新签订单
						</div>
						<div className="mt-0.5 truncate font-bold text-base tabular-nums">
							{trends ? cny(rangeTotals.orderCents) : "—"}
							{trends ? (
								<span className="ml-1 font-normal text-muted-foreground text-xs">
									· {rangeTotals.orderCount} 笔
								</span>
							) : null}
						</div>
					</div>
					<div className="min-w-0">
						<div className="truncate text-muted-foreground">
							{rangeLabel}新建客户 / 跟进
						</div>
						<div className="mt-0.5 truncate font-bold text-base tabular-nums">
							{trends ? rangeTotals.newCustomers : "—"}
							{trends ? (
								<span className="ml-1 font-normal text-muted-foreground text-xs">
									· {rangeTotals.followUps} 次
								</span>
							) : null}
						</div>
					</div>
					<div className="min-w-0">
						<div className="truncate text-muted-foreground">
							{rangeLabel}客户邮件会话
						</div>
						<div className="mt-0.5 truncate font-bold text-base text-primary tabular-nums">
							{trends ? `${rangeTotals.mailThreads} 封` : "—"}
						</div>
					</div>
				</div>
			</div>

			<div className="grid grid-cols-2 gap-3.5">
				<Link
					href={mailHref}
					className="flex cursor-pointer flex-col justify-between gap-2 rounded-[14px] border border-border bg-card p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-primary/45 hover:shadow-[0_6px_16px_rgba(15,23,42,0.06)]"
				>
					<div className="flex items-center justify-between gap-2">
						<span className="truncate font-medium text-muted-foreground text-xs">
							{mailTitle}
						</span>
						<span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
							<Mail className="size-3.5" aria-hidden />
						</span>
					</div>
					<div className="flex items-center justify-between gap-2">
						<div className="min-w-0">
							<div className="font-bold text-[28px]/[34px] tabular-nums tracking-[-0.02em]">
								{mailDisplayCount}
								<span className="ml-1 font-normal text-muted-foreground text-xs">
									封
								</span>
							</div>
							<div className="mt-0.5 truncate text-muted-foreground text-[11px]">
								{mailRate !== null
									? `近 ${summary.timeliness.windowDays} 天回复率`
									: inbound?.source === "recent"
										? "近 30 天未回复客户信"
										: "待回复邮件队列"}
							</div>
						</div>
						{mailRate !== null ? (
							<CircularRing percent={Math.round(mailRate * 100)} />
						) : null}
					</div>
					<div className="truncate font-medium text-primary text-[11px]">
						点击直达邮件处理 →
					</div>
				</Link>

				<Link
					href={tasksHref}
					className="flex cursor-pointer flex-col justify-between gap-2 rounded-[14px] border border-border bg-card p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-primary/45 hover:shadow-[0_6px_16px_rgba(15,23,42,0.06)]"
				>
					<div className="flex items-center justify-between gap-2">
						<span className="truncate font-medium text-muted-foreground text-xs">
							{own}今日待办
						</span>
						{summary.overdueTaskCount > 0 ? (
							<span className="shrink-0 whitespace-nowrap rounded-md bg-rose-500/10 px-1.5 py-0.5 font-semibold text-rose-600 text-[11px] tabular-nums dark:text-rose-400">
								逾期 {summary.overdueTaskCount}
							</span>
						) : (
							<span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
								<ListChecks className="size-3.5" aria-hidden />
							</span>
						)}
					</div>
					<div>
						<div className="font-bold text-[28px]/[34px] tabular-nums tracking-[-0.02em]">
							{pendingTasks}
							<span className="ml-1 font-normal text-muted-foreground text-xs">
								项
							</span>
						</div>
						<div className="mt-2 flex h-1.5 w-full gap-0.5 overflow-hidden rounded-full bg-muted">
							{pendingTasks > 0 ? (
								<>
									<div
										className="h-full bg-rose-500"
										style={{
											width: `${Math.round((summary.overdueTaskCount / pendingTasks) * 100)}%`,
										}}
									/>
									<div
										className="h-full bg-primary"
										style={{
											width: `${Math.round((summary.todayTaskCount / pendingTasks) * 100)}%`,
										}}
									/>
								</>
							) : (
								<div className="h-full w-full bg-emerald-500/25" />
							)}
						</div>
					</div>
					<div className="flex items-center justify-between gap-1 text-muted-foreground text-[11px] tabular-nums">
						<span>今日到期 {summary.todayTaskCount}</span>
						<span>
							{followRate !== null
								? `及时率 ${Math.round(followRate * 100)}%`
								: "查看任务 →"}
						</span>
					</div>
				</Link>

				<Link
					href={
						poolEnabled ? url("/companies?view=poolSoon") : url("/companies")
					}
					className="flex flex-col justify-between gap-2 rounded-[14px] border border-border bg-card p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-primary/45 hover:shadow-[0_6px_16px_rgba(15,23,42,0.06)]"
				>
					<div className="flex items-center justify-between gap-2">
						<span className="truncate font-medium text-muted-foreground text-xs">
							{team}私海客户
						</span>
						<ArrowUpRight
							className="size-3.5 shrink-0 text-muted-foreground"
							aria-hidden
						/>
					</div>
					<div className="grid grid-cols-2 gap-2">
						{poolEnabled ? (
							<div className="rounded-xl bg-amber-500/12 p-2">
								<div className="text-[11px] text-amber-600 dark:text-amber-400">
									将掉公海
								</div>
								<div className="mt-0.5 font-bold text-amber-600 text-base tabular-nums dark:text-amber-400">
									{poolSoon?.total ?? "—"}
								</div>
							</div>
						) : (
							<div className="rounded-xl bg-muted p-2">
								<div className="text-[11px] text-muted-foreground">
									私海总数
								</div>
								<div className="mt-0.5 font-bold text-base text-foreground tabular-nums">
									{customerStats ? customerStats.privateTotal : "—"}
								</div>
							</div>
						)}
						<div className="rounded-xl bg-primary/10 p-2">
							<div className="text-[11px] text-primary">本月新建</div>
							<div className="mt-0.5 font-bold text-base text-primary tabular-nums">
								{customerStats?.newThisMonth ?? "—"}
							</div>
						</div>
					</div>
					<div className="truncate text-muted-foreground text-[11px]">
						{poolEnabled ? "7 天内公海预测" : "公海自动回收未启用"}
					</div>
				</Link>

				<Link
					href={
						finance.reportRead ? url("/finance/receivables") : url("/orders")
					}
					className="flex flex-col justify-between gap-2 rounded-[14px] border border-border bg-card p-4 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:border-primary/45 hover:shadow-[0_6px_16px_rgba(15,23,42,0.06)]"
				>
					<div className="flex items-center justify-between gap-2">
						<span className="truncate font-medium text-muted-foreground text-xs">
							{team}在手订单
						</span>
						{receivables ? (
							<span className="shrink-0 whitespace-nowrap rounded-md bg-muted px-2 py-0.5 font-medium text-muted-foreground text-[11px] tabular-nums">
								{receivables.orderCount} 笔
							</span>
						) : null}
					</div>
					<div>
						<div className="truncate font-bold text-[24px]/[30px] tabular-nums tracking-[-0.02em]">
							{receivables ? cny(receivables.outstandingCents) : "—"}
						</div>
						<div className="mt-0.5 text-muted-foreground text-[11px]">
							当前在手待回款
						</div>
					</div>
					<div
						className={
							receivables?.overdueCount
								? "truncate font-medium text-rose-600 text-[11px] tabular-nums dark:text-rose-400"
								: "truncate text-muted-foreground text-[11px] tabular-nums"
						}
					>
						{receivables
							? receivables.overdueCount > 0
								? `${receivables.overdueCount} 期已逾期未收`
								: `本月已回款 ${cny(receivables.receivedThisMonthCents)}`
							: insightsStatus}
					</div>
				</Link>
			</div>
		</div>
	);
}

type TeamSortKey =
	| "newCustomers"
	| "newFollowUps"
	| "followUp"
	| "mailReply"
	| "orderCents"
	| "outstandingCents"
	| "poolSoon";

const TEAM_SORT_VALUE: Record<TeamSortKey, (row: TeamRow) => number> = {
	newCustomers: (row) => row.newCustomers,
	newFollowUps: (row) => row.newFollowUps,
	followUp: (row) => row.followUp.rate ?? -1,
	mailReply: (row) => row.mailReply.rate ?? -1,
	orderCents: (row) => row.orderCents,
	outstandingCents: (row) => row.outstandingCents,
	poolSoon: (row) => row.poolSoon,
};

const TEAM_COLUMNS: { key: TeamSortKey; label: string }[] = [
	{ key: "newCustomers", label: "新建客户" },
	{ key: "newFollowUps", label: "有效跟进" },
	{ key: "followUp", label: "跟进及时率" },
	{ key: "mailReply", label: "邮件回复率" },
	{ key: "orderCents", label: "订单金额" },
	{ key: "outstandingCents", label: "待回款" },
	{ key: "poolSoon", label: "将掉公海" },
];

export function LarkTeamReportCard({
	team,
	period,
	onPeriod,
}: {
	team: Team;
	period: InsightsPeriod;
	onPeriod: (period: InsightsPeriod) => void;
}) {
	const hasPeriodOrders = team.rows.some((r) => r.orderCents > 0);
	const [userSort, setUserSort] = useState<TeamSortKey | null>(null);
	const sort: TeamSortKey =
		userSort ?? (hasPeriodOrders ? "orderCents" : "outstandingCents");

	const rows = useMemo(
		() =>
			[...team.rows].sort(
				(a, b) =>
					TEAM_SORT_VALUE[sort](b) - TEAM_SORT_VALUE[sort](a) ||
					a.user.name.localeCompare(b.user.name),
			),
		[team.rows, sort],
	);

	const maxOutstanding = Math.max(
		...team.rows.map((r) => r.outstandingCents),
		1,
	);
	const maxOrder = Math.max(...team.rows.map((r) => r.orderCents), 1);

	return (
		<section className={`${CARD_CLASS} flex flex-col gap-3.5`}>
			<div className="flex flex-wrap items-center justify-between gap-2.5">
				<div className="flex items-baseline gap-2.5">
					<h2 className="font-semibold text-[15px]/[22px] text-foreground">
						团队工作报告
					</h2>
					<span className="text-muted-foreground text-xs">
						{team.scope === "all" ? "全公司" : "我管理的部门"} ·{" "}
						{team.rows.length} 人
					</span>
				</div>
				<div className={SEG_WRAP}>
					{(["week", "month", "30d"] as const).map((value) => (
						<button
							key={value}
							type="button"
							data-active={period === value}
							onClick={() => onPeriod(value)}
							className={SEG_ITEM}
						>
							{PERIOD_LABEL[value]}
						</button>
					))}
				</div>
			</div>

			<div className="overflow-x-auto">
				<table className="w-full border-collapse text-sm">
					<thead>
						<tr className="border-b border-border text-muted-foreground text-xs">
							<th className="py-2 pr-3 text-left font-medium">成员</th>
							{TEAM_COLUMNS.map((col) => (
								<th
									key={col.key}
									className="py-2 pl-3 text-right font-medium"
									aria-sort={sort === col.key ? "descending" : "none"}
								>
									<button
										type="button"
										onClick={() => setUserSort(col.key)}
										className={
											sort === col.key
												? "inline-flex cursor-pointer items-center gap-1 whitespace-nowrap font-semibold text-primary"
												: "inline-flex cursor-pointer items-center gap-1 whitespace-nowrap hover:text-foreground"
										}
									>
										{col.label}
										{sort === col.key ? (
											<ArrowDown className="size-3" aria-hidden />
										) : null}
									</button>
								</th>
							))}
						</tr>
					</thead>
					<tbody className="divide-y divide-border/60 text-[13px]">
						{rows.map((row) => {
							const barPct = hasPeriodOrders
								? Math.round((row.orderCents / maxOrder) * 100)
								: Math.round((row.outstandingCents / maxOutstanding) * 100);
							return (
								<tr key={row.user.id} className="transition hover:bg-muted/40">
									<td className="whitespace-nowrap py-2.5 pr-3 font-medium">
										<div className="flex items-center gap-2">
											<span
												className={`flex size-6 shrink-0 items-center justify-center rounded-full font-semibold text-[11px] text-white ${avatarTone(row.user.name)}`}
											>
												{row.user.name.slice(0, 1)}
											</span>
											<span>{row.user.name}</span>
										</div>
									</td>
									<td className="py-2.5 pl-3 text-right tabular-nums">
										{row.newCustomers}
									</td>
									<td className="py-2.5 pl-3 text-right tabular-nums">
										{row.newFollowUps}
									</td>
									<td
										className={
											row.followUp.rate !== null && row.followUp.rate < 0.7
												? "py-2.5 pl-3 text-right font-semibold text-amber-600 tabular-nums dark:text-amber-400"
												: "py-2.5 pl-3 text-right text-muted-foreground tabular-nums"
										}
									>
										{percentText(row.followUp.rate)}
									</td>
									<td
										className={
											row.mailReply.rate !== null && row.mailReply.rate < 0.7
												? "py-2.5 pl-3 text-right font-semibold text-amber-600 tabular-nums dark:text-amber-400"
												: "py-2.5 pl-3 text-right text-muted-foreground tabular-nums"
										}
									>
										{percentText(row.mailReply.rate)}
									</td>
									<td className="whitespace-nowrap py-2.5 pl-3 text-right font-semibold tabular-nums">
										{hasPeriodOrders ? (
											<div className="inline-flex items-center gap-2">
												<span className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-muted sm:inline-block">
													<span
														className="block h-full rounded-full bg-primary"
														style={{ width: `${barPct}%` }}
													/>
												</span>
												<span>{cny(row.orderCents)}</span>
											</div>
										) : (
											<span className="font-normal text-muted-foreground">
												{cny(row.orderCents)}
											</span>
										)}
									</td>
									<td className="whitespace-nowrap py-2.5 pl-3 text-right font-semibold tabular-nums">
										{!hasPeriodOrders ? (
											<div className="inline-flex items-center gap-2">
												<span className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-muted sm:inline-block">
													<span
														className="block h-full rounded-full bg-primary/70"
														style={{ width: `${barPct}%` }}
													/>
												</span>
												<span>{cny(row.outstandingCents)}</span>
											</div>
										) : (
											cny(row.outstandingCents)
										)}
									</td>
									<td
										className={
											row.poolSoon > 0
												? "py-2.5 pl-3 text-right font-semibold text-amber-600 tabular-nums dark:text-amber-400"
												: "py-2.5 pl-3 text-right text-muted-foreground tabular-nums"
										}
									>
										{row.poolSoon}
									</td>
								</tr>
							);
						})}
					</tbody>
				</table>
			</div>
		</section>
	);
}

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

function mergeFocusCustomers(summary: Summary, signals: PrioritySignal[]) {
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
				const left = a[key];
				const right = b[key];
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

function BuyerClock({
	timeZone,
	inferred,
}: {
	timeZone: string;
	inferred: boolean;
}) {
	const now = new Date();
	let time = "";
	try {
		time = zonedDateFormat("zh-CN", {
			timeZone,
			hour: "2-digit",
			minute: "2-digit",
			hourCycle: "h23",
		}).format(now);
	} catch {
		return null;
	}
	const working = isBuyerWorkingHours(timeZone, now);
	return (
		<div
			className="shrink-0 text-right tabular-nums"
			title={`客户时区（${timeZone}${inferred ? "，按国家推算" : ""}）`}
			suppressHydrationWarning
		>
			<div
				className={
					working
						? "font-semibold text-foreground text-sm"
						: "font-semibold text-muted-foreground text-sm"
				}
			>
				{time}
			</div>
			<div
				className={
					working
						? "flex items-center justify-end gap-1 text-emerald-600 text-[11px] dark:text-emerald-400"
						: "flex items-center justify-end gap-1 text-muted-foreground text-[11px]"
				}
			>
				<span
					className={
						working
							? "size-1.5 rounded-full bg-emerald-500"
							: "size-1.5 rounded-full bg-muted-foreground/50"
					}
					aria-hidden
				/>
				{working ? "工作时间" : "非工作时间"}
			</div>
		</div>
	);
}

export function LarkFocusCustomers({
	summary,
	signals = [],
}: {
	summary: Summary;
	signals?: PrioritySignal[];
}) {
	const url = useWorkspaceUrl();
	const rows = mergeFocusCustomers(summary, signals);

	return (
		<section className={`${CARD_CLASS} flex flex-col gap-3`}>
			<div className="flex items-center justify-between gap-2">
				<div>
					<h2 className="font-semibold text-[15px]/[22px] text-foreground">
						重点客户
					</h2>
					<p className="mt-0.5 text-muted-foreground text-xs">
						按逾期回款、到期待办、公海预警与进行中订单排序，绿点表示对方正处于工作时间
					</p>
				</div>
				<Link
					href={url("/companies")}
					className="shrink-0 font-medium text-primary text-xs hover:underline"
				>
					全部客户 →
				</Link>
			</div>

			{rows.length === 0 ? (
				<Empty size="compact">
					<EmptyMedia variant="icon">
						<Users aria-hidden />
					</EmptyMedia>
					<EmptyDescription>
						当前可见客户暂无逾期回款、到期待办、公海提醒或进行中订单
					</EmptyDescription>
				</Empty>
			) : (
				<div className="divide-y divide-border/60">
					{rows.map((company) => {
						const badge = company.overdueDate
							? {
									label: `逾期回款 · ${formatBusinessCalendarDay(company.overdueDate)}`,
									cls: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
									fromOrder: false,
								}
							: company.poolDate
								? {
										label: `将掉公海 · ${shortDay.format(new Date(company.poolDate))}`,
										cls: "bg-amber-500/12 text-amber-600 dark:text-amber-400",
										fromOrder: false,
									}
								: company.nextDueAt
									? {
											label: `待办截止 · ${shortDay.format(new Date(company.nextDueAt))}`,
											cls: "bg-primary/10 text-primary",
											fromOrder: false,
										}
									: company.openOrderCount
										? {
												label: `${company.openOrderCount} 笔进行中订单`,
												cls: "bg-primary/10 text-primary",
												fromOrder: true,
											}
										: null;

						const subParts: string[] = [];
						if ((company.dueTaskCount ?? 0) > 0) {
							subParts.push(`${company.dueTaskCount} 项待办`);
						}
						if (!badge?.fromOrder && (company.openOrderCount ?? 0) > 0) {
							subParts.push(`${company.openOrderCount} 笔进行中订单`);
						}
						if (company.nextDeliveryDate) {
							subParts.push(
								`预计交货 ${shortDay.format(new Date(company.nextDeliveryDate))}`,
							);
						}
						const subtitle =
							subParts.length > 0 ? subParts.join(" · ") : "私海活跃订单客户";

						return (
							<div
								key={company.id}
								className="group flex items-center justify-between gap-3 py-2.5"
							>
								<div className="flex min-w-0 flex-1 items-center gap-3">
									<EntityLogo
										src={company.iconUrl}
										darkSrc={company.iconDarkUrl}
										tone={company.iconTone as EntityLogoTone | null}
										name={company.name}
										size="sm"
									/>
									<div className="min-w-0 flex-1">
										<div className="flex items-center gap-2">
											<span className={TRUNCATE_LINK}>
												<RecordLink kind="company" id={company.id}>
													<span className="font-semibold text-[13.5px]">
														{company.name}
													</span>
												</RecordLink>
											</span>
											{badge ? (
												<span
													className={`shrink-0 whitespace-nowrap rounded-md px-1.5 py-0.5 font-medium text-[11px] ${badge.cls}`}
												>
													{badge.label}
												</span>
											) : null}
										</div>
										<div className="mt-0.5 truncate text-muted-foreground text-xs">
											{subtitle}
										</div>
									</div>
								</div>
								<div className="flex shrink-0 items-center gap-3">
									<Link
										href={url("/mail")}
										className="hidden h-7 shrink-0 items-center whitespace-nowrap rounded-lg border border-border px-2.5 text-xs opacity-0 transition hover:border-primary/40 hover:text-primary group-hover:opacity-100 sm:inline-flex"
									>
										写邮件
									</Link>
									{company.localTimeZone ? (
										<BuyerClock
											timeZone={company.localTimeZone.timeZone}
											inferred={company.localTimeZone.inferred}
										/>
									) : (
										<span className="text-muted-foreground/60 text-xs">
											未设时区
										</span>
									)}
								</div>
							</div>
						);
					})}
				</div>
			)}
		</section>
	);
}

export function LarkOrdersCard({
	insights,
	everyone,
	activeTab,
	onTabChange,
}: {
	insights: Insights;
	everyone: boolean;
	activeTab: "fulfillment" | "payments";
	onTabChange: (tab: "fulfillment" | "payments") => void;
}) {
	const workspaceUrl = useWorkspaceUrl();
	const now = Date.now();
	const { fulfillment, receivables } = insights;
	const firstLabel =
		fulfillment.mode === "scheduled"
			? `交期/出运 (${fulfillment.items.length})`
			: `进行中订单 (${fulfillment.items.length})`;

	return (
		<section
			id="workbench-orders"
			className={`${CARD_CLASS} flex flex-col gap-3`}
		>
			<div className="flex items-center justify-between gap-2">
				<div className={SEG_WRAP}>
					<button
						type="button"
						data-active={activeTab === "fulfillment"}
						onClick={() => onTabChange("fulfillment")}
						className={SEG_ITEM}
					>
						{firstLabel}
					</button>
					<button
						type="button"
						data-active={activeTab === "payments"}
						onClick={() => onTabChange("payments")}
						className={SEG_ITEM}
					>
						回款期次 ({receivables.upcoming.length})
					</button>
				</div>
				<Link
					href={workspaceUrl("/orders")}
					className="shrink-0 font-medium text-primary text-xs hover:underline"
				>
					订单 →
				</Link>
			</div>

			{activeTab === "fulfillment" ? (
				fulfillment.items.length === 0 ? (
					<Empty size="compact">
						<EmptyMedia variant="icon">
							<Package aria-hidden />
						</EmptyMedia>
						<EmptyDescription>
							当前暂无进行中的销售订单或出运安排
						</EmptyDescription>
					</Empty>
				) : (
					<div className="divide-y divide-border/60">
						{fulfillment.items.map((item) => (
							<div
								key={`${item.kind}-${item.id}`}
								className="flex items-center justify-between gap-3 py-2.5"
							>
								<div className="flex min-w-0 flex-1 items-center gap-2.5">
									<span className="w-11 shrink-0 rounded-lg bg-primary/10 py-1 text-center font-mono font-medium text-primary text-[11px] tabular-nums">
										{item.date
											? shortDay.format(new Date(item.date))
											: "进行中"}
									</span>
									<div className="min-w-0 flex-1">
										<div className={`font-medium text-[13px] ${TRUNCATE_LINK}`}>
											<RecordLink kind="company" id={item.company.id}>
												{item.company.name}
											</RecordLink>
										</div>
										<Link
											href={workspaceUrl(
												item.kind === "shipment"
													? `/shipments/${item.id}`
													: `/orders/${item.id}`,
											)}
											className="block truncate text-muted-foreground text-xs hover:text-primary"
										>
											{item.title} · {item.subtitle}
										</Link>
									</div>
								</div>
								<div className="shrink-0 text-right tabular-nums">
									{item.amountCents !== null && item.currency ? (
										<div className="whitespace-nowrap font-semibold text-[13px] text-foreground">
											{formatMoneyCompact(item.amountCents, item.currency)}
										</div>
									) : null}
									<div className="whitespace-nowrap text-muted-foreground text-[11px]">
										{item.statusLabel}
									</div>
								</div>
							</div>
						))}
					</div>
				)
			) : receivables.upcoming.length === 0 ? (
				<Empty size="compact">
					<EmptyMedia variant="icon">
						<Wallet aria-hidden />
					</EmptyMedia>
					<EmptyDescription>
						没有填写了预计日期、尚未收款的期次
					</EmptyDescription>
				</Empty>
			) : (
				<div className="divide-y divide-border/60">
					{receivables.upcoming.map((payment) => (
						<div
							key={payment.id}
							className="flex items-center justify-between gap-3 py-2.5"
						>
							<div className="flex min-w-0 flex-1 items-center gap-2.5">
								<span
									className={
										payment.overdue
											? "w-11 shrink-0 rounded-lg bg-rose-500/10 py-1 text-center font-mono font-semibold text-rose-600 text-[11px] tabular-nums dark:text-rose-400"
											: "w-11 shrink-0 rounded-lg bg-muted py-1 text-center font-mono text-muted-foreground text-[11px] tabular-nums"
									}
								>
									{payment.expectedAt
										? formatBusinessCalendarDay(payment.expectedAt)
										: "—"}
								</span>
								<div className="min-w-0 flex-1">
									<div className={`font-medium text-[13px] ${TRUNCATE_LINK}`}>
										<RecordLink kind="company" id={payment.company.id}>
											{payment.company.name}
										</RecordLink>
									</div>
									<div className="truncate text-muted-foreground text-xs">
										{payment.order.orderNumber} ·{" "}
										{PAYMENT_KIND[payment.kind] ?? "回款"}
										{everyone && payment.owner
											? ` · ${payment.owner.name}`
											: ""}
									</div>
								</div>
							</div>
							<div className="shrink-0 text-right tabular-nums">
								<div className="whitespace-nowrap font-semibold text-[13.5px] text-foreground">
									{formatMoneyCompact(payment.amountCents, payment.currency)}
								</div>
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
						</div>
					))}
				</div>
			)}
		</section>
	);
}

export function LarkScheduleActivityCard({ summary }: { summary: Summary }) {
	const { language, locale } = useLanguage();
	const trpc = useTRPC();
	const cache = useQueryClient();
	const access = useAccess();
	const [sideTab, setSideTab] = useState<"schedule" | "activity">("schedule");
	const [calView, setCalView] = useState<"week" | "month">("week");
	const [anchor, setAnchor] = useState(
		() => new Date(`${shanghaiDate()}T12:00:00`),
	);
	const [openCreate, setOpenCreate] = useState(false);

	const canCreateSchedule =
		!access.pending &&
		access.can("company", "read") &&
		access.can("followup", "create");

	const todayKey = shanghaiDate();
	const monthStart = new Date(anchor.getFullYear(), anchor.getMonth(), 1, 12);
	const rangeStart =
		calView === "week"
			? addLocalDays(anchor, -((anchor.getDay() + 6) % 7))
			: monthStart;
	const rangeEnd =
		calView === "week"
			? addLocalDays(rangeStart, 7)
			: new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1, 12);
	const calendarDates: Date[] = [];
	for (let d = rangeStart; d < rangeEnd; d = addLocalDays(d, 1)) {
		calendarDates.push(d);
	}

	const agendaQuery = useQuery({
		...trpc.dashboard.agenda.queryOptions({
			from: localDayKey(rangeStart),
			to: localDayKey(rangeEnd),
			timeZone: SHANGHAI_TIME_ZONE,
		}),
		enabled: !access.pending && access.can("company", "read"),
		refetchInterval: 60000,
	});
	const events = agendaQuery.data ?? [];

	const touches = (row: (typeof events)[number], date: Date) => {
		const key = localDayKey(date);
		const first = row.isAllDay
			? row.startsAt.slice(0, 10)
			: shanghaiDate(new Date(row.startsAt));
		const last = new Date(new Date(row.endsAt).getTime() - 1);
		const endKey = row.isAllDay
			? last.toISOString().slice(0, 10)
			: shanghaiDate(last);
		return first <= key && endKey >= key;
	};
	const dayEvents = events.filter((row) => touches(row, anchor));
	const anchorKey = localDayKey(anchor);

	const shiftPeriod = (step: number) => {
		setAnchor(
			calView === "week"
				? addLocalDays(anchor, step * 7)
				: new Date(
						monthStart.getFullYear(),
						monthStart.getMonth() + step,
						1,
						12,
					),
		);
	};

	const rangeLabel =
		calView === "week"
			? `${shortDay.format(rangeStart)} – ${shortDay.format(addLocalDays(rangeEnd, -1))}`
			: `${monthStart.getFullYear()}年${monthStart.getMonth() + 1}月`;

	return (
		<section className={`${CARD_CLASS} flex flex-col gap-3`}>
			<div className="flex items-center justify-between gap-2">
				<div className={SEG_WRAP}>
					<button
						type="button"
						data-active={sideTab === "schedule"}
						onClick={() => setSideTab("schedule")}
						className={SEG_ITEM}
					>
						日程
					</button>
					<button
						type="button"
						data-active={sideTab === "activity"}
						onClick={() => setSideTab("activity")}
						className={SEG_ITEM}
					>
						近期动态 ({summary.recentActivity.length})
					</button>
				</div>
				{sideTab === "schedule" ? (
					<div className="flex items-center gap-1.5">
						<div className="inline-flex rounded-lg bg-muted/70 p-0.5 text-[11px]">
							<button
								type="button"
								data-active={calView === "week"}
								onClick={() => setCalView("week")}
								className="cursor-pointer rounded-md px-2 py-0.5 font-medium text-muted-foreground transition data-[active=true]:bg-card data-[active=true]:text-foreground data-[active=true]:shadow-2xs"
							>
								周
							</button>
							<button
								type="button"
								data-active={calView === "month"}
								onClick={() => setCalView("month")}
								className="cursor-pointer rounded-md px-2 py-0.5 font-medium text-muted-foreground transition data-[active=true]:bg-card data-[active=true]:text-foreground data-[active=true]:shadow-2xs"
							>
								月
							</button>
						</div>
						{canCreateSchedule ? (
							<button
								type="button"
								onClick={() => setOpenCreate(true)}
								title="新建日程"
								aria-label="新建日程"
								className="flex size-7 cursor-pointer items-center justify-center rounded-lg border border-border text-muted-foreground transition hover:border-primary/40 hover:text-primary"
							>
								<Plus className="size-3.5" aria-hidden />
							</button>
						) : null}
					</div>
				) : null}
			</div>

			{openCreate && canCreateSchedule ? (
				<CreateSchedule
					open
					initialDay={anchorKey}
					shanghaiTime
					onOpenChange={setOpenCreate}
					onCreated={(startsAt, allDay) => {
						setAnchor(
							new Date(
								`${allDay ? startsAt.slice(0, 10) : shanghaiDate(new Date(startsAt))}T12:00:00`,
							),
						);
						void cache.invalidateQueries({
							queryKey: trpc.dashboard.agenda.pathKey(),
						});
						toast.success("日程已创建");
					}}
				/>
			) : null}

			{sideTab === "schedule" ? (
				<div className="flex flex-col gap-2.5">
					<div className="flex items-center justify-between gap-2 text-xs">
						<div className="flex items-center gap-1">
							<button
								type="button"
								onClick={() => shiftPeriod(-1)}
								aria-label={calView === "week" ? "上一周" : "上一月"}
								className="flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"
							>
								<ChevronLeft className="size-3.5" aria-hidden />
							</button>
							<span className="min-w-[84px] text-center font-medium text-foreground tabular-nums">
								{rangeLabel}
							</span>
							<button
								type="button"
								onClick={() => shiftPeriod(1)}
								aria-label={calView === "week" ? "下一周" : "下一月"}
								className="flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"
							>
								<ChevronRight className="size-3.5" aria-hidden />
							</button>
						</div>
						<button
							type="button"
							onClick={() => setAnchor(new Date(`${todayKey}T12:00:00`))}
							className="cursor-pointer rounded-md px-2 py-0.5 font-medium text-primary text-xs transition hover:bg-primary/10"
						>
							今天
						</button>
					</div>

					{calView === "week" ? (
						<div className="grid grid-cols-7 gap-1 text-center text-xs tabular-nums">
							{calendarDates.map((d, idx) => {
								const k = localDayKey(d);
								const selected = k === anchorKey;
								const isToday = k === todayKey;
								const hasEvent = events.some((ev) => touches(ev, d));
								return (
									<button
										key={k}
										type="button"
										onClick={() => setAnchor(d)}
										className={
											selected
												? "flex cursor-pointer flex-col items-center rounded-lg bg-primary py-1.5 font-semibold text-primary-foreground"
												: isToday
													? "flex cursor-pointer flex-col items-center rounded-lg bg-primary/10 py-1.5 font-semibold text-primary transition hover:bg-primary/15"
													: "flex cursor-pointer flex-col items-center rounded-lg py-1.5 text-muted-foreground transition hover:bg-muted"
										}
									>
										<span className="text-[11px] opacity-80">
											{WEEKDAY_LABELS[idx]}
										</span>
										<span className="mt-0.5 text-xs">{d.getDate()}</span>
										<span
											className={
												hasEvent
													? selected
														? "mt-0.5 size-1 rounded-full bg-primary-foreground"
														: "mt-0.5 size-1 rounded-full bg-primary"
													: "mt-0.5 size-1 opacity-0"
											}
										/>
									</button>
								);
							})}
						</div>
					) : (
						<div className="flex flex-col gap-1">
							<div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted-foreground">
								{WEEKDAY_LABELS.map((w) => (
									<span key={w} className="py-0.5">
										{w}
									</span>
								))}
							</div>
							<div className="grid grid-cols-7 gap-1 text-center text-xs tabular-nums">
								{calendarDates.map((d, idx) => {
									const k = localDayKey(d);
									const selected = k === anchorKey;
									const isToday = k === todayKey;
									const hasEvent = events.some((ev) => touches(ev, d));
									return (
										<button
											key={k}
											type="button"
											onClick={() => setAnchor(d)}
											style={
												idx === 0
													? { gridColumnStart: ((d.getDay() + 6) % 7) + 1 }
													: undefined
											}
											className={
												selected
													? "flex h-8 cursor-pointer flex-col items-center justify-center rounded-lg bg-primary font-semibold text-primary-foreground"
													: isToday
														? "flex h-8 cursor-pointer flex-col items-center justify-center rounded-lg bg-primary/10 font-semibold text-primary transition hover:bg-primary/15"
														: "flex h-8 cursor-pointer flex-col items-center justify-center rounded-lg text-foreground/85 transition hover:bg-muted"
											}
										>
											<span className="leading-none">{d.getDate()}</span>
											<span
												className={
													hasEvent
														? selected
															? "mt-0.5 size-1 rounded-full bg-primary-foreground"
															: "mt-0.5 size-1 rounded-full bg-primary"
														: "mt-0.5 size-1 opacity-0"
												}
											/>
										</button>
									);
								})}
							</div>
						</div>
					)}

					{dayEvents.length === 0 ? (
						<div className="flex items-center justify-center gap-1.5 border-t border-border/60 py-3.5 text-muted-foreground text-xs">
							<Calendar className="size-3.5 opacity-60" aria-hidden />
							<span>{shortDay.format(anchor)} 暂无日程安排</span>
						</div>
					) : (
						<div className="flex flex-col gap-2 border-t border-border/60 pt-2.5 text-xs">
							{dayEvents.map((row) => (
								<div
									key={row.id + row.startsAt}
									className="flex items-start gap-2.5"
								>
									<span className="shrink-0 font-mono font-semibold text-primary tabular-nums">
										{row.isAllDay
											? "全天"
											: new Date(row.startsAt).toLocaleTimeString(locale, {
													timeZone: SHANGHAI_TIME_ZONE,
													hour: "2-digit",
													minute: "2-digit",
													hourCycle: "h23",
												})}
									</span>
									<div className="min-w-0">
										<div className="truncate font-medium text-[13px] text-foreground">
											{row.title}
										</div>
										{row.company ? (
											<div className="truncate text-muted-foreground">
												{row.company.name}
											</div>
										) : null}
									</div>
								</div>
							))}
						</div>
					)}
				</div>
			) : summary.recentActivity.length === 0 ? (
				<Empty size="compact">
					<EmptyMedia variant="icon">
						<History aria-hidden />
					</EmptyMedia>
					<EmptyDescription>暂无近期动态记录</EmptyDescription>
				</Empty>
			) : (
				<div className="divide-y divide-border/60 text-xs">
					{summary.recentActivity.slice(0, 8).map((entry) => (
						<div
							key={entry.id}
							className="flex items-center justify-between gap-2 py-2"
						>
							<div className="flex min-w-0 flex-1 items-center gap-1.5">
								<span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 font-medium text-primary text-[11px]">
									{activityLabel(entry.type, language)}
								</span>
								<span className="truncate text-foreground">
									{entry.subject ?? activityLabel(entry.type, language)}
								</span>
							</div>
							<span
								className="shrink-0 whitespace-nowrap text-muted-foreground tabular-nums"
								suppressHydrationWarning
							>
								{formatRelativeTime(entry.createdAt, language)}
							</span>
						</div>
					))}
				</div>
			)}
		</section>
	);
}

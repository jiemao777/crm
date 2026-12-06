"use client";

import { useMountEffect } from "@crm/ui/hooks/use-mount-effect";
import {
	keepPreviousData,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import {
	Activity,
	ArrowRight,
	Clock3,
	Globe2,
	Inbox,
	ListFilter,
	Pause,
	Play,
	Timer,
	Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
	parseAsInteger,
	parseAsString,
	parseAsStringLiteral,
	useQueryStates,
} from "nuqs";
import {
	type RefObject,
	useCallback,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import type {
	EventKind,
	InquiryOrigin,
	InquiryRow,
	OperationsEvent,
	QueueView,
	Snapshot,
} from "@/lib/operations/model";
import {
	assignmentBacklogHours,
	dueSoonHours,
	origins,
	views,
} from "@/lib/operations/model";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useMailDateTime } from "@/lib/use-mail-date-time";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { readOperations, useLiveFeed } from "./live-feed";
import { mountOrbit, type Orbit } from "./orbit-canvas";
import { durationText, ResponseClock } from "./response-clock";
import "./workbench.css";

const tones = {
	arrival: "#85f1e0",
	assign: "#d4adff",
	alert: "#ff9e8a",
	reply: "#a0f5b8",
};
const queueFilters = {
	opsView: parseAsStringLiteral(views).withDefault("pending"),
	opsPage: parseAsInteger.withDefault(1),
	opsQuery: parseAsString.withDefault(""),
	opsOwner: parseAsString.withDefault(""),
	opsSource: parseAsStringLiteral(origins).withDefault("all"),
};
const media = () => matchMedia("(prefers-reduced-motion: reduce)");
function subscribeMotion(cb: () => void) {
	const m = media();
	m.addEventListener("change", cb);
	return () => m.removeEventListener("change", cb);
}

function EventMotion({
	event,
	orbit,
	desk,
}: {
	event: OperationsEvent;
	orbit: RefObject<Orbit | null>;
	desk: RefObject<HTMLDivElement | null>;
}) {
	useMountEffect(() => {
		orbit.current?.event(event.country, event.kind);
		const root = desk.current;
		if (!root) return;
		const byId = (attr: string, value: string) =>
			root.querySelector(`[${attr}="${CSS.escape(value)}"]`);
		const row =
			byId("data-inquiry", event.messageId) ??
			root.querySelector("[data-queue]");
		const person = event.ownerId ? byId("data-member", event.ownerId) : null;
		const hub = root.querySelector("[data-hub]");
		const warning =
			byId("data-alert", event.messageId) ??
			root.querySelector("[data-alerts]");
		const team = person ?? root.querySelector("[data-team]");
		const [from, to] =
			event.kind === "arrival"
				? [hub, row]
				: event.kind === "assign"
					? [row, team]
					: event.kind === "reply"
						? [team, hub]
						: [root.querySelector('[data-metric="overdue"]'), warning];
		if (!from || !to) return;
		const color = tones[event.kind];
		const highlight = to.animate(
			[
				{ boxShadow: `inset 0 0 0 1px ${color},0 0 18px ${color}55` },
				{ boxShadow: "inset 0 0 0 1px transparent" },
			],
			{ duration: 1100 },
		);
		const base = root.getBoundingClientRect();
		const center = (el: Element): [number, number] => {
			const r = el.getBoundingClientRect();
			return [
				r.left - base.left + r.width * 0.5,
				r.top - base.top + r.height * 0.5,
			];
		};
		const [x, y] = center(from),
			[ex, ey] = center(to);
		const path =
			"M " +
			x +
			" " +
			y +
			" Q " +
			(x + ex) / 2 +
			" " +
			(Math.min(y, ey) - 35) +
			" " +
			ex +
			" " +
			ey;
		const dot = document.createElement("span");
		dot.className = "op-packet";
		dot.style.offsetPath = `path("${path}")`;
		dot.style.background = color;
		dot.style.boxShadow = `0 0 12px 4px ${color}`;
		root.append(dot);
		const flight = dot.animate(
			[
				{ offsetDistance: "0%", opacity: 0 },
				{ offset: 0.1, opacity: 1 },
				{ offset: 0.9, opacity: 1 },
				{ offsetDistance: "100%", opacity: 0 },
			],
			{ duration: 920, easing: "ease-in-out" },
		);
		flight.onfinish = () => dot.remove();
		return () => {
			flight.cancel();
			highlight.cancel();
			dot.remove();
		};
	});
	return null;
}

export default function OperationsDesk({ userId }: { userId: string }) {
	const { language, t } = useLanguage();
	const label = (zh: string, en: string, traditional?: string) =>
		language === "zh-Hant" && traditional
			? traditional
			: localizeUiText(language, zh, en);
	const url = useWorkspaceUrl();
	const router = useRouter();
	const trpc = useTRPC();
	const client = useQueryClient();
	const formatTime = useMailDateTime();
	const [filters, setFilters] = useQueryStates(queueFilters);
	const { opsView: view, opsSource: origin } = filters;
	const search = filters.opsQuery.slice(0, 200);
	const memberId = filters.opsOwner.slice(0, 200);
	const page = Math.min(100000, Math.max(1, filters.opsPage));
	const [select, setSelect] = useState<InquiryRow | null>(null),
		[owner, setOwner] = useState("");
	const queueHeading = useRef<HTMLHeadingElement>(null);
	const originNames = {
		all: label("全部来源", "All sources", "全部來源"),
		captured: label("新采集", "Captured", "新擷取"),
		imported: label("历史导入", "Historical import", "歷史匯入"),
	};
	const reduced = useSyncExternalStore(
		subscribeMotion,
		() => media().matches,
		() => true,
	);
	const [paused, setPaused] = useState(false);
	const enabled = !paused && !reduced;
	const desk = useRef<HTMLDivElement | null>(null),
		orbit = useRef<Orbit | null>(null);
	const queueKey = ["pangoo-operations", userId];
	const refresh = () => {
		void client.invalidateQueries({ queryKey: queueKey });
		void client.invalidateQueries(trpc.websiteInquiry.members.queryFilter());
	};
	const feed = useLiveFeed(enabled, refresh);
	const pin = view === "pending" ? feed.newArrival : "";
	const queue = useQuery({
		queryKey: [...queueKey, view, search, page, pin, memberId, origin],
		queryFn: ({ signal }) =>
			readOperations<Snapshot>(
				new URLSearchParams({
					view,
					q: search,
					page: String(page),
					pin,
					ownerId: memberId,
					origin,
				}),
				signal,
			),
		refetchInterval: 15000,
		placeholderData: keepPreviousData,
		retry: 1,
	});
	const team = useQuery({
		...trpc.websiteInquiry.members.queryOptions(),
		refetchInterval: 30000,
	});
	const assign = useMutation(
		trpc.websiteInquiry.change.mutationOptions({
			onSuccess: async (_result, input) => {
				const recipient = team.data?.find((m) => m.id === input.ownerId);
				toast.success(
					[label("分配完成", "Inquiry assigned", "分配完成"), recipient?.name]
						.filter(Boolean)
						.join(" · "),
				);
				setSelect(null);
				setOwner("");
				await client.invalidateQueries(trpc.websiteInquiry.pathFilter());
				await client.invalidateQueries({ queryKey: queueKey });
			},
			onError: () => {
				refresh();
			},
		}),
	);
	const bindDialog = useCallback((node: HTMLDialogElement | null) => {
		if (node && !node.open) node.showModal();
	}, []);
	const bindCanvas = useCallback(
		(node: HTMLCanvasElement | null) => {
			if (!node) return;
			const control = mountOrbit(node);
			control.motion(enabled);
			orbit.current = control;
			return () => {
				control.dispose();
				orbit.current = null;
			};
		},
		[enabled],
	);
	const items = queue.data;
	const visible = queue.isPlaceholderData ? undefined : items;
	const loads = new Map(items?.workloads.map((m) => [m.ownerId, m]));
	const members = (team.data ?? []).map((m) => ({
		...m,
		pending: items ? (loads.get(m.id)?.pending ?? 0) : m.pending,
		overdue: loads.get(m.id)?.overdue ?? 0,
	}));
	const candidates = members
		.filter((m) => m.id !== select?.ownerId)
		.sort(
			(a, b) =>
				a.pending - b.pending ||
				a.recentAssigned - b.recentAssigned ||
				a.name.localeCompare(b.name) ||
				a.id.localeCompare(b.id),
		);
	const suggestion =
		items && !queue.isError && !team.isError ? candidates[0] : undefined;
	const eligibleIds = new Set(members.map((m) => m.id));
	const existingOwners = (items?.workloads ?? [])
		.filter((m) => !eligibleIds.has(m.ownerId))
		.map((m) => ({
			id: m.ownerId,
			name: m.name,
			pending: m.pending,
			overdue: m.overdue,
			recentAssigned: null,
		}));
	const workload = [...members, ...existingOwners].sort(
		(a, b) =>
			b.overdue - a.overdue ||
			b.pending - a.pending ||
			a.name.localeCompare(b.name),
	);
	const metricNames = {
		today: label("今日新增", "New today"),
		pending: label("待分配", "Unassigned"),
		waiting: label("待首响", "Awaiting first reply"),
		overdue: label("首响超时", "Overdue first reply"),
		dueSoon: label("即将超时", "Due soon", "即將逾時"),
		aged: label("分配积压", "Assignment backlog", "分配積壓"),
		all: label("全部", "All"),
	};
	const kinds: Record<EventKind, string> = {
		arrival: label("询盘抵达", "Inquiry received"),
		assign: label("分配完成", "Inquiry assigned"),
		alert: metricNames.overdue,
		reply: label("完成首响", "First reply sent"),
	};
	const latest = feed.recent[0];
	const focus = enabled && feed.active ? feed.active : latest;
	const go = (
		next: QueueView,
		person: { id: string } | null = null,
		focusQueue = false,
	) => {
		void setFilters({
			opsView: next,
			opsOwner: person?.id ?? null,
			opsPage: null,
			opsQuery: null,
			...(focusQueue ? { opsSource: null } : {}),
		});
		if (focusQueue) {
			queueHeading.current?.focus({ preventScroll: true });
			queueHeading.current?.scrollIntoView({
				block: "nearest",
				behavior: "instant",
			});
		}
	};
	const priority = items?.counts.overdue
		? "overdue"
		: items?.counts.dueSoon
			? "dueSoon"
			: items?.counts.aged
				? "aged"
				: "pending";
	const metricNotes = {
		today: label("北京时间", "Beijing time", "北京時間"),
		pending: `≥ ${assignmentBacklogHours}h · ${items?.counts.aged ?? "—"} ${label("条", "records", "筆")}`,
		waiting: `${label("即将到期", "Due soon", "即將到期")} · ${items?.counts.dueSoon ?? "—"}`,
		overdue: `${label("首响时限", "Reply target", "首響時限")} · ${items?.hours ?? "—"}h`,
	};
	const detailLink = (id: string) => {
		const href = `${url("/mail/inquiries")}?inquiry=${encodeURIComponent(id)}`;
		return {
			href,
			onNavigate(event: { preventDefault(): void }) {
				event.preventDefault();
				const deskPath = location.pathname;
				void setFilters(filters).then(() => {
					if (location.pathname === deskPath) router.push(href);
				});
			},
		};
	};
	const choose = (r: InquiryRow) => {
		setSelect(r);
		setOwner("");
		assign.reset();
	};
	const denied =
		feed.status === "denied" ||
		["401", "403"].includes(queue.error?.message ?? "");
	if (denied)
		return (
			<p role="alert" className="p-5">
				{t("websiteInquiry.denied")}
			</p>
		);
	return (
		<div
			className="op-desk"
			ref={desk}
			data-motion={enabled ? "on" : "off"}
			data-event={focus?.kind ?? "idle"}
		>
			<section className="op-hero">
				<div className="op-sky">
					<canvas
						ref={bindCanvas}
						tabIndex={0}
						aria-label={label(
							"询盘来源地球仪，可左右拖动或用方向键旋转",
							"Inquiry locations. Drag or use arrow keys to rotate.",
						)}
					/>
					<span data-hub className="op-hub" />
					<div className="op-intro">
						<small>
							<Globe2 size={14} />
							{label("官网询盘", "Website inquiries")} · Pangoo
						</small>
						<h1>{label("运营工作台", "Operations workbench")}</h1>
						<p className="op-signal">
							<i />
							{focus
								? kinds[focus.kind]
								: label("等待询盘动态", "Waiting for inquiry events")}{" "}
							{focus && (
								<Link {...detailLink(focus.messageId)}>{focus.title}</Link>
							)}
						</p>
						{items && items.counts[priority] > 0 && (
							<button
								type="button"
								className="op-primary"
								onClick={() => go(priority, null, true)}
							>
								{label("优先处理", "Review first", "優先處理")} ·{" "}
								{metricNames[priority]} <b>{items.counts[priority]}</b>
								<ArrowRight size={15} />
							</button>
						)}
					</div>
					<div
						className="op-live-controls"
						data-online={feed.status === "online"}
					>
						<button
							type="button"
							className="op-control"
							aria-pressed={!enabled}
							disabled={reduced}
							onClick={() => {
								setPaused(!paused);
								feed.clearMotion();
							}}
						>
							{enabled ? <Pause size={13} /> : <Play size={13} />}{" "}
							{reduced
								? label("已遵循系统减少动态效果设置", "System reduced motion")
								: enabled
									? label("暂停动效", "Pause motion")
									: label("开启动效", "Enable motion")}
						</button>
						<span className="op-connection" role="status">
							{feed.status === "online"
								? label("已连接", "Connected")
								: feed.status === "connecting"
									? label("连接中", "Connecting")
									: label(
											"连接中断，正在重试",
											"Connection interrupted · retrying",
										)}
						</span>
					</div>
				</div>
				<div className="op-metrics">
					{(["today", "pending", "waiting", "overdue"] as const).map((k, i) => (
						<button
							key={k}
							type="button"
							onClick={() => go(k, null, true)}
							data-metric={k}
							aria-pressed={view === k}
						>
							<span>
								{metricNames[k]}
								<small>{metricNotes[k]}</small>
							</span>
							<strong
								key={items?.counts[k]}
								style={{
									color: ["#83ece4", "#ffd394", "#c9afff", "#ffa3bc"][i],
								}}
							>
								{items?.counts[k] ?? "—"}
							</strong>
						</button>
					))}
				</div>
			</section>
			<section
				className="op-tape"
				aria-label={label("最近动态", "Recent events")}
			>
				<b>
					<Activity size={16} />
					{label("最近动态", "Recent events")}
				</b>
				{feed.recent.length ? (
					feed.recent.slice(0, 3).map((e) => (
						<Link key={e.id} {...detailLink(e.messageId)}>
							<small style={{ color: tones[e.kind] }}>
								{kinds[e.kind]} <time>{formatTime(e.at)}</time>
							</small>
							<strong>
								{e.title}
								{e.owner && ` · ${e.owner}`}
							</strong>
						</Link>
					))
				) : (
					<span>
						{feed.status === "connecting"
							? t("websiteInquiry.loading")
							: label("暂无近期询盘动态", "No recent inquiry events")}
					</span>
				)}
			</section>
			<div className="op-grid">
				<section className="op-card" data-queue>
					<header>
						<h2 tabIndex={-1} ref={queueHeading}>
							<Inbox />
							{label("询盘处理队列", "Inquiry queue", "詢盤處理佇列")}
						</h2>
						<Link href={url("/mail/inquiries")}>
							{label("询盘管理", "Manage inquiries")} ↗
						</Link>
					</header>
					<div className="op-tools">
						<label className="op-view">
							<ListFilter size={15} />
							<select
								aria-label={label("队列筛选", "Queue filter", "佇列篩選")}
								value={view}
								onChange={(e) => go(e.target.value as QueueView)}
							>
								{views.map((v) => (
									<option key={v} value={v}>
										{metricNames[v]}
										{items && origin === "all" && !memberId && !search
											? ` · ${items.counts[v]}`
											: ""}
									</option>
								))}
							</select>
						</label>
						<label className="op-view op-origin">
							<select
								aria-label={label("记录来源", "Record source", "記錄來源")}
								value={origin}
								onChange={(e) => {
									void setFilters({
										opsSource: e.target.value as InquiryOrigin,
										opsPage: null,
									});
								}}
							>
								{origins.map((o) => (
									<option key={o} value={o}>
										{originNames[o]}
									</option>
								))}
							</select>
						</label>
						{memberId && (
							<button
								type="button"
								className="op-owner-chip"
								onClick={() =>
									void setFilters({ opsOwner: null, opsPage: null })
								}
								aria-label={label(
									"清除负责人筛选",
									"Clear owner filter",
									"清除負責人篩選",
								)}
							>
								{workload.find((m) => m.id === memberId)?.name ??
									label("已选负责人", "Selected owner", "已選負責人")}{" "}
								×
							</button>
						)}
						<input
							type="search"
							aria-label={label("搜索询盘", "Search inquiries")}
							placeholder={label("搜索客户或需求", "Search inquiries")}
							maxLength={200}
							value={search}
							onChange={(e) => {
								void setFilters({ opsQuery: e.target.value, opsPage: null });
							}}
						/>
					</div>
					{queue.isError ? (
						<p role="alert" className="op-empty">
							{label("询盘读取失败", "Could not load inquiries")}{" "}
							<button type="button" onClick={() => queue.refetch()}>
								{t("websiteInquiry.retry")}
							</button>
						</p>
					) : (
						<div className="op-table">
							<table aria-busy={queue.isPending || queue.isPlaceholderData}>
								<thead>
									<tr>
										{[
											label("客户", "Customer"),
											label("需求摘要", "Request"),
											label("处理时效", "Timing", "處理時效"),
											label("操作", "Action"),
										].map((v) => (
											<th key={v}>{v}</th>
										))}
									</tr>
								</thead>
								<tbody>
									{visible?.rows.map((r) => (
										<tr key={r.messageId} data-inquiry={r.messageId}>
											<td>
												<Link {...detailLink(r.messageId)}>{r.title}</Link>
												<small>
													{[
														r.country,
														r.owner,
														r.imported && originNames.imported,
													]
														.filter(Boolean)
														.join(" · ")}
												</small>
											</td>
											<td title={r.request}>{r.request || "—"}</td>
											<td>
												<ResponseClock
													row={r}
													snapshot={visible}
													formatTime={formatTime}
													language={language}
												/>
											</td>
											<td>
												{r.status === "UNASSIGNED" ||
												r.status === "ASSIGNED" ? (
													<button type="button" onClick={() => choose(r)}>
														{t(
															r.status === "ASSIGNED"
																? "websiteInquiry.reassign"
																: "websiteInquiry.assign",
														)}
													</button>
												) : (
													t(
														r.status === "REPLIED"
															? "websiteInquiry.REPLIED"
															: "websiteInquiry.INVALID",
													)
												)}
											</td>
										</tr>
									))}
								</tbody>
							</table>
							{!visible?.rows.length && (
								<p className="op-empty">
									{queue.isPending || queue.isPlaceholderData
										? t("websiteInquiry.loading")
										: label("没有符合条件的询盘", "No matching inquiries")}
								</p>
							)}
						</div>
					)}
					{visible && (
						<footer>
							<span>
								{visible.total} {label("条", "records")}
							</span>
							<div>
								<button
									type="button"
									disabled={visible.page <= 1}
									onClick={() => void setFilters({ opsPage: visible.page - 1 })}
								>
									{t("websiteInquiry.prev")}
								</button>{" "}
								{visible.page} / {Math.max(1, Math.ceil(visible.total / 10))}{" "}
								<button
									type="button"
									disabled={visible.page * 10 >= visible.total}
									onClick={() => void setFilters({ opsPage: visible.page + 1 })}
								>
									{t("websiteInquiry.next")}
								</button>
							</div>
						</footer>
					)}
				</section>
				<aside>
					<section className="op-card" data-alerts>
						<header>
							<h2>
								<Timer />
								{label("优先跟进", "Priority follow-up", "優先跟進")}
							</h2>
							<Clock3 size={15} aria-hidden="true" />
						</header>
						<div className="op-priorities">
							{(["overdue", "dueSoon", "aged"] as const).map((k) => (
								<button
									type="button"
									key={k}
									data-priority={k}
									aria-pressed={view === k && !memberId}
									onClick={() => go(k, null, true)}
								>
									<span>
										<i />
										{metricNames[k]}
									</span>
									<small>
										{k === "aged"
											? `≥ ${assignmentBacklogHours}h`
											: k === "dueSoon"
												? `≤ ${Math.min(items?.hours ?? dueSoonHours, dueSoonHours)}h`
												: label("待首响", "Awaiting reply", "待首響")}
									</small>
									<b>{items?.counts[k] ?? "—"}</b>
									<ArrowRight size={13} />
								</button>
							))}
						</div>
						{!!items?.alerts.length && (
							<h3 className="op-section-label">
								{label("超时最久", "Longest overdue", "逾時最久")}
							</h3>
						)}
						{items?.alerts.map((r) => (
							<div
								key={r.messageId}
								className="op-risk"
								data-alert={r.messageId}
							>
								<i />
								<div>
									<Link {...detailLink(r.messageId)}>{r.title}</Link>
									<small>
										{r.owner} · {label("超时", "Overdue", "逾時")}{" "}
										{durationText(
											Date.parse(items.now) -
												Date.parse(r.assignedAt ?? items.now) -
												items.hours * 3600000,
											language,
										)}
									</small>
								</div>
								<button type="button" onClick={() => choose(r)}>
									{t("websiteInquiry.reassign")}
								</button>
							</div>
						))}
						{!items?.alerts.length && (
							<p className="op-empty">
								{!items
									? "—"
									: label("暂无首响超时", "No overdue first replies")}
							</p>
						)}
					</section>
					<section className="op-card" data-team>
						<header>
							<h2>
								<Users />
								{label("业务员负荷", "Team workload")}
							</h2>
						</header>
						<div className="op-team op-label">
							<span>{label("业务员", "Sales rep")}</span>
							<span>{label("待回复", "Pending")}</span>
							<span>{label("已超时", "Overdue", "已逾時")}</span>
						</div>
						{workload.map((m) => (
							<button
								type="button"
								key={m.id}
								className="op-team op-member"
								data-member={m.id}
								onClick={() => go("waiting", m, true)}
								aria-pressed={memberId === m.id}
							>
								<span>
									<span className="op-person">
										{m.name}
										<small>
											{m.recentAssigned !== null
												? label(
														"近 7 天分配",
														"Assigned in 7d",
														"近 7 天分配",
													) +
													" · " +
													m.recentAssigned
												: team.isSuccess && !team.isError
													? label(
															"当前不可接单",
															"Unavailable for new assignments",
															"目前不可接單",
														)
													: label(
															"已有待跟进询盘",
															"Has open inquiries",
															"已有待跟進詢盤",
														)}
										</small>
									</span>
									<ArrowRight size={12} />
								</span>
								<span>{items ? m.pending : "—"}</span>
								<span data-warn={m.overdue > 0}>{items ? m.overdue : "—"}</span>
							</button>
						))}
						{!workload.length && (
							<p className="op-empty">
								{team.isError
									? label("负荷读取失败", "Workload unavailable")
									: team.isPending
										? "—"
										: label("暂无可分配业务员", "No eligible sales reps")}
							</p>
						)}
					</section>
				</aside>
			</div>
			{enabled && feed.active && (
				<EventMotion
					key={feed.active.id}
					event={feed.active}
					orbit={orbit}
					desk={desk}
				/>
			)}
			{select && (
				<dialog
					ref={bindDialog}
					className="op-dialog"
					aria-label={t("websiteInquiry.choose")}
					onCancel={() => setSelect(null)}
				>
					<form
						onSubmit={(e) => {
							e.preventDefault();
							if (owner)
								assign.mutate({
									messageId: select.messageId,
									version: select.version,
									action: "ASSIGN",
									ownerId: owner,
								});
						}}
					>
						<h2>{t("websiteInquiry.choose")}</h2>
						<p>{select.title}</p>
						{suggestion && (
							<button
								type="button"
								className="op-suggestion"
								onClick={() => setOwner(suggestion.id)}
								aria-pressed={owner === suggestion.id}
							>
								<small>
									{label("待首响最少", "Fewest awaiting reply", "待首響最少")}
								</small>
								<strong>{suggestion.name}</strong>
								<span>
									{label("待首响", "Awaiting reply", "待首響")}{" "}
									{suggestion.pending} ·{" "}
									{label("近 7 天分配", "Assigned in 7d", "近 7 天分配")}{" "}
									{suggestion.recentAssigned}
								</span>
							</button>
						)}
						<select
							aria-label={t("websiteInquiry.owner")}
							value={owner}
							onChange={(e) => setOwner(e.target.value)}
						>
							<option value="">{t("websiteInquiry.choose")}</option>
							{candidates.map((m) => (
								<option key={m.id} value={m.id}>
									{m.name} · {label("待首响", "Awaiting reply", "待首響")}{" "}
									{m.pending} ·{" "}
									{label("近 7 天分配", "Assigned in 7d", "近 7 天分配")}{" "}
									{m.recentAssigned}
								</option>
							))}
						</select>
						{!candidates.length && (
							<p role="status">
								{team.isPending
									? t("websiteInquiry.loading")
									: team.isError
										? label(
												"负荷读取失败",
												"Workload unavailable",
												"負荷讀取失敗",
											)
										: label(
												"暂无其他可分配业务员",
												"No eligible recipient available",
												"暫無其他可分配業務員",
											)}
							</p>
						)}
						{assign.error && (
							<p role="alert">
								{assign.error.message}{" "}
								<Link {...detailLink(select.messageId)}>
									{label("查看最新询盘", "View latest inquiry", "檢視最新詢盤")}{" "}
									↗
								</Link>
							</p>
						)}
						<footer>
							<button type="button" onClick={() => setSelect(null)}>
								{label("关闭", "Close")}
							</button>
							<button
								disabled={
									!candidates.some((m) => m.id === owner) || assign.isPending
								}
								type="submit"
							>
								{t("websiteInquiry.assign")}
							</button>
						</footer>
					</form>
				</dialog>
			)}
		</div>
	);
}

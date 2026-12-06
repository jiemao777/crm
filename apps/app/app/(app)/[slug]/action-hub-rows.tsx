"use client";

import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import { formatMoneyCompact } from "@crm/ui/lib/format";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Paperclip } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { RecordLink } from "@/components/crm/record-sheet/record-link";
import { shanghaiDate } from "@/lib/business-date";
import { useLanguage } from "@/lib/i18n";
import { mailMessagePath } from "@/lib/mail-message-path";
import { buyerLocalTime, isBuyerWorkingHours } from "@/lib/timezones";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { TRUNCATE_LINK } from "./lark-cockpit";

type Insights = RouterOutputs["dashboard"]["insights"];
export type HubMail =
	| Insights["inboundMail"]["items"][number]
	| Insights["waitingReply"]["items"][number];
export type HubTask =
	RouterOutputs["dashboard"]["summary"]["todayTasks"][number];
export type Zone = { timeZone: string; inferred: boolean } | null;

export function useHubText() {
	const { language } = useLanguage();
	return (zh: string, en: string) => (language === "en" ? en : zh);
}

export function mailZone(mail: HubMail) {
	return "toEmail" in mail ? mail.company?.localTimeZone : mail.localTimeZone;
}

export function mailHours(mail: HubMail) {
	return Math.max(
		0,
		Math.floor((Date.now() - Date.parse(mail.lastMessageAt)) / 3600000),
	);
}

export function CustomerClock({ zone }: { zone?: Zone }) {
	const t = useHubText();
	if (!zone) return null;
	const working = isBuyerWorkingHours(zone.timeZone, new Date());
	const status = working
		? t("上班中", "Working hours")
		: t("休息中", "Outside working hours");
	return (
		<span
			className={
				working
					? "inline-flex shrink-0 items-center gap-1 rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-emerald-700 dark:text-emerald-400"
					: "inline-flex shrink-0 items-center gap-1 rounded-md bg-muted/70 px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground"
			}
			title={
				zone.timeZone +
				(zone.inferred ? t("（按国家推算）", " (inferred)") : "")
			}
		>
			<span
				aria-hidden
				className={
					working
						? "size-1.5 rounded-full bg-emerald-500"
						: "size-1.5 rounded-full bg-muted-foreground/50"
				}
			/>
			{buyerLocalTime(zone.timeZone, t("zh-CN", "en-US"))} · {status}
		</span>
	);
}

export function OrderBadge({ order }: { order: HubMail["activeOrder"] }) {
	const t = useHubText();
	return (
		order && (
			<span className="shrink-0 rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-emerald-700 dark:text-emerald-400">
				{t("在手订单", "Open orders")}{" "}
				{order.totalCents === null
					? order.count
					: formatMoneyCompact(order.totalCents, order.currency)}
			</span>
		)
	);
}

export function useMailAction() {
	const trpc = useTRPC(),
		cache = useCrmCache(),
		t = useHubText();
	const change = useMutation(
		trpc.mailWork.change.mutationOptions({
			onSuccess: () => cache.mailWork(),
			onError: (error) => {
				toast.error(error.message);
				void cache.mailWork();
			},
		}),
	);
	return {
		busy: change.isPending,
		apply: (mail: HubMail, done = false, onSaved?: () => void) => {
			if (mail.version === null || !mail.workItemId || change.isPending) return;
			change.mutate(
				{
					threadId: mail.workItemId,
					expectedVersion: mail.version,
					status: done ? "DONE" : "toEmail" in mail ? "WAITING" : "NEEDS_REPLY",
					snoozedUntil: done
						? null
						: new Date(Date.now() + 86400000).toISOString(),
				},
				{
					onSuccess: () => {
						onSaved?.();
						toast.success(
							done
								? t("已标为已处理", "Marked done")
								: t("已延后一天提醒", "Reminder snoozed for one day"),
						);
					},
				},
			);
		},
	};
}

export function MailRow({
	mail,
	recent,
	onPreview,
}: {
	mail: HubMail;
	recent: boolean;
	onPreview: () => void;
}) {
	const t = useHubText(),
		url = useWorkspaceUrl(),
		action = useMailAction(),
		access = useAccess();
	const waiting = "daysSilent" in mail,
		hours = mailHours(mail);
	const canUpdate = Boolean(mail.workItemId) && access.can("mail", "update");
	const canMarkDone = canUpdate && !waiting && !recent;
	const red = waiting ? mail.daysSilent >= 4 : !recent && hours >= 24,
		amber = waiting || (!recent && hours >= 12);
	const stripe = red
		? "border-l-rose-500"
		: amber
			? "border-l-amber-500"
			: "border-l-primary";
	const status = waiting
		? t(`已发 ${mail.daysSilent} 天未回`, `Sent ${mail.daysSilent}d ago`)
		: recent
			? t("最新来信", "Recent mail")
			: t(`等回复 ${hours}h`, `Waiting ${hours}h`);
	const statusClass = red
		? "rounded-md bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold tabular-nums whitespace-nowrap text-rose-600 dark:text-rose-400"
		: amber
			? "rounded-md bg-amber-500/12 px-2 py-0.5 text-[11px] font-semibold tabular-nums whitespace-nowrap text-amber-700 dark:text-amber-400"
			: "rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums whitespace-nowrap text-muted-foreground";
	return (
		<article
			className={`group flex min-w-0 items-start justify-between gap-3 rounded-xl border border-l-[3px] bg-card px-3.5 py-2.5 transition hover:bg-muted/40 ${stripe}`}
		>
			<div className="min-w-0 flex-1 space-y-1">
				<div className="flex min-w-0 flex-wrap items-center gap-1.5">
					<Link
						className="min-w-0 max-w-full truncate text-[13.5px] font-semibold text-foreground hover:text-primary hover:underline"
						title={mail.subject}
						href={url(mailMessagePath(mail))}
					>
						{mail.subject}
					</Link>
					{mail.attachmentCount > 0 && (
						<span
							className="inline-flex shrink-0 items-center gap-0.5 rounded bg-muted px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground"
							title={t("附件", "Attachments")}
						>
							<Paperclip size={11} />
							{mail.attachmentCount}
						</span>
					)}
					<OrderBadge order={mail.activeOrder} />
				</div>
				{mail.snippet && (
					<p className="truncate text-xs text-muted-foreground">
						{mail.snippet}
					</p>
				)}
				<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-xs text-muted-foreground">
					{mail.company && (
						<div
							className={
								TRUNCATE_LINK +
								" max-w-44 basis-auto font-medium text-foreground"
							}
						>
							<RecordLink kind="company" id={mail.company.id}>
								{mail.company.name}
							</RecordLink>
						</div>
					)}
					<CustomerClock zone={mailZone(mail)} />
					<span className="min-w-0 truncate text-[11.5px]">
						{waiting
							? mail.toName || mail.toEmail
							: mail.fromName || mail.fromEmail}
					</span>
				</div>
			</div>
			<div className="flex shrink-0 flex-col items-end justify-between gap-2">
				<span className={statusClass}>{status}</span>
				<div className="flex items-center gap-1 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
					<Button
						size="xs"
						variant="ghost"
						className="h-7 rounded-lg bg-primary/10 px-2.5 text-xs font-medium text-primary hover:bg-primary/15 hover:text-primary"
						onClick={onPreview}
					>
						{waiting
							? t("去催跟", "Follow up")
							: t("预览/速回", "Preview / reply")}
					</Button>
					{canUpdate && (
						<Button
							size="xs"
							variant="outline"
							className="h-7 rounded-lg px-2 text-[11px]"
							disabled={action.busy}
							onClick={() => action.apply(mail)}
						>
							{t("明天", "Tomorrow")}
						</Button>
					)}
					{canMarkDone && (
						<Button
							size="xs"
							variant="outline"
							className="h-7 rounded-lg px-2 text-[11px]"
							disabled={action.busy}
							onClick={() => action.apply(mail, true)}
						>
							{t("已处理", "Mark done")}
						</Button>
					)}
				</div>
			</div>
		</article>
	);
}

export function shanghaiTaskDate(
	preset: "tomorrow" | "after" | "monday",
	now = new Date(),
) {
	const day = new Date(`${shanghaiDate(now)}T00:00:00Z`);
	const ahead =
		preset === "monday"
			? (8 - day.getUTCDay()) % 7 || 7
			: preset === "after"
				? 2
				: 1;
	day.setUTCDate(day.getUTCDate() + ahead);
	return new Date(
		day.toISOString().slice(0, 10) +
			(preset === "monday" ? "T09:30:00+08:00" : "T10:00:00+08:00"),
	).toISOString();
}

export function TaskRow({
	task,
	overdue,
}: {
	task: HubTask;
	overdue: boolean;
}) {
	const t = useHubText(),
		access = useAccess(),
		trpc = useTRPC(),
		cache = useCrmCache(),
		client = useQueryClient();
	const [edit, setEdit] = useState<"complete" | "date" | null>(null),
		[note, setNote] = useState("");
	const refresh = async () => {
		setEdit(null);
		await Promise.all([
			cache.activity(),
			client.invalidateQueries(trpc.dashboard.tasks.pathFilter()),
			client.invalidateQueries(trpc.dashboard.summary.pathFilter()),
		]);
	};
	const complete = useMutation(
		trpc.activities.complete.mutationOptions({
			onSuccess: refresh,
			onError: (e) => toast.error(e.message),
		}),
	);
	const move = useMutation(
		trpc.activities.reschedule.mutationOptions({
			onSuccess: refresh,
			onError: (e) => toast.error(e.message),
		}),
	);
	const busy = complete.isPending || move.isPending,
		canEdit = access.can("followup", "update"),
		canLog =
			access.can("followup", "create") && Boolean(task.company || task.deal);
	const finish = (follow: boolean) =>
		complete.mutate({
			id: task.id,
			completed: true,
			result: {
				note: canLog ? note.trim() || undefined : undefined,
				followUpDueAt: follow
					? new Date(Date.now() + 3 * 86400000).toISOString()
					: undefined,
			},
		});
	return (
		<article className="grid min-w-0 gap-2 rounded-md border bg-background px-3 py-2.5">
			<div className="flex min-w-0 items-center gap-2">
				<input
					type="checkbox"
					checked={edit === "complete"}
					disabled={busy || !canEdit}
					aria-label={`${t("完成任务", "Complete task")} ${task.subject}`}
					onChange={(e) => setEdit(e.target.checked ? "complete" : null)}
					className="size-4 shrink-0 accent-primary"
				/>
				<span
					className="min-w-0 flex-1 truncate text-sm font-medium"
					title={task.subject ?? undefined}
				>
					{task.subject || t("跟进任务", "Follow-up task")}
				</span>
				<OrderBadge order={task.customerContext?.activeOrder ?? null} />
				{canEdit && (
					<Button
						size="xs"
						variant="ghost"
						disabled={busy}
						onClick={() => setEdit(edit === "date" ? null : "date")}
					>
						<CalendarClock size={14} />
						{t("改期", "Reschedule")}
					</Button>
				)}
			</div>
			<div className="flex min-w-0 flex-wrap items-center gap-2 pl-6 text-xs text-muted-foreground">
				{task.company && (
					<span className={`${TRUNCATE_LINK} max-w-48 text-primary`}>
						<RecordLink kind="company" id={task.company.id}>
							{task.company.name}
						</RecordLink>
					</span>
				)}
				<CustomerClock zone={task.customerContext?.localTimeZone} />
				{task.dueAt && (
					<span className={overdue ? "text-rose-700 dark:text-rose-400" : ""}>
						{overdue ? t("逾期", "Overdue") : t("今日", "Today")} ·{" "}
						{new Intl.DateTimeFormat(t("zh-CN", "en-US"), {
							timeZone: "Asia/Shanghai",
							month: "numeric",
							day: "numeric",
							hour: "2-digit",
							minute: "2-digit",
							hourCycle: "h23",
						}).format(new Date(task.dueAt))}
					</span>
				)}
			</div>
			{edit === "date" && (
				<div className="flex flex-wrap gap-1">
					{(
						[
							["tomorrow", t("明天 10:00", "Tomorrow 10:00")],
							["after", t("后天 10:00", "In two days 10:00")],
							["monday", t("下周一 09:30", "Next Monday 09:30")],
						] as const
					).map(([preset, label]) => (
						<Button
							key={preset}
							size="xs"
							variant="outline"
							disabled={busy}
							onClick={() =>
								move.mutate({ id: task.id, dueAt: shanghaiTaskDate(preset) })
							}
						>
							{label}
						</Button>
					))}
				</div>
			)}
			{edit === "complete" && (
				<div className="grid gap-2 rounded-md bg-muted/50 p-2">
					{canLog && (
						<Input
							aria-label={t("跟进结果", "Follow-up result")}
							placeholder={t(
								"顺手记一句跟进结果（可选，写入客户动态）",
								"Optional result for the customer timeline",
							)}
							value={note}
							onChange={(e) => setNote(e.target.value)}
							maxLength={2000}
						/>
					)}
					<div className="flex flex-wrap gap-1">
						{canLog && (
							<Button size="xs" disabled={busy} onClick={() => finish(true)}>
								{t("保存 + 3天后复跟", "Save + follow up in 3 days")}
							</Button>
						)}
						<Button
							size="xs"
							variant="outline"
							disabled={busy}
							onClick={() => finish(false)}
						>
							{t("仅完成", "Complete")}
						</Button>
						<Button
							size="xs"
							variant="ghost"
							disabled={busy}
							onClick={() => setEdit(null)}
						>
							{t("撤销", "Cancel")}
						</Button>
					</div>
				</div>
			)}
		</article>
	);
}

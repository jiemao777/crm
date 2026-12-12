"use client";

import {
	mailPendingInstant,
	mailPendingPresets,
	mailWallTime,
} from "@crm/db/mail-pending";
import { zonedDateFormat } from "@crm/db/zoned-date-format";
import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock3 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { MailToolbarHint } from "./mail-toolbar-hint";

export type PendingMailItem = { threadId: string; version: number | null };

export function MailPendingMenu({
	threadId,
	timeZone,
	items,
	onSaved,
	showLabel = false,
	disabled = false,
}: {
	threadId: string;
	timeZone: string;
	items?: PendingMailItem[];
	onSaved?: () => void;
	showLabel?: boolean;
	disabled?: boolean;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const txt = (zh: string, en: string) => localizeUiText(language, zh, en);
	const [open, setOpen] = useState(false);
	const [itemsAtOpen, setItemsAtOpen] = useState<PendingMailItem[]>([]);
	const [custom, setCustom] = useState(false);
	const [now, setNow] = useState(() => new Date());
	const [date, setDate] = useState("");
	const [time, setTime] = useState("19:00");
	const [error, setError] = useState("");
	const detail = useQuery({
		...trpc.mailWork.detail.queryOptions({ threadId }),
		enabled: !items,
		refetchInterval: 30000,
	});
	const change = useMutation(
		trpc.mailWork.change.mutationOptions({
			onSuccess: async () => {
				await client.invalidateQueries(trpc.mailWork.pathFilter());
				setOpen(false);
			},
			onError: (failure) => {
				setError(failure.message);
				void detail.refetch();
			},
		}),
	);
	const batch = useMutation(
		trpc.mailWork.changePending.mutationOptions({
			onSuccess: async () => {
				await client.invalidateQueries(trpc.mailWork.pathFilter());
				setOpen(false);
				onSaved?.();
				toast.success(txt("已设置待处理时间", "Pending time saved"));
			},
			onError: (failure) => {
				if (failure.data?.code === "CONFLICT")
					setError(
						txt(
							"邮件已更新，请刷新后重新选择。",
							"The mail changed. Refresh and select again.",
						),
					);
				else if (failure.data?.code === "FORBIDDEN")
					setError(
						txt(
							"所选邮件中有你无权设置的会话，请重新选择。",
							"You cannot schedule one or more selected conversations. Select again.",
						),
					);
				else setError(failure.message);
				void client.invalidateQueries(trpc.mailWork.pathFilter());
				void client.invalidateQueries(trpc.google.threads.pathFilter());
			},
		}),
	);
	const canEdit = items ? itemsAtOpen.length > 0 : detail.data?.canEdit;
	const busy = items ? batch.isPending : change.isPending;
	const loading = !items && detail.isFetching;
	const pending = items ? null : detail.data?.work?.snoozedUntil;
	const presets = useMemo(
		() => (open && !custom ? mailPendingPresets(now, timeZone) : []),
		[open, custom, now, timeZone],
	);
	let formatter: Intl.DateTimeFormat | undefined;
	function formatTime(at: Date) {
		formatter ??= zonedDateFormat(language === "en" ? "en-GB" : "zh-CN", {
			timeZone,
			weekday: "long",
			hour: "2-digit",
			minute: "2-digit",
			hourCycle: "h23",
		});
		return formatter.format(at);
	}
	function save(at: Date | null) {
		if (!canEdit || busy) return;
		if (at && at <= new Date()) {
			setError(txt("请选择未来的时间。", "Choose a future time."));
			return;
		}
		setError("");
		if (items) {
			if (at)
				batch.mutate({
					items: itemsAtOpen.map((item) => ({
						threadId: item.threadId,
						expectedVersion: item.version,
					})),
					action: "schedule",
					at: at.toISOString(),
				});
			return;
		}
		const work = detail.data?.work;
		change.mutate(
			{
				threadId,
				expectedVersion: work?.version ?? null,
				status: work?.status === "WAITING" ? "WAITING" : "NEEDS_REPLY",
				snoozedUntil: at?.toISOString() ?? null,
			},
			{
				onSuccess: () =>
					toast.success(
						at
							? txt("已设置待处理时间", "Pending time saved")
							: txt("已取消稍后处理", "Pending time cleared"),
					),
			},
		);
	}
	const trigger = (
		<PopoverTrigger asChild aria-label={txt("待处理", "Pending")}>
			<Button
				variant={showLabel ? "outline" : "ghost"}
				size={showLabel ? "sm" : "icon-sm"}
				disabled={disabled}
				title={
					showLabel
						? undefined
						: pending
							? `${txt("待处理", "Pending")}: ${formatTime(new Date(pending))}`
							: txt("待处理", "Pending")
				}
				className={pending ? "text-amber-600" : undefined}
			>
				<Clock3 />
				{showLabel && txt("待处理", "Pending")}
			</Button>
		</PopoverTrigger>
	);
	return (
		<Popover
			open={open}
			onOpenChange={(value) => {
				setOpen(value);
				if (value) {
					setNow(new Date());
					setCustom(false);
					setError("");
					if (items) {
						setItemsAtOpen(items);
						if (!items.length)
							setError(
								txt(
									"邮件列表已变化，请刷新后重新选择。",
									"The mail list changed. Refresh and select again.",
								),
							);
					} else void detail.refetch();
				}
			}}
		>
			{showLabel ? <MailToolbarHint>{trigger}</MailToolbarHint> : trigger}
			<PopoverContent
				align="end"
				className="w-[312px] max-w-[calc(100vw-24px)] gap-0 p-4"
				aria-label={txt("待处理时间", "Pending time")}
			>
				<p className="border-b pb-2 text-xs font-semibold">
					{custom
						? txt("自定义时间", "Custom time")
						: txt("请选择稍后处理时间：", "Choose a pending time:")}
				</p>
				{pending ? (
					<div className="flex items-center justify-between gap-2 border-b py-2 text-xs text-amber-700">
						<span>{formatTime(new Date(pending))}</span>
						<Button
							size="xs"
							variant="ghost"
							disabled={!canEdit || busy}
							onClick={() => save(null)}
						>
							{txt("取消待处理", "Clear pending")}
						</Button>
					</div>
				) : null}
				{custom ? (
					<form
						className="space-y-3 pt-3"
						onSubmit={(event) => {
							event.preventDefault();
							try {
								const values = new FormData(event.currentTarget);
								save(
									mailPendingInstant(
										String(values.get("date")),
										String(values.get("time")),
										timeZone,
									),
								);
							} catch (failure) {
								setError(
									failure instanceof Error ? failure.message : String(failure),
								);
							}
						}}
					>
						<label
							htmlFor={`pending-${threadId}-date`}
							className="flex items-center gap-3 text-xs"
						>
							{txt("日期", "Date")}
							<Input
								id={`pending-${threadId}-date`}
								name="date"
								type="date"
								aria-label={txt("日期", "Date")}
								defaultValue={date}
								required
							/>
						</label>
						<label
							htmlFor={`pending-${threadId}-time`}
							className="flex items-center gap-3 text-xs"
						>
							{txt("时间", "Time")}
							<Input
								id={`pending-${threadId}-time`}
								name="time"
								type="time"
								aria-label={txt("时间", "Time")}
								defaultValue={time}
								required
							/>
						</label>
						<div className="flex justify-end gap-2">
							<Button
								type="button"
								size="sm"
								variant="ghost"
								onClick={() => setCustom(false)}
							>
								{txt("返回", "Back")}
							</Button>
							<Button type="submit" size="sm" disabled={!canEdit || busy}>
								{txt("确定", "Confirm")}
							</Button>
						</div>
					</form>
				) : (
					<>
						{presets.map((preset) => (
							<button
								key={preset.key}
								type="button"
								className="flex h-8 w-full items-center justify-between gap-4 rounded-sm px-2 text-left text-xs hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
								disabled={preset.disabled || !canEdit || busy || loading}
								onClick={() => save(preset.at)}
							>
								<span>{txt(preset.label, preset.english)}</span>
								<span className="text-muted-foreground">
									{preset.key === "today" ? preset.time : formatTime(preset.at)}
								</span>
							</button>
						))}
						<button
							type="button"
							className="mt-1 border-t px-2 pt-3 text-left text-xs hover:text-primary"
							onClick={() => {
								setCustom(true);
								const initial = mailWallTime(
									pending ? new Date(pending) : new Date(Date.now() + 3600000),
									timeZone,
								);
								setDate(initial.date);
								setTime(
									pending ? initial.time : `${initial.time.slice(0, 2)}:00`,
								);
							}}
						>
							{txt("自定义时间", "Custom time")}
						</button>
					</>
				)}
				<p className="mt-3 text-[10px] text-muted-foreground">{timeZone}</p>
				{!items && detail.data && !detail.data.canEdit ? (
					<p className="pt-2 text-xs text-muted-foreground">
						{txt(
							"只有处理负责人或管理员可设置此邮件的待处理时间。",
							"Only the processing owner or an administrator can change this time.",
						)}
					</p>
				) : null}
				{error || (!items && detail.error) ? (
					<p role="alert" className="pt-2 text-xs text-destructive">
						{error || detail.error?.message}
					</p>
				) : null}
			</PopoverContent>
		</Popover>
	);
}

export function MailPendingTime({
	threadId,
	timeZone,
}: {
	threadId: string;
	timeZone: string;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const detail = useQuery({
		...trpc.mailWork.detail.queryOptions({ threadId }),
		refetchInterval: 30000,
	});
	const pending = detail.data?.work?.snoozedUntil;
	if (!pending || detail.data?.work?.status === "DONE" || detail.isError)
		return null;
	const at = new Date(pending);
	const wall = mailWallTime(at, timeZone);
	const today = mailWallTime(new Date(), timeZone).date;
	const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86400000)
		.toISOString()
		.slice(0, 10);
	const text =
		wall.date === today
			? `${localizeUiText(language, "今天", "Today")} ${wall.time}`
			: wall.date === tomorrow
				? `${localizeUiText(language, "明天", "Tomorrow")} ${wall.time}`
				: zonedDateFormat(language === "en" ? "en-GB" : "zh-CN", {
						timeZone,
						month: "2-digit",
						day: "2-digit",
						hour: "2-digit",
						minute: "2-digit",
						hourCycle: "h23",
					}).format(at);
	return (
		<span
			data-slot="mail-pending-time"
			className="inline-flex shrink-0 items-center gap-1 text-xs text-amber-700"
			title={timeZone}
		>
			<Clock3 className="size-3" />
			{text}
		</span>
	);
}

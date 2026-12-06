"use client";

import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardAction,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { Empty, EmptyDescription } from "@crm/ui/components/empty";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { toast } from "sonner";
import { SHANGHAI_TIME_ZONE, shanghaiDate } from "@/lib/business-date";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";
import { WorkbenchScheduleReminders } from "./workbench-schedule-reminders";

const CreateSchedule = dynamic(() =>
	import("@/components/crm/customer-schedule-create").then(
		(m) => m.CustomerScheduleCreate,
	),
);
type View = "week" | "month" | "list";
function day(date: Date) {
	return [
		date.getFullYear(),
		String(date.getMonth() + 1).padStart(2, "0"),
		String(date.getDate()).padStart(2, "0"),
	].join("-");
}
function addDays(date: Date, n: number) {
	return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n, 12);
}

export function WorkbenchAgenda() {
	const access = useAccess();
	return access.can("company", "read") ? (
		<Agenda canCreate={access.can("followup", "create")} />
	) : null;
}

function Agenda({ canCreate }: { canCreate: boolean }) {
	const { language, locale } = useLanguage(),
		zh = language !== "en";
	const trpc = useTRPC(),
		cache = useQueryClient();
	const [view, setView] = useState<View>("week");
	const [anchor, setAnchor] = useState(
		() => new Date(`${shanghaiDate()}T12:00:00`),
	);
	const [open, setOpen] = useState(false);
	const month = new Date(anchor.getFullYear(), anchor.getMonth(), 1, 12);
	const start =
		view === "week" ? addDays(anchor, -((anchor.getDay() + 6) % 7)) : month;
	const end =
		view === "week"
			? addDays(start, 7)
			: new Date(start.getFullYear(), start.getMonth() + 1, 1, 12);
	const dates: Date[] = [];
	for (let date = start; date < end; date = addDays(date, 1)) dates.push(date);
	const query = useQuery({
		...trpc.dashboard.agenda.queryOptions({
			from: day(start),
			to: day(end),
			timeZone: SHANGHAI_TIME_ZONE,
		}),
		refetchInterval: 60000,
	});
	const events = query.data ?? [];
	const touches = (row: (typeof events)[number], date: Date) => {
		const key = day(date);
		const first = row.isAllDay
			? row.startsAt.slice(0, 10)
			: shanghaiDate(new Date(row.startsAt));
		const last = new Date(new Date(row.endsAt).getTime() - 1);
		return (
			first <= key &&
			(row.isAllDay ? last.toISOString().slice(0, 10) : shanghaiDate(last)) >=
				key
		);
	};
	const displayed =
		view === "list" ? events : events.filter((row) => touches(row, anchor));
	const go = (n: number) =>
		setAnchor(
			view === "week"
				? addDays(anchor, n * 7)
				: new Date(start.getFullYear(), start.getMonth() + n, 1, 12),
		);
	const label = zh ? "新建日程" : "New schedule";
	return (
		<Card variant="workbench">
			<CardHeader>
				<CardTitle>{zh ? "日程" : "Schedule"}</CardTitle>
				<CardAction>
					{(["week", "month", "list"] as const).map((v, i) => (
						<Button
							key={v}
							size="sm"
							variant={view === v ? "secondary" : "ghost"}
							aria-pressed={view === v}
							onClick={() => setView(v)}
						>
							{(zh ? ["周", "月", "列表"] : ["Week", "Month", "List"])[i]}
						</Button>
					))}
					{canCreate && (
						<Button
							size="icon"
							variant="outline"
							aria-label={label}
							title={label}
							onClick={() => setOpen(true)}
						>
							<Plus aria-hidden />
						</Button>
					)}
				</CardAction>
			</CardHeader>
			{open && canCreate && (
				<CreateSchedule
					open
					initialDay={day(anchor)}
					shanghaiTime
					onOpenChange={setOpen}
					onCreated={(startsAt, allDay) => {
						setAnchor(
							new Date(
								`${
									allDay
										? startsAt.slice(0, 10)
										: shanghaiDate(new Date(startsAt))
								}T12:00:00`,
							),
						);
						void cache.invalidateQueries({
							queryKey: trpc.companies.myScheduleReminders.pathKey(),
						});
						toast.success(zh ? "日程已创建" : "Schedule created");
					}}
				/>
			)}
			<div className="flex flex-wrap items-center gap-2">
				<Button
					size="icon"
					variant="ghost"
					aria-label={zh ? "上一期" : "Previous period"}
					onClick={() => go(-1)}
				>
					<ChevronLeft />
				</Button>
				<span className="text-sm font-medium">
					{view === "week"
						? `${day(start)} – ${day(addDays(end, -1))}`
						: month.toLocaleDateString(locale, {
								year: "numeric",
								month: "long",
							})}
				</span>
				<Button
					size="icon"
					variant="ghost"
					aria-label={zh ? "下一期" : "Next period"}
					onClick={() => go(1)}
				>
					<ChevronRight />
				</Button>
				<Button
					variant="ghost"
					size="sm"
					onClick={() => setAnchor(new Date(`${shanghaiDate()}T12:00:00`))}
				>
					{zh ? "今天" : "Today"}
				</Button>
			</div>
			{view !== "list" && (
				<div className="grid grid-cols-7 gap-1 text-center text-xs">
					{Array.from({ length: 7 }, (_, day) =>
						addDays(new Date(2024, 0, 1, 12), day),
					).map((date) => (
						<span key={date.getTime()}>
							{date.toLocaleDateString(locale, {
								weekday: "short",
							})}
						</span>
					))}
					{dates.map((date, i) => {
						const count = events.filter((row) => touches(row, date)).length;
						return (
							<button
								type="button"
								key={day(date)}
								aria-label={day(date)}
								aria-pressed={day(date) === day(anchor)}
								onClick={() => setAnchor(date)}
								style={
									i === 0
										? { gridColumnStart: ((date.getDay() + 6) % 7) + 1 }
										: undefined
								}
								className="grid min-h-9 place-content-center justify-items-center rounded hover:bg-accent aria-pressed:bg-primary aria-pressed:text-primary-foreground"
							>
								{date.getDate()}
								{count > 0 && (
									<span className="size-1 rounded-full bg-current" />
								)}
							</button>
						);
					})}
				</div>
			)}
			{query.isError ? (
				<div role="alert">
					{query.error.message}{" "}
					<Button variant="link" onClick={() => void query.refetch()}>
						{zh ? "重试" : "Retry"}
					</Button>
				</div>
			) : query.isPending ? (
				<p>{zh ? "正在读取日程…" : "Loading schedule…"}</p>
			) : displayed.length === 0 ? (
				<Empty size="compact">
					<EmptyDescription>
						{zh
							? view === "list"
								? "本月暂无日程"
								: "当天暂无日程"
							: "No events in this period"}
					</EmptyDescription>
				</Empty>
			) : (
				<div className="grid max-h-72 gap-1 overflow-y-auto">
					{displayed.map((row) => {
						const fmt = (iso: string) =>
							new Date(iso).toLocaleString(locale, {
								timeZone: row.isAllDay ? "UTC" : SHANGHAI_TIME_ZONE,
								month: "short",
								day: "numeric",
								...(row.isAllDay ? {} : { hour: "2-digit", minute: "2-digit" }),
							});
						return (
							<details
								key={row.id + row.startsAt}
								className="rounded border-b px-2 py-1.5 text-sm"
							>
								<summary className="cursor-pointer">
									<span className="font-medium">{row.title}</span>{" "}
									<span className="text-xs text-muted-foreground">
										{fmt(row.startsAt)}
										{row.isAllDay ? (zh ? " · 全天" : " · All day") : ""}
									</span>
								</summary>
								<div className="grid gap-1 py-2 text-xs">
									<p>
										{fmt(row.startsAt)} –{" "}
										{fmt(
											row.isAllDay
												? new Date(
														new Date(row.endsAt).getTime() - 1,
													).toISOString()
												: row.endsAt,
										)}
									</p>
									{row.company && <p>{row.company.name}</p>}
									<p>{row.participants.join("、")}</p>
									{row.description && (
										<p className="whitespace-pre-wrap">{row.description}</p>
									)}
								</div>
							</details>
						);
					})}
				</div>
			)}
			<details className="border-t pt-2 text-sm">
				<summary className="cursor-pointer">
					{zh ? "日程提醒" : "Schedule reminders"}
				</summary>
				<div className="pt-2">
					<WorkbenchScheduleReminders />
				</div>
			</details>
		</Card>
	);
}

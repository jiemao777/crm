"use client";

import { grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Field, FieldError, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	MailOrganizationActions,
	MailOrganizationFields,
	MailOrganizationHint,
	MailOrganizationRow,
	MailOrganizationStack,
} from "@crm/ui/components/mail-organization-layout";
import { MailSettingSelect } from "@crm/ui/components/mail-setting-select";
import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";
import {
	currentTrackingEvents,
	currentTrackingList,
	defaultTrackingFilters,
	TRACKING_OPENED,
	TRACKING_OUTCOMES,
	type TrackingFilters,
	trackingFilterInput,
	trackingQueryKey,
	trackingReadDenied,
} from "./mail-tracking-state";

export function MailTrackingPanel({ open }: { open: boolean }) {
	const { language } = useLanguage();
	const trpc = useTRPC();
	const access = useQuery({
		...trpc.access.me.queryOptions(),
		enabled: open,
		staleTime: 0,
		retry: false,
		refetchOnMount: "always",
		refetchInterval: open ? 15000 : false,
		refetchIntervalInBackground: false,
	});
	const userId = access.data?.userId;
	const canRead =
		open &&
		!access.isError &&
		access.isFetchedAfterMount &&
		!!access.data &&
		(!access.data.enabled ||
			grantScopes(access.data.grants, "mail", "read").length > 0);
	if (!canRead || !userId)
		return (
			<MailOrganizationStack>
				<MailOrganizationHint>
					{access.isPending
						? language !== "en"
							? localizeUiText(language, "正在检查追踪读取权限…")
							: "Checking tracking access…"
						: language !== "en"
							? localizeUiText(language, "当前无法读取追踪记录。")
							: "Tracking records are unavailable."}
				</MailOrganizationHint>
				<Button
					variant="outline"
					disabled={access.isFetching}
					onClick={() => void access.refetch()}
				>
					{language !== "en"
						? localizeUiText(language, "刷新追踪权限")
						: "Refresh tracking access"}
				</Button>
			</MailOrganizationStack>
		);
	return (
		<TrackingSession
			key={`${userId}:${open}`}
			userId={userId}
			open={open}
			canRead={canRead}
		/>
	);
}

function TrackingSession({
	userId,
	open,
	canRead,
}: {
	userId: string;
	open: boolean;
	canRead: boolean;
}) {
	const { language, locale } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const id = useId();
	const [filters, setFilters] = useState(defaultTrackingFilters);
	const [listCursors, setListCursors] = useState<string[]>([]);
	const [eventCursors, setEventCursors] = useState<string[]>([]);
	const [generation, setGeneration] = useState(0);
	const [eventGeneration, setEventGeneration] = useState(0);
	const [selectedId, setSelectedId] = useState<string>();
	const filterInput = trackingFilterInput(filters);
	const listOptions = trpc.mailAutomation.trackingListPage.queryOptions({
		...(filterInput ?? { opened: "ALL", outcome: "ALL" }),
		cursor: listCursors.at(-1),
		limit: 20,
	});
	const list = useQuery({
		...listOptions,
		queryKey: trackingQueryKey(listOptions.queryKey, userId, generation),
		enabled: open && canRead && !!filterInput,
		staleTime: 0,
		retry: false,
		refetchOnMount: "always",
		refetchInterval: open ? 10000 : false,
		refetchIntervalInBackground: false,
	});
	const sources = currentTrackingList(
		{ ...list, open, userId, canRead, valid: !!filterInput },
		list.data,
	);
	const selected = sources?.items.find((item) => item.id === selectedId);
	const eventOptions = trpc.mailAutomation.trackingDetailPage.queryOptions({
		trackingId: selected?.id ?? "",
		cursor: eventCursors.at(-1),
		limit: 20,
	});
	const events = useQuery({
		...eventOptions,
		queryKey: trackingQueryKey(eventOptions.queryKey, userId, eventGeneration),
		enabled: open && canRead && !!selected,
		staleTime: 0,
		retry: false,
		refetchOnMount: "always",
		refetchInterval: open && selected ? 10000 : false,
		refetchIntervalInBackground: false,
	});
	const visible = trackingReadDenied(events.error) ? undefined : sources;
	const visibleSelected = visible?.items.find((item) => item.id === selectedId);
	const details = currentTrackingEvents(
		events,
		events.data,
		visibleSelected?.id,
	);
	function clearDetails() {
		setSelectedId(undefined);
		setEventCursors([]);
		setEventGeneration((value) => value + 1);
	}
	function page(cursors: string[]) {
		setListCursors(cursors);
		setGeneration((value) => value + 1);
		clearDetails();
	}
	function change<K extends keyof TrackingFilters>(
		key: K,
		value: TrackingFilters[K],
	) {
		setFilters((current) => ({
			...current,
			[key]: value,
			...(key === "opened" && value === "UNOPENED" ? { from: "", to: "" } : {}),
		}));
		page([]);
	}
	const date = (value: string | null) =>
		value ? new Date(value).toLocaleString(locale) : "—";
	const openedLabels = {
		ALL: txt("全部", "All"),
		OPENED: txt("已打开", "Opened"),
		UNOPENED: txt("未打开", "Unopened"),
	};
	const outcomeLabels = {
		ALL: txt("全部", "All"),
		ACCEPTED: txt("已接受发送", "Accepted"),
		REJECTED: txt("发送被拒绝", "Rejected"),
		PARTIAL: txt("部分接受", "Partially accepted"),
		UNKNOWN: txt("结果未确认", "Unknown"),
		SUBMITTING: txt("正在提交", "Submitting"),
		RELEASED: txt("已释放", "Released"),
	};
	return (
		<MailOrganizationStack>
			<MailOrganizationHint>
				{txt(
					"已打开表示记录了图片加载事件。图片代理与图片屏蔽会影响统计，不能据此确定每位收件人是否阅读，也不代表送达。日期以 UTC 筛选任意一条实际加载事件；明细时间按当前浏览器时区显示。",
					"Opened means an image load was recorded. Image proxies and blocking affect counts; these events do not establish reading or delivery. Dates filter any actual load event in UTC. Detail times use your browser time zone.",
				)}
			</MailOrganizationHint>
			<MailOrganizationFields>
				<MailSettingSelect
					label={txt("打开情况", "Open status")}
					value={filters.opened}
					choices={TRACKING_OPENED.map((value) => ({
						value,
						label: openedLabels[value],
					}))}
					onChange={(value) => {
						const opened = TRACKING_OPENED.find((option) => option === value);
						if (opened) change("opened", opened);
					}}
				/>
				<MailSettingSelect
					label={txt("发送结果", "Send outcome")}
					value={filters.outcome}
					choices={TRACKING_OUTCOMES.map((value) => ({
						value,
						label: outcomeLabels[value],
					}))}
					onChange={(value) => {
						const outcome = TRACKING_OUTCOMES.find(
							(option) => option === value,
						);
						if (outcome) change("outcome", outcome);
					}}
				/>
				<Field data-invalid={!filterInput}>
					<FieldLabel htmlFor={`${id}-from`}>
						{txt("打开日期从（UTC）", "Opened from (UTC)")}
					</FieldLabel>
					<Input
						id={`${id}-from`}
						type="date"
						value={filters.from}
						aria-invalid={!filterInput}
						disabled={filters.opened === "UNOPENED"}
						onChange={(event) => change("from", event.target.value)}
					/>
				</Field>
				<Field data-invalid={!filterInput}>
					<FieldLabel htmlFor={`${id}-to`}>
						{txt("打开日期到（UTC，含当天）", "Opened through (UTC)")}
					</FieldLabel>
					<Input
						id={`${id}-to`}
						type="date"
						value={filters.to}
						aria-invalid={!filterInput}
						disabled={filters.opened === "UNOPENED"}
						onChange={(event) => change("to", event.target.value)}
					/>
				</Field>
			</MailOrganizationFields>
			{!filterInput ? (
				<FieldError>
					{txt(
						"请填写有效日期，结束日期不能早于开始日期。",
						"Enter valid dates. The end date cannot precede the start date.",
					)}
				</FieldError>
			) : null}
			<MailOrganizationActions>
				<Button
					variant="outline"
					disabled={list.isFetching}
					onClick={() => page([])}
				>
					{txt("刷新追踪记录", "Refresh tracking records")}
				</Button>
				<Button
					variant="ghost"
					onClick={() => {
						setFilters(defaultTrackingFilters);
						page([]);
					}}
				>
					{txt("清空追踪筛选", "Clear tracking filters")}
				</Button>
			</MailOrganizationActions>
			{list.isError || trackingReadDenied(events.error) ? (
				<Alert variant="destructive">
					<AlertDescription>
						{txt(
							"当前无法读取追踪记录，请刷新后重试。",
							"Current tracking records are unavailable. Refresh to try again.",
						)}
					</AlertDescription>
				</Alert>
			) : !filterInput ? null : !visible ? (
				<p>{txt("加载中…", "Loading…")}</p>
			) : !visible.items.length ? (
				<p>
					{visible.nextCursor
						? txt(
								"本页没有可见追踪记录，可继续下一页。",
								"No visible tracking records on this page. Continue to the next page.",
							)
						: txt("没有符合条件的追踪记录", "No matching tracking records")}
				</p>
			) : (
				visible.items.map((item) => (
					<MailOrganizationRow
						key={item.id}
						actions={
							<Button
								variant="outline"
								size="sm"
								disabled={list.isFetching}
								onClick={() => {
									setSelectedId(item.id);
									setEventCursors([]);
									setEventGeneration((value) => value + 1);
								}}
							>
								{txt("事件明细", "Events")}
							</Button>
						}
					>
						<p>
							{item.subject || txt("无主题", "No subject")}{" "}
							<Badge variant="secondary">{outcomeLabels[item.outcome]}</Badge>
						</p>
						<MailOrganizationHint>
							{txt("发件人", "From")} {item.fromEmail} · {date(item.createdAt)}
						</MailOrganizationHint>
						<MailOrganizationHint>
							{txt("加载次数", "Image loads")} {item.openCount} ·{" "}
							{txt("首次", "First")} {date(item.firstOpenedAt)} ·{" "}
							{txt("最近", "Latest")} {date(item.lastOpenedAt)}
						</MailOrganizationHint>
					</MailOrganizationRow>
				))
			)}
			<MailOrganizationActions>
				<Button
					variant="outline"
					disabled={!visible || list.isFetching || !listCursors.length}
					onClick={() => {
						if (visible && !list.isFetching) page(listCursors.slice(0, -1));
					}}
				>
					{txt("上一页追踪邮件", "Previous tracking messages")}
				</Button>
				<MailOrganizationHint>
					{txt("第", "Page")} {listCursors.length + 1} {txt("页", "")}
				</MailOrganizationHint>
				<Button
					variant="outline"
					disabled={!visible?.nextCursor || list.isFetching}
					onClick={() => {
						if (visible?.nextCursor && !list.isFetching)
							page([...listCursors, visible.nextCursor]);
					}}
				>
					{txt("下一页追踪邮件", "Next tracking messages")}
				</Button>
			</MailOrganizationActions>
			{visibleSelected ? (
				<MailOrganizationStack>
					<MailOrganizationActions>
						<p>
							{txt("追踪事件", "Tracking events")} ·{" "}
							{visibleSelected.subject || txt("无主题", "No subject")}
						</p>
						<Button variant="ghost" onClick={clearDetails}>
							{txt("关闭追踪明细", "Close tracking events")}
						</Button>
					</MailOrganizationActions>
					{events.isError ? (
						<Alert variant="destructive">
							<AlertDescription>
								{txt(
									"当前事件明细不可用，请刷新后重试。",
									"Current tracking events are unavailable. Refresh to try again.",
								)}
							</AlertDescription>
						</Alert>
					) : !details ? (
						<p>{txt("加载中…", "Loading…")}</p>
					) : details.events.items.length ? (
						details.events.items.map((event) => (
							<MailOrganizationHint key={event.id}>
								{date(event.openedAt)}
								{event.country ? ` · ${event.country}` : ""}
							</MailOrganizationHint>
						))
					) : (
						<p>{txt("尚无事件", "No events yet")}</p>
					)}
					<MailOrganizationActions>
						<Button
							variant="outline"
							disabled={!details || !eventCursors.length}
							onClick={() => {
								if (details) {
									setEventCursors((current) => current.slice(0, -1));
									setEventGeneration((value) => value + 1);
								}
							}}
						>
							{txt("上一页追踪事件", "Previous tracking events")}
						</Button>
						<MailOrganizationHint>
							{txt("第", "Page")} {eventCursors.length + 1} {txt("页", "")}
						</MailOrganizationHint>
						<Button
							variant="outline"
							disabled={!details?.events.nextCursor}
							onClick={() => {
								const next = details?.events.nextCursor;
								if (next) {
									setEventCursors((current) => [...current, next]);
									setEventGeneration((value) => value + 1);
								}
							}}
						>
							{txt("下一页追踪事件", "Next tracking events")}
						</Button>
					</MailOrganizationActions>
				</MailOrganizationStack>
			) : null}
		</MailOrganizationStack>
	);
}

"use client";

import SortAscending from "@carbon/icons-react/es/SortAscending";
import SortDescending from "@carbon/icons-react/es/SortDescending";
import { contactDisplayName } from "@crm/db/contact-display-name";
import { Button } from "@crm/ui/components/button";
import {
	CustomerActivityGroup,
	CustomerActivityHeading,
	CustomerActivitySurface,
} from "@crm/ui/components/customer-activity";
import { Icon } from "@crm/ui/components/icon";
import { Input } from "@crm/ui/components/input";
import { Spinner } from "@crm/ui/components/spinner";
import { ToggleGroup, ToggleGroupItem } from "@crm/ui/components/toggle-group";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useQueryState } from "nuqs";
import { type ReactNode, useState } from "react";
import { RecordLink } from "@/components/crm/record-sheet/record-link";
import { customerTimelineGroupLabel } from "@/lib/customer-timeline-group-label";
import { type TranslationKey, useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { useMailTimeZone } from "@/lib/use-mail-date-time";
import { ActivityComposer } from "./activity-composer";
import { CustomerEmailMessage } from "./customer-email-activity";
import { TimelineEntry } from "./timeline-entry";
import {
	TIMELINE_PARAM,
	TIMELINE_TABS,
	type TimelineTab,
	timelineTabParser,
} from "./timeline-search-params";

const labels: Record<TimelineTab, TranslationKey> = {
	all: "timeline.all",
	notes: "timeline.notes",
	email: "timeline.email",
	meetings: "timeline.meetings",
	upcoming: "timeline.upcoming",
	done: "timeline.done",
};

export function CustomerTimeline(props: {
	companyId: string;
	afterComposer?: ReactNode;
}) {
	const access = useAccess();
	const { language } = useLanguage();
	if (access.pending) return <Spinner />;
	if (!access.permission)
		return (
			<div role="alert">
				{localizeUiText(
					language,
					access.reason,
					"Could not read permissions. Please retry.",
				)}
				<Button onClick={() => void access.retry()}>
					{localizeUiText(language, "重试", "Retry")}
				</Button>
			</div>
		);
	return (
		<CustomerTimelineContent
			{...props}
			key={JSON.stringify(access.permission)}
			permissionKey={JSON.stringify(access.permission)}
		/>
	);
}

function CustomerTimelineContent({
	companyId,
	afterComposer,
	permissionKey,
}: {
	companyId: string;
	afterComposer?: ReactNode;
	permissionKey: string;
}) {
	const { language, t } = useLanguage();
	const trpc = useTRPC();
	const timeZone = useMailTimeZone();
	const [tab, setTab] = useQueryState(TIMELINE_PARAM, timelineTabParser);
	const [draft, setDraft] = useState("");
	const [query, setQuery] = useState("");
	const [order, setOrder] = useState<"newest" | "oldest">("newest");
	const options = trpc.activities.customerTimeline.infiniteQueryOptions(
		{ companyId, filter: tab, query, order, timeZone },
		{ getNextPageParam: (page) => page.nextCursor ?? undefined },
	);
	const history = useInfiniteQuery({
		...options,
		queryKey: [
			[...options.queryKey[0], permissionKey],
			options.queryKey[1],
		] as typeof options.queryKey,
		queryFn: (
			context: Parameters<
				Exclude<typeof options.queryFn, symbol | undefined>
			>[0],
		) => {
			if (typeof options.queryFn !== "function")
				throw new Error("Timeline query is unavailable");
			return options.queryFn({ ...context, queryKey: options.queryKey });
		},
		refetchInterval: 15000,
		staleTime: 0,
	});
	const summary = history.data?.pages[0];
	const rows = [
		...new Map(
			(history.data?.pages.flatMap((page) => page.rows) ?? []).map((row) => [
				row.key,
				row,
			]),
		).values(),
	];
	const anchor = { companyId };
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	return (
		<CustomerActivitySurface customer>
			<div
				data-slot="activity-controls"
				className="flex shrink-0 flex-col gap-2 border-b px-5 py-3"
			>
				<ActivityComposer anchor={anchor} />
				{afterComposer}
				<CustomerActivityHeading
					actions={
						<Button
							variant="ghost"
							size="sm"
							disabled={history.isFetching}
							onClick={() => void history.refetch()}
						>
							{text("刷新", "Refresh")}
						</Button>
					}
				>
					{text("历史动态", "History")}
				</CustomerActivityHeading>
				<ToggleGroup
					aria-label="动态分类"
					type="single"
					value={tab}
					onValueChange={(value) => {
						if (value) void setTab(value as TimelineTab);
					}}
					size="sm"
					spacing={0}
				>
					{TIMELINE_TABS.map((option) => (
						<ToggleGroupItem key={option} value={option}>
							{option === "notes"
								? text("跟进记录", "Follow-ups")
								: t(labels[option])}
							{summary && !history.isError ? (
								<span className="tabular-nums">({summary.counts[option]})</span>
							) : null}
						</ToggleGroupItem>
					))}
				</ToggleGroup>
				<form
					data-slot="activity-search"
					className="flex flex-wrap items-center gap-2"
					onSubmit={(event) => {
						event.preventDefault();
						setQuery(draft.trim());
					}}
				>
					<Input
						value={draft}
						maxLength={200}
						onChange={(event) => setDraft(event.target.value)}
						placeholder="搜索动态，按回车确认"
						aria-label={text("搜索全部动态", "Search all activity")}
					/>
					{draft || query ? (
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={() => {
								setDraft("");
								setQuery("");
							}}
						>
							{text("清除", "Clear")}
						</Button>
					) : null}
					<Button
						type="button"
						variant="ghost"
						size="sm"
						aria-label={
							order === "newest"
								? "最新优先，切换为最早优先"
								: "最早优先，切换为最新优先"
						}
						onClick={() => setOrder(order === "newest" ? "oldest" : "newest")}
					>
						<Icon icon={order === "newest" ? SortDescending : SortAscending} />
						{order === "newest" ? "最新优先" : "最早优先"}
					</Button>
				</form>
			</div>
			{history.isError ? (
				<div role="alert">
					{text(
						"动态读取失败或权限已变更，请重试。",
						"Activity could not be read or access changed.",
					)}
					<Button variant="outline" onClick={() => void history.refetch()}>
						{text("重试", "Retry")}
					</Button>
				</div>
			) : history.isPending ? (
				<Spinner />
			) : (
				<div
					data-slot="activity-history"
					className="flex min-h-0 flex-1 flex-col overflow-y-auto px-5 pb-4"
				>
					<p data-slot="activity-search-scope">
						{(() => {
							const total = summary?.total ?? 0;
							const loaded = rows.length;
							if (loaded >= total)
								return localizeUiText(
									language,
									{ parts: ["共 ", " 条"], values: [total] },
									`${total} entries`,
								);
							return localizeUiText(
								language,
								{
									parts: ["已显示 ", " / ", " 条"],
									values: [loaded, total],
								},
								`${loaded} of ${total} entries shown`,
							);
						})()}
					</p>
					{summary?.total === 0 ? (
						<p>
							{text(
								query ? "没有匹配的动态。" : "暂无动态。",
								query ? "No matching activity." : "No activity yet.",
							)}
						</p>
					) : null}
					{summary?.groups.map((group, index) => {
						const entries = rows.filter((row) => row.groupKey === group.key);
						return (
							<CustomerActivityGroup
								key={group.key}
								label={`${customerTimelineGroupLabel(group, language)}(${group.count})`}
								defaultOpen={index === 0}
							>
								{entries.length ? (
									entries.map((row) =>
										row.message ? (
											<CustomerEmailMessage
												key={row.key}
												message={row.message}
												quotedAttachments={row.message.quotedAttachments}
												threadId={row.message.threadId}
												companyId={companyId}
												canDownload={row.canDownload}
											>
												{row.message.thread.activity?.contact ? (
													<RecordLink
														kind="contact"
														id={row.message.thread.activity.contact.id}
													>
														{contactDisplayName(
															row.message.thread.activity.contact,
														)}
													</RecordLink>
												) : null}
											</CustomerEmailMessage>
										) : row.entry ? (
											<TimelineEntry
												key={row.key}
												entry={row.entry}
												anchor={anchor}
											/>
										) : null,
									)
								) : (
									<li>
										{text(
											"尚未加载，请继续加载动态。",
											"Not loaded yet. Load more activity.",
										)}
									</li>
								)}
							</CustomerActivityGroup>
						);
					})}
					{history.hasNextPage ? (
						<Button
							variant="outline"
							size="sm"
							className="mt-4 self-start"
							disabled={history.isFetching}
							onClick={() => void history.fetchNextPage()}
						>
							{history.isFetchingNextPage ? <Spinner /> : null}
							{text("加载更多动态", "Load more activity")}
						</Button>
					) : null}
				</div>
			)}
		</CustomerActivitySurface>
	);
}

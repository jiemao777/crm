"use client";

import { contactDisplayName } from "@crm/db/contact-display-name";
import { Button } from "@crm/ui/components/button";
import { CustomerActivityYear } from "@crm/ui/components/customer-activity";
import { Spinner } from "@crm/ui/components/spinner";
import { useQueries } from "@tanstack/react-query";
import { RecordLink } from "@/components/crm/record-sheet/record-link";
import {
	type ActivityOrder,
	activityMatches,
	activitySearchText,
	orderActivityRows,
	orderActivityYears,
} from "@/lib/activity-search";
import {
	activityYears,
	mergeActivityRows,
} from "@/lib/customer-activity-groups";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { useMailTimeZone } from "@/lib/use-mail-date-time";
import {
	type CustomerActivityMessage,
	CustomerEmailMessage,
} from "./customer-email-activity";
import type { TimelineAnchor } from "./timeline";
import { TimelineEntry, type TimelineEntryData } from "./timeline-entry";

type Row = {
	id: string;
	occurredAt: string | Date;
	createdAt: string | Date;
	calendarEvent: TimelineEntryData["calendarEvent"];
	entry: TimelineEntryData;
	message?: CustomerActivityMessage;
	threadId?: string;
	canDownload?: boolean;
};

export function CustomerActivityFeed({
	entries,
	anchor,
	query = "",
	order = "newest",
}: {
	entries: TimelineEntryData[];
	anchor: TimelineAnchor;
	query?: string;
	order?: ActivityOrder;
}) {
	const access = useAccess();
	const trpc = useTRPC();
	const { language } = useLanguage();
	const timeZone = useMailTimeZone();
	const ids = [
		...new Set(
			entries.flatMap((entry) =>
				entry.emailThread ? [entry.emailThread.id] : [],
			),
		),
	];
	const canRead = !access.pending && access.can("mail", "read");
	const results = useQueries({
		queries: ids.map((threadId) => {
			const options = trpc.google.thread.queryOptions({ threadId });
			return {
				...options,
				queryKey: [
					[...options.queryKey[0], JSON.stringify(access.permission)],
					options.queryKey[1],
				] as typeof options.queryKey,
				queryFn: (
					context: Parameters<
						Exclude<typeof options.queryFn, symbol | undefined>
					>[0],
				) => {
					if (typeof options.queryFn !== "function")
						throw new Error("Mail query is unavailable");
					return options.queryFn({ ...context, queryKey: options.queryKey });
				},
				enabled: canRead,
			};
		}),
	});
	if (access.pending) return <Spinner />;
	const rows: Row[] = [];
	for (const entry of entries) {
		if (!entry.emailThread) {
			rows.push({
				id: `activity:${entry.id}`,
				entry,
				occurredAt: entry.occurredAt ?? entry.createdAt,
				createdAt: entry.createdAt,
				calendarEvent: entry.calendarEvent,
			});
			continue;
		}
		const result = results[ids.indexOf(entry.emailThread.id)];
		if (!canRead || !result?.data || result.isError) continue;
		for (const message of result.data.messages) {
			rows.push({
				id: `mail:${message.id}`,
				entry,
				message,
				threadId: entry.emailThread.id,
				canDownload: result.data.canDownload,
				occurredAt: message.sentAt,
				createdAt: message.sentAt,
				calendarEvent: null,
			});
		}
	}
	const needle = query.trim();
	const matched = needle
		? rows.filter((row) => activityMatches(activitySearchText(row), needle))
		: rows;
	const groups = orderActivityYears(
		activityYears(
			orderActivityRows(mergeActivityRows(matched), order),
			timeZone,
		),
		order,
	);
	return (
		<>
			{!canRead && ids.length ? (
				<p>
					{localizeUiText(
						language,
						"需要邮件读取权限才能查看邮件动态。",
						"Mail read permission is required.",
					)}
				</p>
			) : null}
			{canRead && results.some((result) => result.isPending) ? (
				<div role="status">
					<Spinner />
					{localizeUiText(
						language,
						"正在读取邮件动态…",
						"Loading mail activity…",
					)}
				</div>
			) : null}
			{canRead && results.some((result) => result.isError) ? (
				<div role="alert">
					{localizeUiText(
						language,
						"部分邮件读取失败或权限已变更。",
						"Some mail could not be read or access changed.",
					)}
					<Button
						variant="outline"
						onClick={() => {
							for (const result of results)
								if (result.isError) void result.refetch();
						}}
					>
						{localizeUiText(language, "重试", "Retry")}
					</Button>
				</div>
			) : null}
			{needle ? (
				<p data-slot="activity-search-scope">
					{language === "en"
						? `${matched.length} of ${rows.length} loaded entries match. Loaded results only.`
						: localizeUiText(language, {
								parts: ["已加载 ", " 条，匹配 ", " 条；只搜索已加载内容。"],
								values: [rows.length, matched.length],
							})}
				</p>
			) : null}
			{needle && matched.length === 0 ? (
				<p>
					{localizeUiText(
						language,
						"没有匹配的已加载动态。",
						"No loaded activity matches.",
					)}
				</p>
			) : null}
			{groups.map((group) => (
				<CustomerActivityYear
					key={group.year}
					label={`${group.year} · ${localizeUiText(language, "已加载", "Loaded")} ${group.entries.length}`}
				>
					{group.entries.map((row) =>
						row.message && row.threadId ? (
							<CustomerEmailMessage
								key={row.id}
								message={row.message}
								threadId={row.threadId}
								companyId={"companyId" in anchor ? anchor.companyId : undefined}
								canDownload={row.canDownload === true}
							>
								{row.entry.deal ? (
									<RecordLink kind="deal" id={row.entry.deal.id}>
										{row.entry.deal.name}
									</RecordLink>
								) : null}
								{row.entry.contact ? (
									<RecordLink kind="contact" id={row.entry.contact.id}>
										{contactDisplayName(row.entry.contact)}
									</RecordLink>
								) : null}
							</CustomerEmailMessage>
						) : (
							<TimelineEntry key={row.id} entry={row.entry} anchor={anchor} />
						),
					)}
				</CustomerActivityYear>
			))}
		</>
	);
}

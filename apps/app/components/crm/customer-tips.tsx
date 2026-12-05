"use client";

import { grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { CustomerReminders } from "@crm/ui/components/customer-approved";
import { CustomerTipItem } from "@crm/ui/components/customer-tip-item";
import { useInfiniteQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { ReactNode } from "react";
import { mergeCustomerTips } from "@/lib/customer-tip-feed";
import {
	hiddenPoolContacts,
	hiddenPoolContactsText,
} from "@/lib/customer-tips-errors";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { useMailDateTime } from "@/lib/use-mail-date-time";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

export function CustomerTips({
	companyId,
	publicPool = false,
}: {
	companyId: string;
	publicPool?: boolean;
}) {
	const access = useAccess();
	const { language } = useLanguage();
	const permission = access.permission;
	const readCustomer = publicPool
		? !!permission &&
			(permission.enabled
				? grantScopes(permission.grants, "customer_pool", "read").includes(
						"all",
					)
				: ["owner", "admin"].includes(permission.systemRole))
		: access.can("company", "read");
	if (access.pending)
		return (
			<p role="status">
				{localizeUiText(language, "正在读取权限", "Loading permissions")}
			</p>
		);
	if (!readCustomer)
		return (
			<Alert>
				<AlertDescription>
					{localizeUiText(
						language,
						"需要客户读取权限才能查看 Tips",
						"Customer read permission is required for Tips",
					)}
					<Button variant="outline" onClick={() => void access.retry()}>
						{localizeUiText(language, "重试权限", "Retry permissions")}
					</Button>
				</AlertDescription>
			</Alert>
		);
	return (
		<CustomerTipFeed
			key={JSON.stringify([companyId, publicPool, permission])}
			companyId={companyId}
			publicPool={publicPool}
			permissionKey={JSON.stringify(permission)}
			readMail={access.can("mail", "read")}
			readContacts={access.can("contact", "read")}
		/>
	);
}

function CustomerTipFeed({
	companyId,
	publicPool,
	permissionKey,
	readMail,
	readContacts,
}: {
	companyId: string;
	publicPool: boolean;
	permissionKey: string;
	readMail: boolean;
	readContacts: boolean;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const url = useWorkspaceUrl();
	const date = useMailDateTime();
	const replyOptions = trpc.customerMailTrail.tips.infiniteQueryOptions(
		{ companyId },
		{ getNextPageParam: (page) => page.nextCursor ?? undefined },
	);
	const unopenedOptions =
		trpc.customerMailTrail.unopenedTips.infiniteQueryOptions(
			{ companyId },
			{ getNextPageParam: (page) => page.nextCursor ?? undefined },
		);
	const historyOptions = trpc.companies.operationHistory.infiniteQueryOptions(
		{ companyId, pageSize: 20 },
		{ getNextPageParam: (page) => page.nextCursor ?? undefined },
	);
	const poolOptions = trpc.customerPool.timeline.infiniteQueryOptions(
		{ companyId, pageSize: 20 },
		{ getNextPageParam: (page) => page.nextCursor ?? undefined },
	);
	const replies = useInfiniteQuery({
		...replyOptions,
		queryKey: [
			[...replyOptions.queryKey[0], permissionKey],
			replyOptions.queryKey[1],
		],
		queryFn: (context) => {
			if (typeof replyOptions.queryFn !== "function")
				throw new Error("Tips query is unavailable");
			return replyOptions.queryFn({
				...context,
				queryKey: replyOptions.queryKey,
			});
		},
		enabled: readMail,
		retry: false,
		refetchInterval: 15000,
	});
	const unopened = useInfiniteQuery({
		...unopenedOptions,
		queryKey: [
			[...unopenedOptions.queryKey[0], permissionKey],
			unopenedOptions.queryKey[1],
		],
		queryFn: (context) => {
			if (typeof unopenedOptions.queryFn !== "function")
				throw new Error("Unopened query is unavailable");
			return unopenedOptions.queryFn({
				...context,
				queryKey: unopenedOptions.queryKey,
			});
		},
		enabled: readMail,
		retry: false,
		refetchInterval: 60000,
	});
	const privateHistory = useInfiniteQuery({
		...historyOptions,
		queryKey: [
			[...historyOptions.queryKey[0], permissionKey],
			historyOptions.queryKey[1],
		],
		queryFn: (context) => {
			const page = trpc.companies.operationHistory.queryOptions({
				companyId,
				pageSize: 20,
				cursor: context.pageParam ?? null,
			});
			if (typeof page.queryFn !== "function")
				throw new Error("History query is unavailable");
			return page.queryFn({ ...context, queryKey: page.queryKey });
		},
		enabled: readContacts && !publicPool,
		retry: false,
	});
	const poolHistory = useInfiniteQuery({
		...poolOptions,
		queryKey: [
			[...poolOptions.queryKey[0], permissionKey],
			poolOptions.queryKey[1],
		],
		queryFn: (context) => {
			const page = trpc.customerPool.timeline.queryOptions({
				companyId,
				pageSize: 20,
				cursor: context.pageParam ?? null,
			});
			if (typeof page.queryFn !== "function")
				throw new Error("Pool history query is unavailable");
			return page.queryFn({ ...context, queryKey: page.queryKey });
		},
		enabled: readContacts && publicPool,
		retry: false,
	});
	const history = publicPool ? poolHistory : privateHistory;
	const mailLink = (threadId: string) => (
		<Button variant="link" size="sm" asChild>
			<Link href={url(`/mail?thread=${encodeURIComponent(threadId)}`)}>
				{text("查看邮件", "View mail")}
			</Link>
		</Button>
	);
	type Item = {
		id: string;
		at: string | Date | null;
		label: string;
		title: string;
		detail: ReactNode;
		action?: ReactNode;
	};
	const replyRows: Item[] =
		!readMail || replies.isError
			? []
			: (replies.data?.pages.flatMap((page) => page.rows) ?? []).map((row) => ({
					id: `reply:${row.threadId}`,
					at: row.message?.sentAt ?? null,
					label: [
						row.needsReply ? text("待回复", "Needs reply") : "",
						row.overdue ? text("已逾期", "Overdue") : "",
					]
						.filter(Boolean)
						.join(" · "),
					title: row.message?.subject || text("（无主题）", "(No subject)"),
					detail: (
						<>
							<p>
								{text("发件人", "Sender")}：
								{row.message?.fromName || row.message?.fromEmail || "—"}
							</p>
							<p>
								{text("跟进期限", "Follow-up due")}：
								{row.followUpAt ? date(row.followUpAt) : "—"}
							</p>
						</>
					),
					action: mailLink(row.threadId),
				}));
	const unopenedRows: Item[] =
		!readMail || unopened.isError
			? []
			: (unopened.data?.pages.flatMap((page) => page.rows) ?? []).map(
					(row) => ({
						id: `unopened:${row.trackingId}`,
						at: row.sentAt,
						label: text("邮件未被查看", "Unopened mail"),
						title: row.subject || text("（无主题）", "(No subject)"),
						detail: (
							<p>
								{text("收件人", "Recipients")}：
								{row.recipients.join(language === "en" ? ", " : "、")}
							</p>
						),
						action: row.threadId ? mailLink(row.threadId) : undefined,
					}),
				);
	const contactRows: Item[] =
		!readContacts || history.isError
			? []
			: (
					history.data?.pages.flatMap((page) =>
						page.rows
							.filter((row) => row.kind === "CONTACT_CREATE")
							.map((row) => ({
								id: row.id,
								source: row.source,
								createdAt: row.createdAt,
								actorName: row.actorName,
							})),
					) ?? []
				).map((row) => ({
					id: `contact:${row.source}:${row.id}`,
					at: row.createdAt,
					label: text("联系人动态", "Contact activity"),
					title: text("创建联系人", "Created contact"),
					detail: (
						<p>
							{text("操作人", "Actor")}：{row.actorName || "—"}
						</p>
					),
				}));
	const rows = mergeCustomerTips<Item>([replyRows, unopenedRows, contactRows]);
	const sources = [
		{
			id: "reply",
			label: text("待回复邮件", "Pending replies"),
			enabled: readMail,
			query: replies,
		},
		{
			id: "unopened",
			label: text("邮件未读提醒", "Unopened mail"),
			enabled: readMail,
			query: unopened,
		},
		{
			id: "contacts",
			label: text("联系人历史", "Contact history"),
			enabled: readContacts,
			query: history,
		},
	];
	const active = sources.filter((source) => source.enabled);
	const loading = active.some((source) => source.query.isPending);
	const failed = active.some((source) => source.query.isError);
	return (
		<CustomerReminders title={text("消息动态", "Activity and reminders")}>
			<p data-slot="customer-panel-note">
				{text(
					"仅展示已记录的联系人创建及当前邮件提醒；外部企业推荐未接入。邮件提醒不代表完整邮件历史。",
					"Recorded contact creation and current mail reminders only. External recommendations are not connected. Reminders are not a complete mail history.",
				)}
			</p>
			{!readMail ? (
				<p>
					{text(
						"无邮件读取权限，邮件提醒不可见。",
						"Mail reminders are hidden without mail read permission.",
					)}
				</p>
			) : null}
			{!readContacts ? (
				<p>
					{text(
						"无联系人读取权限，联系人动态不可见。",
						"Contact activity is hidden without contact read permission.",
					)}
				</p>
			) : null}
			{active.map(({ id, label, query }) =>
				query.isError ? (
					<Alert key={id}>
						<AlertDescription>
							{label}：
							{hiddenPoolContacts(query.error)
								? hiddenPoolContactsText(language)
								: text(
										"读取失败或权限已变更",
										"Could not load or access changed",
									)}
							<Button
								variant="outline"
								disabled={query.isFetching}
								onClick={() => void query.refetch()}
							>
								{text("重试", "Retry")}
							</Button>
						</AlertDescription>
					</Alert>
				) : null,
			)}
			{loading ? (
				<p role="status">{text("正在读取消息动态…", "Loading activity…")}</p>
			) : null}
			<ul data-slot="customer-tip-list">
				{rows.map((row) => (
					<CustomerTipItem
						key={row.id}
						label={row.label}
						title={row.title}
						time={row.at ? date(row.at) : "—"}
						action={row.action}
					>
						{row.detail}
					</CustomerTipItem>
				))}
			</ul>
			{active.length > 0 && !loading && !failed && rows.length === 0 ? (
				<p>
					{text(
						"当前已加载记录中暂无消息动态",
						"No activity in the records loaded so far",
					)}
				</p>
			) : null}
			{active.length > 0 ? (
				<div data-slot="record-pagination">
					<span>
						{text("已加载", "Loaded")}: {rows.length}
					</span>
					<Button
						variant="outline"
						disabled={active.some((source) => source.query.isFetching)}
						onClick={() => {
							for (const source of active) void source.query.refetch();
						}}
					>
						{text("刷新", "Refresh")}
					</Button>
					{active.map(({ id, label, query }) =>
						query.hasNextPage && !query.isError ? (
							<Button
								key={id}
								variant="outline"
								disabled={query.isFetching}
								onClick={() => void query.fetchNextPage()}
							>
								{text("加载更多", "Load more")} · {label}
							</Button>
						) : null,
					)}
				</div>
			) : null}
		</CustomerReminders>
	);
}

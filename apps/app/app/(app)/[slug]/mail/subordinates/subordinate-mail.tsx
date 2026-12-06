"use client";

import {
	DEFAULT_MAIL_TIME_ZONE,
	type MailPreferences,
} from "@crm/db/mail-preferences";
import { MAIL_SYSTEM_TAGS } from "@crm/db/mail-system-tags";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@crm/ui/components/empty";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	MailReadOnlyFilters,
	MailReadOnlyRow,
} from "@crm/ui/components/mail-read-only-list";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { ThreadMessage } from "@crm/ui/components/thread-message";
import { mailFileAttachments } from "@crm/ui/lib/email-html";
import {
	type UseQueryOptions,
	useInfiniteQuery,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import {
	ArrowLeft,
	ChevronLeft,
	ChevronRight,
	Filter,
	LockKeyhole,
	Maximize2,
	Minimize2,
	RefreshCw,
} from "lucide-react";
import {
	parseAsBoolean,
	parseAsString,
	parseAsStringLiteral,
	useQueryState,
	useQueryStates,
} from "nuqs";
import { Fragment, useCallback, useId, useState } from "react";
import { localeFor } from "@/lib/i18n-core";
import { TranslatedThreadMessage } from "../translated-thread-message";
import "./subordinate-mail.css";
import "@crm/ui/mail-reading.css";
import { useLanguage } from "@/lib/i18n";
import {
	effectiveMailAttachmentFilter,
	mailSearchDestination,
	mailSearchFilterInput,
	mailSearchFilterUpdates,
	mailSearchParsers,
} from "@/lib/mail-search";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { MailSearchDialog } from "../mail-search-dialog";
import {
	type RecentNavigationRow,
	SubordinateRecentGroups,
} from "./subordinate-recent-groups";

function attachmentUrl(subordinateId: string, id: string, preview: boolean) {
	return `/api/mail/attachments/subordinate/${encodeURIComponent(subordinateId)}/${encodeURIComponent(id)}${preview ? "?preview=1" : ""}`;
}

export function SubordinateMail({
	onNavigate,
}: {
	onNavigate?: (path: string) => void;
} = {}) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const [recentNavigation, setRecentNavigation] = useState<{
		key: string;
		rows: RecentNavigationRow[];
	}>({ key: "", rows: [] });
	const preferences = useQuery(
		trpc.mailSettings.preferences.queryOptions({}) as UseQueryOptions<{
			effective: MailPreferences;
		}>,
	);
	const timeZone =
		preferences.data?.effective.timeZone ?? DEFAULT_MAIL_TIME_ZONE;
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [subordinateId, setSubordinateId] = useQueryState(
		"subordinate",
		parseAsString,
	);
	const [folder, setFolder] = useQueryState(
		"folder",
		parseAsString.withDefault("all"),
	);
	const [recent, setRecent] = useQueryState(
		"recent",
		parseAsStringLiteral(["all", "7", "30", "90"]).withDefault("all"),
	);
	const [departmentId, setDepartmentId] = useQueryState(
		"department",
		parseAsString,
	);
	const [detailOwnerId, setDetailOwnerId] = useQueryState(
		"detailOwner",
		parseAsString,
	);
	const [advanced, setAdvanced] = useQueryStates(mailSearchParsers);
	const [threadId, setThreadId] = useQueryState("thread", parseAsString);
	const [failureId, setFailureId] = useQueryState("failure", parseAsString);
	const [search, setSearch] = useQueryState("q", parseAsString.withDefault(""));
	const [globalSearchOpen, setGlobalSearchOpen] = useQueryState(
		"mailSearch",
		parseAsBoolean.withDefault(false),
	);
	const [draft, setDraft] = useState(search);
	const [expanded, setExpanded] = useState(false);
	const [contextOpen, setContextOpen] = useState(true);
	const focusDetail = useCallback((node: HTMLDivElement | null) => {
		node?.focus({ preventScroll: true });
	}, []);
	const [filtersOpen, setFiltersOpen] = useState(false);
	const [pagination, setPagination] = useState({ key: "", page: 1 });
	const pageKey = JSON.stringify({
		subordinateId,
		departmentId,
		folder,
		recent,
		advanced,
		search,
	});
	const page = pagination.key === pageKey ? pagination.page : 1;
	const closeDetail = () => {
		void setThreadId(null);
		void setFailureId(null);
		void setDetailOwnerId(null);
		setExpanded(false);
	};
	const members = useQuery({
		...trpc.mailSubordinates.members.queryOptions(),
		staleTime: 0,
		retry: false,
	});
	const recentInput = {
		...mailSearchFilterInput(
			{
				...advanced,
				attachmentFilter: effectiveMailAttachmentFilter(
					advanced.attachmentFilter,
					advanced.hasAttachment,
				),
			},
			timeZone,
		),
		subordinateId: subordinateId || undefined,
		departmentId: departmentId || undefined,
		recentDays: recent === "all" ? 7 : Number(recent),
		recentTimeZone: timeZone,
		folder,
		q: search || undefined,
	};
	const recentCounts = useQuery({
		...trpc.mailSubordinates.groups.queryOptions(recentInput),
		enabled:
			!!members.data?.members.length &&
			recent !== "all" &&
			advanced.sendState !== "failed",
		retry: false,
	});
	const accounts = useQuery({
		...trpc.mailSubordinates.accounts.queryOptions({
			subordinateId: subordinateId || undefined,
			departmentId: departmentId || undefined,
		}),
		enabled: !!members.data?.members.length,
	});
	const folderOptions = useQuery({
		...trpc.mailSubordinates.folders.queryOptions({
			subordinateId: subordinateId || undefined,
			departmentId: departmentId || undefined,
			mailboxAccountIds: advanced.mailboxAccountIds,
		}),
		enabled: !!members.data?.members.length,
	});
	const member = members.data?.members.find((row) => row.id === subordinateId);
	const detailMember = members.data?.members.find(
		(row) => row.id === (detailOwnerId || subordinateId),
	);
	const list = useInfiniteQuery(
		trpc.mailSubordinates.threads.infiniteQueryOptions(
			{
				...mailSearchFilterInput(
					{
						...advanced,
						attachmentFilter: effectiveMailAttachmentFilter(
							advanced.attachmentFilter,
							advanced.hasAttachment,
						),
					},
					timeZone,
				),
				subordinateId: subordinateId || undefined,
				departmentId: departmentId || undefined,
				recentDays: recent === "all" ? undefined : Number(recent),
				recentTimeZone: recent === "all" ? undefined : timeZone,
				folder,
				q: search || undefined,
				limit: 50,
				page,
			},
			{
				enabled:
					!!members.data?.members.length &&
					advanced.sendState !== "failed" &&
					recent === "all",
				getNextPageParam: (last) => last.nextCursor ?? undefined,
			},
		),
	);
	const failures = useInfiniteQuery(
		trpc.mailSubordinates.failures.infiniteQueryOptions(
			{
				...mailSearchFilterInput(
					{
						...advanced,
						attachmentFilter: effectiveMailAttachmentFilter(
							advanced.attachmentFilter,
							advanced.hasAttachment,
						),
					},
					timeZone,
				),
				subordinateId: subordinateId || undefined,
				departmentId: departmentId || undefined,
				recentDays: recent === "all" ? undefined : Number(recent),
				recentTimeZone: recent === "all" ? undefined : timeZone,
				folder,
				q: search || undefined,
				limit: 50,
			},
			{
				enabled:
					!!members.data?.members.length && advanced.sendState === "failed",
				getNextPageParam: (last) => last.nextCursor ?? undefined,
			},
		),
	);
	const failure = useQuery({
		...trpc.mailSubordinates.failure.queryOptions({
			subordinateId: detailMember?.id ?? "",
			attemptId: failureId ?? "",
		}),
		enabled: !!detailMember && !!failureId && advanced.sendState === "failed",
	});
	const failureDetail = !failure.isError ? failure.data : undefined;
	const thread = useQuery({
		...trpc.mailSubordinates.thread.queryOptions({
			subordinateId: detailMember?.id ?? "",
			threadId: threadId ?? "",
		}),
		enabled: !!detailMember && !!threadId,
	});
	const time = new Intl.DateTimeFormat(localeFor(language), {
		dateStyle: "medium",
		timeStyle: "short",
		timeZone,
	});
	const advancedSearchControl = (
		<MailSearchDialog
			key={
				globalSearchOpen
					? `global-${search}-${subordinateId}-${departmentId}`
					: "local"
			}
			keyword={search}
			subordinate
			subordinateId={subordinateId ?? undefined}
			departmentId={departmentId ?? undefined}
			open={globalSearchOpen || undefined}
			onOpenChange={(next) => void setGlobalSearchOpen(next)}
			value={{
				...advanced,
				attachmentFilter: effectiveMailAttachmentFilter(
					advanced.attachmentFilter,
					advanced.hasAttachment,
				),
			}}
			onApply={(value, nextFolder, keyword, target) => {
				if (target?.scope === "mail") {
					void (async () => {
						await setGlobalSearchOpen(false);
						onNavigate?.(
							mailSearchDestination(
								value,
								nextFolder ?? "all",
								keyword ?? "",
								target,
							),
						);
					})();
					return;
				}
				void setSearch(keyword ?? search);
				setDraft(keyword ?? search);
				void setSubordinateId(target?.subordinateId ?? null);
				void setDepartmentId(target?.departmentId ?? null);
				void setRecent("all");
				void setFolder(nextFolder ?? "all");
				void setAdvanced(
					mailSearchFilterUpdates({ ...value, readState: "all" }),
				);
				void setThreadId(null);
				void setFailureId(null);
				void setDetailOwnerId(null);
			}}
		/>
	);
	if (members.isPending)
		return (
			<p>
				{zh
					? localizeUiText(language, "正在读取下属列表…")
					: "Loading team members…"}
			</p>
		);
	if (members.isError)
		return (
			<Alert variant="destructive">
				<AlertDescription>{members.error.message}</AlertDescription>
				{advancedSearchControl}
				<Button variant="outline" onClick={() => void members.refetch()}>
					{zh ? localizeUiText(language, "重试") : "Retry"}
				</Button>
			</Alert>
		);
	if (!members.data.members.length)
		return (
			<Empty>
				<EmptyHeader>
					<EmptyTitle>
						{zh
							? localizeUiText(language, "没有可查看的下属邮件")
							: "No team mail"}
					</EmptyTitle>
					<EmptyDescription>
						{zh
							? localizeUiText(
									language,
									"需要角色为“邮件-查看”选择“主管部门及下级部门”，并在部门设置中被设为主管。",
								)
							: "Your role needs mail read with the managed department scope, and you must manage a department."}
					</EmptyDescription>
				</EmptyHeader>
				{advancedSearchControl}
			</Empty>
		);
	const threads =
		advanced.sendState === "failed"
			? []
			: (list.data?.pages.flatMap((page) => page.threads) ?? []);
	const failedItems = failures.data?.pages.flatMap((page) => page.items) ?? [];

	const dateLabel = (value: string | Date) =>
		new Intl.DateTimeFormat(localeFor(language), {
			dateStyle: "medium",
			timeZone,
		}).format(new Date(value));
	const dateCounts = new Map<string, number>();
	for (const row of threads) {
		const label = dateLabel(row.lastMessageAt);
		dateCounts.set(label, (dateCounts.get(label) ?? 0) + 1);
	}
	const navigationRows =
		recent !== "all"
			? recentNavigation.key === pageKey
				? recentNavigation.rows
				: []
			: threads;
	const selectedIndex = navigationRows.findIndex(
		(row) => row.id === threadId && row.subordinateId === detailMember?.id,
	);
	const navigateDetail = (offset: number) => {
		const row = navigationRows[selectedIndex + offset];
		if (row) {
			void setDetailOwnerId(row.subordinateId);
			void setThreadId(row.id);
			void setFailureId(null);
		}
	};
	const detailToolbar = (
		<div className="subordinate-detail-toolbar">
			<Button
				variant="ghost"
				size="icon"
				aria-label={zh ? "关闭邮件详情" : "Close message"}
				onClick={closeDetail}
			>
				<ArrowLeft size={18} />
			</Button>
			<span className="subordinate-readonly">
				<LockKeyhole size={13} />
				{zh ? "只读" : "Read only"}
			</span>
			<span className="subordinate-detail-count">
				{recent !== "all"
					? recentCounts.isSuccess
						? `${zh ? "共 " : "Total "}${recentCounts.data.groups.reduce((sum, group) => sum + group.messageCount, 0)}${zh ? " 封" : " messages"}`
						: "—"
					: selectedIndex >= 0
						? `${selectedIndex + 1} / ${navigationRows.length}`
						: ""}
			</span>
			<Button
				variant="ghost"
				size="icon"
				aria-label={zh ? "上一封" : "Previous message"}
				disabled={selectedIndex <= 0}
				onClick={() => navigateDetail(-1)}
			>
				<ChevronLeft size={18} />
			</Button>
			<Button
				variant="ghost"
				size="icon"
				aria-label={zh ? "下一封" : "Next message"}
				disabled={
					selectedIndex < 0 || selectedIndex >= navigationRows.length - 1
				}
				onClick={() => navigateDetail(1)}
			>
				<ChevronRight size={18} />
			</Button>
			<Button
				variant="ghost"
				size="icon"
				aria-label={
					expanded
						? zh
							? "恢复分栏"
							: "Restore split view"
						: zh
							? "展开邮件详情"
							: "Expand message"
				}
				onClick={() => setExpanded(!expanded)}
			>
				{expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
			</Button>
		</div>
	);
	return (
		<section
			aria-label={zh ? "下属邮件" : "Team mail"}
			className="subordinate-workspace mail-workspace"
			data-detail={!!detailMember && !!(threadId || failureId)}
			data-expanded={expanded}
			data-context={
				contextOpen && !!threadId && !thread.isError && !!thread.data?.company
			}
			data-filters-open={filtersOpen}
			onKeyDown={(event) => {
				if (event.key === "Escape" && !globalSearchOpen) {
					event.stopPropagation();
					closeDetail();
				}
			}}
		>
			<aside
				className="subordinate-directory"
				aria-label={zh ? "下属邮件目录" : "Team mail folders"}
			>
				<nav className="subordinate-tabs">
					<Button variant="ghost" onClick={() => onNavigate?.("/mail")}>
						{zh ? "邮件" : "Mail"}
					</Button>
					<strong>{zh ? "下属" : "Team"}</strong>
				</nav>
				<Field>
					<FieldLabel htmlFor={`${id}-member`}>
						{zh ? localizeUiText(language, "下属") : "Member"}
					</FieldLabel>
					<Select
						value={
							departmentId
								? `department:${departmentId}`
								: subordinateId || "all"
						}
						onValueChange={(value) => {
							void setSubordinateId(
								value === "all" || value.startsWith("department:")
									? null
									: value,
							);
							void setDepartmentId(
								value.startsWith("department:") ? value.slice(11) : null,
							);
							void setDetailOwnerId(null);
							void setAdvanced({ mailboxAccountIds: null, labelIds: null });
							void setFolder("all");
							void setThreadId(null);
							void setFailureId(null);
						}}
					>
						<SelectTrigger id={`${id}-member`}>
							<SelectValue
								placeholder={
									zh ? localizeUiText(language, "选择下属") : "Choose a member"
								}
							/>
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="all">
								{zh ? localizeUiText(language, "全部下属") : "All members"}
							</SelectItem>
							{members.data.departments.map((department) => (
								<SelectItem
									key={department.id}
									value={`department:${department.id}`}
								>
									{department.name}
								</SelectItem>
							))}
							{members.data.members.map((row) => (
								<SelectItem key={row.id} value={row.id}>
									{row.name || row.email}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</Field>
				<Button
					className="subordinate-all"
					variant={recent === "all" ? "secondary" : "ghost"}
					onClick={() => {
						void setRecent("all");
						void setFolder("all");
						closeDetail();
					}}
				>
					{zh ? "全部邮件" : "All mail"}
				</Button>
				<Button
					variant={recent === "7" ? "secondary" : "ghost"}
					className="subordinate-all"
					onClick={() => {
						void setRecent("7");
						closeDetail();
					}}
				>
					{zh ? localizeUiText(language, "最近 7 天往来") : "Last 7 days"}
				</Button>
				<Field>
					<FieldLabel htmlFor={`${id}-recent`}>
						{zh
							? localizeUiText(language, "最近往来")
							: "Recent correspondence"}
					</FieldLabel>
					<Select
						value={recent}
						onValueChange={(value) => {
							if (
								value === "all" ||
								value === "7" ||
								value === "30" ||
								value === "90"
							) {
								void setRecent(value);
								void setThreadId(null);
							}
						}}
					>
						<SelectTrigger id={`${id}-recent`}>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="all">
								{zh ? localizeUiText(language, "不限") : "Any"}
							</SelectItem>
							{["7", "30", "90"].map((days) => (
								<SelectItem key={days} value={days}>
									{zh
										? localizeUiText(language, {
												parts: ["最近 ", " 天"],
												values: [days],
											})
										: `Last ${days} days`}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</Field>
				<p className="subordinate-permission-note">
					<LockKeyhole size={14} />
					{zh ? "下属邮件仅供查看" : "Team mail is read only"}
				</p>
			</aside>
			<section className="subordinate-content" data-recent={recent !== "all"}>
				<div className="subordinate-filter-panel">
					<div className="subordinate-list-toolbar">
						<Button
							variant="ghost"
							size="icon"
							aria-label={zh ? "刷新邮件" : "Refresh mail"}
							onClick={() => {
								void queryClient.invalidateQueries({
									queryKey: trpc.mailSubordinates.pathKey(),
								});
							}}
						>
							<RefreshCw size={17} />
						</Button>
						<span>{zh ? "下属邮件" : "Team mail"}</span>
						<span className="subordinate-toolbar-count">
							{zh ? "共 " : "Total "}
							{recent !== "all" && advanced.sendState !== "failed"
								? recentCounts.isSuccess
									? recentCounts.data.groups.reduce(
											(sum, group) => sum + group.messageCount,
											0,
										)
									: "—"
								: (list.data?.pages[0]?.total ?? threads.length)}
							{zh ? " 封" : " messages"}
						</span>
						<Button
							variant="ghost"
							size="icon"
							aria-label={zh ? "展开筛选" : "Toggle filters"}
							aria-expanded={filtersOpen}
							onClick={() => setFiltersOpen(!filtersOpen)}
						>
							<Filter size={17} />
						</Button>
					</div>
					<MailReadOnlyFilters>
						<Field>
							<FieldLabel htmlFor={`${id}-folder`}>
								{zh ? localizeUiText(language, "邮件类型") : "Folder"}
							</FieldLabel>
							<Select
								value={folder}
								onValueChange={(value) => {
									void setFolder(value);
									void setThreadId(null);
								}}
							>
								<SelectTrigger id={`${id}-folder`}>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">
										{zh ? localizeUiText(language, "全部邮件") : "All mail"}
									</SelectItem>
									<SelectItem value="inbox">
										{zh ? localizeUiText(language, "收件箱") : "Inbox"}
									</SelectItem>
									<SelectItem value="sent">
										{zh ? localizeUiText(language, "已发送") : "Sent"}
									</SelectItem>
									{folderOptions.data?.map((option) => (
										<SelectItem key={option.value} value={option.value}>
											{option.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
						<Field>
							<FieldLabel>{zh ? "系统标签" : "System tag"}</FieldLabel>
							<Select
								value={
									advanced.systemTagIds.length === 1
										? advanced.systemTagIds[0]
										: "all"
								}
								onValueChange={(value) => {
									void setAdvanced({
										systemTagIds: value === "all" ? null : [value],
									});
									closeDetail();
								}}
							>
								<SelectTrigger aria-label={zh ? "系统标签" : "System tag"}>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">
										{zh ? "系统标签不限" : "Any system tag"}
									</SelectItem>
									{MAIL_SYSTEM_TAGS.map((tag) => (
										<SelectItem key={tag.id} value={tag.id}>
											{tag.name}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
						<Field>
							<FieldLabel>{zh ? "发送状态" : "Delivery status"}</FieldLabel>
							<Select
								value={advanced.sendState}
								onValueChange={(value) => {
									if (
										value === "all" ||
										value === "failed" ||
										value === "succeeded"
									) {
										void setAdvanced({ sendState: value });
										closeDetail();
									}
								}}
							>
								<SelectTrigger aria-label={zh ? "发送状态" : "Delivery status"}>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">
										{zh ? "发送失败不限" : "Any delivery status"}
									</SelectItem>
									<SelectItem value="failed">
										{zh ? "发送失败" : "Failed"}
									</SelectItem>
									<SelectItem value="succeeded">
										{zh ? "发送成功" : "Succeeded"}
									</SelectItem>
								</SelectContent>
							</Select>
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-search`}>
								{zh ? localizeUiText(language, "搜索") : "Search"}
							</FieldLabel>
							<Input
								id={`${id}-search`}
								value={draft}
								placeholder={
									zh
										? localizeUiText(language, "邮件标题/正文/附件名")
										: "Subject, sender or body"
								}
								onChange={(event) => setDraft(event.target.value)}
								onKeyDown={(event) => {
									if (event.key === "Enter" && !event.nativeEvent.isComposing) {
										void setSearch(draft.trim());
										void setThreadId(null);
									}
								}}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-customer-search`}>
								{zh ? localizeUiText(language, "客户搜索") : "Customer search"}
							</FieldLabel>
							<Input
								id={`${id}-customer-search`}
								maxLength={200}
								value={advanced.companySearch}
								placeholder={
									zh
										? localizeUiText(
												language,
												"客户名称、简称、编号、邮箱、主页或联系人",
											)
										: "Customer name, number, email, website or contact"
								}
								onChange={(event) => {
									void setAdvanced({
										companySearch: event.target.value || null,
									});
									void setThreadId(null);
									void setFailureId(null);
								}}
							/>
						</Field>

						{folderOptions.isError ? (
							<Alert variant="destructive">
								<AlertDescription>
									{folderOptions.error.message}
								</AlertDescription>
							</Alert>
						) : null}
						{accounts.isError ? (
							<Alert variant="destructive">
								<AlertDescription>{accounts.error.message}</AlertDescription>
							</Alert>
						) : null}
						{advancedSearchControl}
					</MailReadOnlyFilters>
				</div>

				{advanced.sendState === "failed" && (
					<Card className="subordinate-list-card">
						<CardHeader>
							<CardTitle>
								{zh
									? localizeUiText(language, "发送失败（只读）")
									: "Failed submissions (read only)"}
							</CardTitle>
						</CardHeader>
						<CardContent>
							{failures.isError && (
								<Alert variant="destructive">
									<AlertDescription>{failures.error.message}</AlertDescription>
								</Alert>
							)}
							{failures.isPending && (
								<p>
									{zh
										? localizeUiText(language, "正在读取失败记录…")
										: "Loading failures…"}
								</p>
							)}
							{!failures.isPending && !failedItems.length && (
								<p>
									{zh
										? localizeUiText(language, "没有发送失败记录")
										: "No failed submissions"}
								</p>
							)}
							{!failures.isError &&
								failedItems.map((row) => (
									<MailReadOnlyRow
										key={`${row.subordinateId}-${row.id}`}
										selected={
											row.id === failureId &&
											row.subordinateId === detailMember?.id
										}
										owner={
											members.data.members.find(
												(owner) => owner.id === row.subordinateId,
											)?.name || row.subordinateId
										}
										correspondent={row.to
											.map((recipient) => recipient.name || recipient.email)
											.join(zh ? "、" : ", ")}
										subject={
											row.subject ||
											(zh ? localizeUiText(language, "无主题") : "No subject")
										}
										date={time.format(new Date(row.startedAt))}
										onClick={() => {
											void setDetailOwnerId(row.subordinateId);
											void setFailureId(row.id);
											void setThreadId(null);
										}}
									/>
								))}
							{failures.hasNextPage && (
								<Button
									variant="outline"
									disabled={failures.isFetchingNextPage}
									onClick={() => void failures.fetchNextPage()}
								>
									{zh ? localizeUiText(language, "加载更多") : "Load more"}
								</Button>
							)}
						</CardContent>
					</Card>
				)}
				{detailMember && failureId && advanced.sendState === "failed" && (
					<Card
						className="subordinate-detail"
						role="region"
						aria-label={zh ? "邮件详情" : "Message detail"}
						tabIndex={-1}
						ref={focusDetail}
					>
						{detailToolbar}
						<CardHeader>
							<CardTitle>
								{(!failure.isError && failure.data?.subject) ||
									(zh
										? localizeUiText(language, "发送失败详情")
										: "Failed submission")}
							</CardTitle>
						</CardHeader>
						<CardContent>
							{failure.isPending && (
								<p>{zh ? localizeUiText(language, "正在读取…") : "Loading…"}</p>
							)}
							{failure.isError && (
								<Alert variant="destructive">
									<AlertDescription>{failure.error.message}</AlertDescription>
								</Alert>
							)}
							{failureDetail && (
								<>
									<p>
										{zh
											? localizeUiText(language, "发送被拒绝，尚未成功投递。")
											: "The submission was rejected and was not delivered."}
									</p>
									<ThreadMessage
										readingHeader
										detailsLabel={zh ? "详细信息" : "Details"}
										from={failureDetail.fromName ?? failureDetail.fromEmail}
										fromEmail={failureDetail.fromEmail}
										sentAt={time.format(new Date(failureDetail.startedAt))}
										direction="OUTBOUND"
										body={failureDetail.body}
										recipientLabel={
											zh ? localizeUiText(language, "收件人") : "To"
										}
										recipientSummary={failureDetail.to
											.map((recipient) =>
												recipient.name
													? `${recipient.name} <${recipient.email}>`
													: recipient.email,
											)
											.join(", ")}
									/>
									{failureDetail.attachments.map((attachment) =>
										detailMember.canDownload ? (
											<Button key={attachment.id} variant="link" asChild>
												<a
													href={`/api/mail/attachments/subordinate-attempt/${encodeURIComponent(detailMember.id)}/${encodeURIComponent(failureDetail.id)}/${encodeURIComponent(attachment.id)}`}
												>
													{attachment.filename}
												</a>
											</Button>
										) : (
											<p key={attachment.id}>
												{attachment.filename}
												{zh
													? localizeUiText(language, "（未授权下载）")
													: " (download not permitted)"}
											</p>
										),
									)}
								</>
							)}
						</CardContent>
					</Card>
				)}
				{recent !== "all" && advanced.sendState !== "failed" && (
					<div className="subordinate-list-card">
						<SubordinateRecentGroups
							input={recentInput}
							members={members.data.members}
							zh={zh}
							threadId={threadId}
							detailOwnerId={detailOwnerId || subordinateId}
							onOpen={(ownerId, selectedThreadId, rows) => {
								setRecentNavigation({ key: pageKey, rows: rows ?? [] });
								void setDetailOwnerId(ownerId);
								void setThreadId(selectedThreadId);
								void setFailureId(null);
							}}
						/>
					</div>
				)}
				{members.data.members.length > 0 &&
					advanced.sendState !== "failed" &&
					recent === "all" && (
						<Card className="subordinate-list-card">
							<CardHeader>
								<CardTitle>
									{zh
										? localizeUiText(language, {
												parts: ["", " 的邮件"],
												values: [
													member?.name ||
														member?.email ||
														members.data.departments.find(
															(department) => department.id === departmentId,
														)?.name ||
														"全部下属",
												],
											})
										: `${member?.name || member?.email || "All members"}'s mail`}
								</CardTitle>
							</CardHeader>
							<CardContent>
								{list.isError && (
									<Alert variant="destructive">
										<AlertDescription>{list.error.message}</AlertDescription>
									</Alert>
								)}
								{list.isPending && (
									<p>
										{zh
											? localizeUiText(language, "正在读取邮件…")
											: "Loading mail…"}
									</p>
								)}
								{!list.isPending && !threads.length && (
									<p>{zh ? localizeUiText(language, "没有邮件") : "No mail"}</p>
								)}
								{!list.isError &&
									threads.map((row, index) => (
										<Fragment key={`${row.subordinateId}-${row.id}`}>
											<span
												className="subordinate-date-heading"
												hidden={
													index > 0 &&
													dateLabel(
														threads[index - 1]?.lastMessageAt ??
															row.lastMessageAt,
													) === dateLabel(row.lastMessageAt)
												}
											>
												{dateLabel(row.lastMessageAt)} (
												{dateCounts.get(dateLabel(row.lastMessageAt))}
												{zh ? " 封" : " messages"})
											</span>
											<MailReadOnlyRow
												key={`${row.subordinateId}-${row.id}`}
												selected={
													row.id === threadId &&
													row.subordinateId === detailMember?.id
												}
												owner={
													members.data.members.find(
														(owner) => owner.id === row.subordinateId,
													)?.name ||
													members.data.members.find(
														(owner) => owner.id === row.subordinateId,
													)?.email ||
													""
												}
												correspondent={
													row.latest.direction === "OUTBOUND" &&
													row.latest.recipients.length
														? row.latest.recipients
																.map(
																	(recipient) =>
																		recipient.name || recipient.email,
																)
																.join(zh ? "、" : ", ")
														: row.latest.fromName || row.latest.fromEmail
												}
												subject={
													row.subject ||
													(zh
														? localizeUiText(language, "无主题")
														: "No subject")
												}
												date={new Intl.DateTimeFormat(localeFor(language), {
													hour: "2-digit",
													minute: "2-digit",
													timeZone,
												}).format(new Date(row.lastMessageAt))}
												snippet={row.latest.snippet ?? ""}
												onClick={() => {
													void setDetailOwnerId(row.subordinateId);
													void setThreadId(row.id);
													void setFailureId(null);
												}}
											/>
										</Fragment>
									))}
								<div className="subordinate-pagination">
									<span>
										{zh ? "共 " : "Total "}
										{list.data?.pages[0]?.total ?? threads.length}
										{zh ? " 封" : " messages"}
									</span>
									<Button
										variant="ghost"
										size="icon"
										aria-label={zh ? "上一页" : "Previous page"}
										disabled={page <= 1 || list.isFetching}
										onClick={() => {
											closeDetail();
											setPagination({ key: pageKey, page: page - 1 });
										}}
									>
										<ChevronLeft size={16} />
									</Button>
									<span>
										{page} / {list.data?.pages[0]?.pages ?? "—"}
									</span>
									<Button
										variant="ghost"
										size="icon"
										aria-label={zh ? "下一页" : "Next page"}
										disabled={
											page >= (list.data?.pages[0]?.pages ?? 1) ||
											list.isFetching
										}
										onClick={() => {
											closeDetail();
											setPagination({ key: pageKey, page: page + 1 });
										}}
									>
										<ChevronRight size={16} />
									</Button>
								</div>
							</CardContent>
						</Card>
					)}
				{detailMember && threadId && (
					<Card
						className="subordinate-detail"
						role="region"
						aria-label={zh ? "邮件详情" : "Message detail"}
						tabIndex={-1}
						ref={focusDetail}
					>
						{detailToolbar}
						<CardHeader>
							{!thread.isError && thread.data?.company ? (
								<Button
									variant="ghost"
									className="subordinate-context-toggle"
									aria-expanded={contextOpen}
									onClick={() => setContextOpen(!contextOpen)}
								>
									{zh ? "客户资料" : "Customer details"}
								</Button>
							) : null}
							<CardTitle>
								{(!thread.isError && thread.data?.subject) ||
									(zh ? localizeUiText(language, "邮件详情") : "Message")}
							</CardTitle>
						</CardHeader>
						<CardContent>
							{thread.isError && (
								<Alert variant="destructive">
									<AlertDescription>{thread.error.message}</AlertDescription>
								</Alert>
							)}
							{thread.isPending && (
								<p>{zh ? localizeUiText(language, "正在读取…") : "Loading…"}</p>
							)}
							{!thread.isError &&
								thread.data?.messages.map((message) => (
									<div key={message.id}>
										<TranslatedThreadMessage
											messageId={message.id}
											subordinateId={detailMember.id}
											readingHeader
											detailsLabel={zh ? "详细信息" : "Details"}
											from={message.fromName ?? message.fromEmail}
											fromEmail={message.fromEmail}
											fromImageUrl={message.fromImageUrl}
											sentAt={time.format(new Date(message.sentAt))}
											direction={message.direction}
											body={message.body}
											html={message.bodyHtml}
											attachments={
												detailMember.canDownload && thread.data?.canDownload
													? message.attachments
													: []
											}
											inlineAttachmentUrl={
												detailMember.canDownload && thread.data?.canDownload
													? (attachment) =>
															attachmentUrl(detailMember.id, attachment, true)
													: undefined
											}
											recipientLabel={
												zh ? localizeUiText(language, "收件人") : "To"
											}
											recipientSummary={message.recipients
												.map((recipient) =>
													recipient.name
														? `${recipient.name} <${recipient.email}>`
														: recipient.email,
												)
												.join(", ")}
										/>
										{mailFileAttachments(
											message.bodyHtml,
											message.attachments,
										).map((attachment) =>
											detailMember.canDownload && thread.data?.canDownload ? (
												<Button key={attachment.id} variant="link" asChild>
													<a
														href={attachmentUrl(
															detailMember.id,
															attachment.id,
															false,
														)}
													>
														{attachment.filename}
													</a>
												</Button>
											) : (
												<p key={attachment.id}>
													{zh
														? localizeUiText(language, {
																parts: ["", "（未授权下载）"],
																values: [attachment.filename],
															})
														: `${attachment.filename} (download not permitted)`}
												</p>
											),
										)}
									</div>
								))}
						</CardContent>
					</Card>
				)}
				{contextOpen && threadId && !thread.isError && thread.data?.company ? (
					<aside
						className="subordinate-customer"
						aria-label={zh ? "关联客户资料" : "Linked customer"}
					>
						<header>
							<strong>{zh ? "客户资料" : "Customer details"}</strong>
							<Button
								variant="ghost"
								size="icon"
								aria-label={zh ? "收起客户资料" : "Close customer details"}
								onClick={() => setContextOpen(false)}
							>
								<ChevronRight size={16} />
							</Button>
						</header>
						<h2>{thread.data.company.name}</h2>
						<dl>
							<dt>{zh ? "邮件所属下属" : "Mail owner"}</dt>
							<dd>{detailMember?.name || detailMember?.email}</dd>
							<dt>{zh ? "联系人" : "Contact"}</dt>
							<dd>
								{[thread.data.contact?.firstName, thread.data.contact?.lastName]
									.filter(Boolean)
									.join(" ") || "—"}
							</dd>
						</dl>
						<p>{zh ? "只读资料" : "Read only details"}</p>
					</aside>
				) : null}
			</section>
		</section>
	);
}

"use client";

import { mailWallTime } from "@crm/db/mail-pending";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Input } from "@crm/ui/components/input";
import { MailDateDivider } from "@crm/ui/components/mail-date-divider";
import { MailListAttachments } from "@crm/ui/components/mail-list-attachments";
import { MailListContent } from "@crm/ui/components/mail-list-content";
import { MailListRow } from "@crm/ui/components/mail-list-row";
import { Spinner } from "@crm/ui/components/spinner";
import { Switch } from "@crm/ui/components/switch";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "api/app-router";
import {
	Check,
	ChevronLeft,
	ChevronRight,
	Inbox,
	Pin,
	RefreshCw,
	Search,
} from "lucide-react";
import { Fragment, type ReactNode, useMemo, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { mailDateGroups } from "@/lib/mail-date-groups";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { MailPendingMenu } from "./mail-pending-menu";

export type PendingMailData =
	inferRouterOutputs<AppRouter>["mailWork"]["pendingList"];
export type PendingMailView = "needs" | "scheduled" | "done";

export function MailPendingList({
	data,
	view,
	customersOnly,
	search,
	selected,
	selection,
	timeZone,
	loading,
	error,
	canUpdate,
	onView,
	onCustomers,
	onSearch,
	onPage,
	onSelection,
	onOpen,
	onRefresh,
	actions,
	allChosen,
	selectionBanner,
	tools,
	showSummary = true,
	showAttachments = false,
}: {
	data: PendingMailData | undefined;
	view: PendingMailView;
	customersOnly: boolean;
	search: string;
	selected: string | null;
	selection: string[];
	timeZone: string;
	loading: boolean;
	error?: string;
	canUpdate: boolean;
	onView: (view: PendingMailView) => void;
	onCustomers: (value: boolean) => void;
	onSearch: (value: string) => void;
	onPage: (value: number) => void;
	onSelection: (ids: string[]) => void;
	onOpen: (
		id: string,
		unread: boolean,
		trigger: HTMLButtonElement,
		messageId: string,
	) => void;
	onRefresh: () => void;
	actions: ReactNode;
	allChosen?: PendingMailData["rows"];
	selectionBanner?: ReactNode;
	tools?: ReactNode;
	showSummary?: boolean;
	showAttachments?: boolean;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const txt = (zh: string, en: string) => localizeUiText(language, zh, en);
	const [showSearch, setShowSearch] = useState(!!search);
	const rows = error ? [] : (data?.rows ?? []);
	const selectedIds = useMemo(() => new Set(selection), [selection]);
	const pageChosen = rows.filter((row) => selectedIds.has(row.threadId));
	const chosen = allChosen ?? pageChosen;
	const pin = useMutation(
		trpc.google.setMessagePinned.mutationOptions({
			onSuccess: async () => {
				await Promise.all([
					client.invalidateQueries(trpc.mailWork.pathFilter()),
					client.invalidateQueries(trpc.google.thread.pathFilter()),
					client.invalidateQueries(trpc.google.threads.pathFilter()),
				]);
			},
			onError: (failure) => toast.error(failure.message),
		}),
	);
	const change = useMutation(
		trpc.mailWork.changePending.mutationOptions({
			onSuccess: async () => {
				onSelection([]);
				await client.invalidateQueries(trpc.mailWork.pathFilter());
				toast.success(txt("已标记为已完成", "Marked as completed"));
			},
			onError: (failure) => {
				toast.error(failure.message);
				void client.invalidateQueries(trpc.mailWork.pathFilter());
			},
		}),
	);
	const now = new Date();
	const groups =
		view === "done"
			? mailDateGroups(
					rows.map((row) => new Date(row.updatedAt)),
					now,
					language,
					timeZone,
				)
			: [];
	const today = rows.length ? mailWallTime(now, timeZone).date : "";
	const time = (value: string) => {
		const wall = mailWallTime(new Date(value), timeZone);
		return wall.date === today
			? wall.time
			: `${wall.date.slice(0, 4) === today.slice(0, 4) ? wall.date.slice(5) : wall.date} ${wall.time}`;
	};
	const tabs = [
		{ value: "needs" as const, label: txt("需要处理", "Needs attention") },
		{ value: "scheduled" as const, label: txt("尚未到期", "Upcoming") },
		{ value: "done" as const, label: txt("已完成", "Completed") },
	];
	return (
		<div data-slot="mail-pending-list" className="flex min-h-0 flex-1 flex-col">
			<div data-slot="mail-pending-toolbar">
				<Checkbox
					aria-label={txt("选择本页全部邮件", "Select all on this page")}
					disabled={!rows.length || loading}
					checked={
						pageChosen.length === rows.length && rows.length
							? true
							: chosen.length
								? "indeterminate"
								: false
					}
					onCheckedChange={() =>
						onSelection(
							pageChosen.length === rows.length
								? []
								: rows.map((row) => row.threadId),
						)
					}
				/>
				{chosen.length ? (
					<>
						<Button
							variant="ghost"
							size="icon-sm"
							aria-label={txt("标记为已完成", "Mark completed")}
							title={txt("标记为已完成", "Mark completed")}
							disabled={!canUpdate || change.isPending || loading}
							onClick={() =>
								change.mutate({
									action: "done",
									items: chosen.map((row) => ({
										threadId: row.threadId,
										expectedVersion: row.version,
									})),
								})
							}
						>
							<Check />
						</Button>
						{canUpdate ? (
							<MailPendingMenu
								threadId="pending-selection"
								timeZone={timeZone}
								items={chosen}
								onSaved={() => onSelection([])}
							/>
						) : null}
						{actions}
					</>
				) : (
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={txt("刷新待处理邮件", "Refresh pending mail")}
						title={txt("刷新", "Refresh")}
						disabled={loading}
						onClick={onRefresh}
					>
						<RefreshCw className={loading ? "animate-spin" : undefined} />
					</Button>
				)}
				<div data-slot="mail-pending-pages">
					<span>
						{txt(
							`共 ${error ? "—" : (data?.total ?? "—")} 封`,
							`${error ? "—" : (data?.total ?? "—")} messages`,
						)}
					</span>
					<form
						key={data?.page ?? 1}
						onSubmit={(event) => {
							event.preventDefault();
							const page = Number(
								new FormData(event.currentTarget).get("page"),
							);
							if (
								Number.isInteger(page) &&
								page > 0 &&
								page <= (data?.pages ?? 1)
							)
								onPage(page);
						}}
					>
						<Input
							name="page"
							aria-label={txt("页码", "Page number")}
							type="number"
							min={1}
							max={data?.pages ?? 1}
							defaultValue={data?.page ?? 1}
							disabled={loading || !data?.total}
						/>
					</form>
					<span>
						/ {data?.pages ?? 1} {txt("页", "pages")}
					</span>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={txt("上一页", "Previous page")}
						disabled={loading || !data || data.page <= 1}
						onClick={() => onPage((data?.page ?? 1) - 1)}
					>
						<ChevronLeft />
					</Button>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={txt("下一页", "Next page")}
						disabled={loading || !data || data.page >= data.pages}
						onClick={() => onPage((data?.page ?? 1) + 1)}
					>
						<ChevronRight />
					</Button>
				</div>
				<Button
					variant="ghost"
					size="icon-sm"
					aria-label={txt("搜索待处理邮件", "Search pending mail")}
					aria-expanded={showSearch}
					onClick={() => setShowSearch(!showSearch)}
				>
					<Search />
				</Button>
				{tools}
			</div>
			{selectionBanner}
			{showSearch ? (
				<form
					key={search}
					className="flex gap-2 border-b px-4 py-2"
					onSubmit={(event) => {
						event.preventDefault();
						onSearch(
							String(new FormData(event.currentTarget).get("search") ?? ""),
						);
					}}
				>
					<Input
						name="search"
						defaultValue={search}
						aria-label={txt("待处理邮件关键词", "Pending mail keywords")}
						placeholder={txt(
							"搜索主题、发件人或正文摘要",
							"Search subject, sender or preview",
						)}
					/>
					<Button size="sm" type="submit">
						{txt("搜索", "Search")}
					</Button>
					{search ? (
						<Button size="sm" variant="ghost" onClick={() => onSearch("")}>
							{txt("清除", "Clear")}
						</Button>
					) : null}
				</form>
			) : null}
			<div
				role="tablist"
				aria-label={txt("待处理邮件状态", "Pending mail status")}
				data-slot="mail-pending-tabs"
			>
				{tabs.map((tab) => (
					<button
						key={tab.value}
						id={`pending-tab-${tab.value}`}
						type="button"
						role="tab"
						aria-selected={view === tab.value}
						aria-controls="pending-panel"
						onClick={() => onView(tab.value)}
						onKeyDown={(event) => {
							const index = tabs.findIndex(
								(entry) => entry.value === tab.value,
							);
							const target =
								event.key === "ArrowRight"
									? (index + 1) % tabs.length
									: event.key === "ArrowLeft"
										? (index + tabs.length - 1) % tabs.length
										: event.key === "Home"
											? 0
											: event.key === "End"
												? tabs.length - 1
												: -1;
							if (target < 0) return;
							event.preventDefault();
							const next = tabs[target];
							if (next) onView(next.value);
							event.currentTarget.parentElement
								?.querySelectorAll<HTMLButtonElement>('[role="tab"]')
								[target]?.focus();
						}}
					>
						{tab.label}
						{tab.value === "scheduled" && data?.counts[tab.value]
							? `(${data.counts[tab.value]})`
							: ""}
					</button>
				))}
			</div>
			<label
				data-slot="mail-pending-customer-filter"
				htmlFor="pending-customers"
			>
				{txt("仅显示客户邮件", "Customer emails only")}
				<Switch
					id="pending-customers"
					checked={customersOnly}
					onCheckedChange={onCustomers}
				/>
			</label>
			<div
				id="pending-panel"
				role="tabpanel"
				aria-labelledby={`pending-tab-${view}`}
				className="min-h-0 flex-1 overflow-y-auto"
				aria-busy={loading}
			>
				{error ? (
					<div role="alert" className="p-6 text-sm text-destructive">
						{error}
						<Button variant="ghost" size="sm" onClick={onRefresh}>
							{txt("重试", "Retry")}
						</Button>
					</div>
				) : !data ? (
					<div className="flex justify-center p-12">
						<Spinner />
					</div>
				) : !rows.length ? (
					<div data-slot="mail-pending-empty">
						<Inbox />
						<p>{txt("暂无数据", "No data")}</p>
					</div>
				) : (
					rows.map((row, index) => {
						const group = groups[index];
						const unread = !row.message.isRead;
						const checked = selectedIds.has(row.threadId);
						return (
							<Fragment key={row.threadId}>
								{view === "done" && group?.first ? (
									<MailDateDivider
										label={`${group.label} (${group.count} ${txt("封", "messages")})`}
									/>
								) : null}
								<MailListRow
									active={selected === row.threadId}
									unread={unread}
									checked={checked}
								>
									<div data-slot="mail-row-select">
										<Checkbox
											aria-label={txt(
												`选择 ${row.message.subject ?? "无主题"}`,
												`Select ${row.message.subject ?? "No subject"}`,
											)}
											checked={checked}
											disabled={loading || change.isPending}
											onCheckedChange={(value) =>
												onSelection(
													value
														? [...selection, row.threadId]
														: rows
																.map((item) => item.threadId)
																.filter(
																	(id) =>
																		id !== row.threadId && selectedIds.has(id),
																),
												)
											}
										/>
									</div>
									<button
										data-slot="mail-conversation"
										type="button"
										className="min-w-0 flex-1 text-left"
										onClick={(event) =>
											onOpen(
												row.threadId,
												unread,
												event.currentTarget,
												row.message.id,
											)
										}
									>
										<MailListContent
											correspondent={
												row.message.fromName || row.message.fromEmail
											}
											subject={
												row.message.subject || txt("(无主题)", "(No subject)")
											}
											preview={showSummary ? (row.message.snippet ?? "") : ""}
											time={time(
												view === "done"
													? row.updatedAt
													: (row.snoozedUntil ??
															row.followUpAt ??
															row.updatedAt),
											)}
											unread={unread}
											unreadLabel={txt("未读", "Unread")}
											identity={row.company ? "CUSTOMER" : "OTHER"}
											identityLabel={row.company?.name ?? row.message.fromEmail}
											correspondentDetail={
												row.company?.name ?? row.message.fromEmail
											}
										/>
										{showAttachments && row.message.attachments.length ? (
											<MailListAttachments
												attachments={row.message.attachments}
											/>
										) : null}
									</button>
									{canUpdate ? (
										<div data-slot="mail-pending-row-actions">
											<MailPendingMenu
												threadId={row.threadId}
												timeZone={timeZone}
												items={[row]}
											/>
											<Button
												variant="ghost"
												size="icon-sm"
												aria-label={
													row.message.pinned
														? txt("取消固定", "Unpin mail")
														: txt("固定邮件", "Pin mail")
												}
												title={
													row.message.pinned
														? txt("取消固定", "Unpin mail")
														: txt("固定邮件", "Pin mail")
												}
												aria-pressed={row.message.pinned}
												disabled={pin.isPending}
												onClick={() =>
													pin.mutate({
														messageId: row.message.id,
														pinned: !row.message.pinned,
													})
												}
											>
												<Pin
													className={
														row.message.pinned
															? "fill-current text-primary"
															: undefined
													}
												/>
											</Button>
										</div>
									) : null}
								</MailListRow>
							</Fragment>
						);
					})
				)}
			</div>
		</div>
	);
}

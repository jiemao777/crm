"use client";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { MailStateBadge } from "@crm/ui/components/mail-state";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Spinner } from "@crm/ui/components/spinner";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";

type Work = {
	version: number;
	ownerId: string | null;
	status: "NEEDS_REPLY" | "WAITING" | "DONE";
	snoozedUntil: string | null;
	followUpAt: string | null;
};
export function MailWorkQueue({
	onSelect,
	focus = "all",
	onClearFocus,
}: {
	onSelect: (threadId: string, messageId?: string) => void;
	focus?: "all" | "reply" | "due";
	onClearFocus?: () => void;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const [view, setView] = useState<"mine" | "waiting" | "snoozed" | "done">(
		"mine",
	);
	const [team, setTeam] = useState(false);
	const list = useInfiniteQuery({
		...trpc.mailWork.list.infiniteQueryOptions(
			{ view, team, focus },
			{ getNextPageParam: (page) => page.nextCursor },
		),
		refetchInterval: 30000,
	});
	const baseline = useQuery(trpc.mailWork.personalBaseline.queryOptions());
	const rows = list.data?.pages.flatMap((page) => page.rows) ?? [];
	return (
		<div className="flex flex-col gap-3 overflow-y-auto">
			<FieldDescription>
				{txt(
					"已读、星标和CRM回收站仅影响本人；处理状态共享但不扩展邮件阅读权限。历史邮件不会自动纳入跟进。",
					"Read, star and CRM trash are personal. Processing is shared without expanding mail access. Historical mail is not enrolled automatically.",
				)}
				{baseline.data
					? ` (${baseline.data.overridden}/${baseline.data.messages})`
					: ""}
			</FieldDescription>
			<fieldset
				aria-label={txt("处理范围", "Processing scope")}
				className="flex flex-wrap gap-2"
			>
				<Button
					type="button"
					variant={team ? "outline" : "secondary"}
					aria-pressed={!team}
					onClick={() => setTeam(false)}
				>
					{txt("分配给我", "Assigned to me")}
				</Button>
				<Button
					type="button"
					variant={team ? "secondary" : "outline"}
					aria-pressed={team}
					onClick={() => setTeam(true)}
				>
					{txt("团队（仅可读邮件）", "Team (readable mail only)")}
				</Button>
			</fieldset>
			{focus === "all" ? (
				<fieldset
					aria-label={txt("处理视图", "Processing view")}
					className="flex flex-wrap gap-2"
				>
					{(
						[
							["mine", txt("待我处理", "Needs attention")],
							["waiting", txt("等待客户", "Waiting")],
							["snoozed", txt("稍后处理", "Snoozed")],
							["done", txt("已完成", "Done")],
						] as const
					).map(([value, label]) => (
						<Button
							key={value}
							type="button"
							variant={view === value ? "secondary" : "outline"}
							aria-pressed={view === value}
							onClick={() => setView(value)}
						>
							{label}
						</Button>
					))}
				</fieldset>
			) : (
				<Button size="sm" variant="ghost" onClick={onClearFocus}>
					{txt("查看全部队列", "View all work")}
				</Button>
			)}
			{list.isLoading ? <Spinner /> : null}
			{list.isError ? (
				<Alert variant="destructive">
					<AlertDescription>
						{txt("队列加载失败", "Queue failed to load")}
						<Button variant="outline" onClick={() => void list.refetch()}>
							{txt("重试", "Retry")}
						</Button>
					</AlertDescription>
				</Alert>
			) : null}
			{!rows.length && !list.isLoading ? (
				<FieldDescription>
					{txt("此队列没有事项", "No items in this queue")}
				</FieldDescription>
			) : null}
			{rows.map((row) => {
				const reminderAt = row.snoozedUntil || row.followUpAt;
				return (
					<div key={row.threadId} className="flex flex-wrap items-center gap-2">
						<Button
							variant="ghost"
							onClick={() =>
								onSelect(
									row.threadId,
									focus === "reply" ? row.messageId : undefined,
								)
							}
						>
							{row.subject || txt("无主题", "No subject")}
						</Button>
						<MailStateBadge
							tone={
								row.status === "NEEDS_REPLY"
									? "reply"
									: row.status === "DONE"
										? "done"
										: "waiting"
							}
						>
							{row.status === "NEEDS_REPLY"
								? txt("待回复", "Needs reply")
								: row.status === "WAITING"
									? txt("等待客户", "Waiting")
									: txt("已完成", "Done")}
						</MailStateBadge>
						<span>{row.owner?.name ?? txt("未分配", "Unassigned")}</span>
						{row.due ? (
							<MailStateBadge tone="due">
								{txt("跟进到期", "Follow-up due")}
							</MailStateBadge>
						) : null}
						{reminderAt ? (
							<span>{new Date(reminderAt).toLocaleString()}</span>
						) : null}
					</div>
				);
			})}
			{list.hasNextPage ? (
				<Button
					variant="outline"
					disabled={list.isFetchingNextPage}
					onClick={() => void list.fetchNextPage()}
				>
					{txt("加载更多", "Load more")}
				</Button>
			) : null}
		</div>
	);
}
export function MailWorkDetail({ threadId }: { threadId: string }) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const detail = useQuery({
		...trpc.mailWork.detail.queryOptions({ threadId }),
		refetchInterval: 30000,
	});
	const [editing, setEditing] = useState<{ work: Work | null } | null>(null);
	if (detail.isError)
		return (
			<Alert variant="destructive">
				<AlertDescription>
					{txt("无法读取处理状态", "Cannot load processing state")}
					<Button variant="outline" onClick={() => void detail.refetch()}>
						{txt("重试", "Retry")}
					</Button>
				</AlertDescription>
			</Alert>
		);
	return (
		<div className="flex flex-col gap-2">
			<div className="flex flex-wrap items-center gap-2">
				<MailStateBadge
					tone={
						detail.data?.work?.status === "NEEDS_REPLY"
							? "reply"
							: detail.data?.work?.status === "DONE"
								? "done"
								: "waiting"
					}
				>
					{!detail.data?.work
						? txt("未纳入跟进", "Not enrolled")
						: detail.data.work.status === "NEEDS_REPLY"
							? txt("待我方回复", "Needs our reply")
							: detail.data.work.status === "WAITING"
								? txt("等待客户回复", "Waiting for customer")
								: txt("已完成", "Completed")}
				</MailStateBadge>
				{detail.data?.work?.status !== "DONE" &&
				detail.data?.work?.followUpAt &&
				new Date(detail.data.work.followUpAt).getTime() <= Date.now() &&
				(!detail.data.work.snoozedUntil ||
					new Date(detail.data.work.snoozedUntil).getTime() <= Date.now()) ? (
					<MailStateBadge tone="due">
						{txt("跟进到期", "Follow-up due")}
					</MailStateBadge>
				) : null}
				{detail.data?.work?.owner ? (
					<span>{detail.data.work.owner.name}</span>
				) : null}
				{detail.data?.work?.followUpAt ? (
					<span>{new Date(detail.data.work.followUpAt).toLocaleString()}</span>
				) : null}
				<Button
					size="sm"
					variant="outline"
					disabled={!detail.data?.canEdit}
					onClick={() =>
						setEditing({
							work: detail.data?.work
								? {
										...detail.data.work,
										ownerId: detail.data.canReclaim
											? null
											: detail.data.work.ownerId,
									}
								: null,
						})
					}
				>
					{detail.data?.work
						? txt("处理/改派/提醒", "Update / assign / remind")
						: txt("纳入跟进", "Enroll follow-up")}
				</Button>
			</div>
			{detail.data?.events.slice(0, 3).map((event) => (
				<FieldDescription key={event.id}>
					{event.kind} · {new Date(event.createdAt).toLocaleString()}
				</FieldDescription>
			))}
			{editing ? (
				<WorkEditor
					threadId={threadId}
					initial={editing.work}
					onClose={() => setEditing(null)}
				/>
			) : null}
		</div>
	);
}
function WorkEditor({
	threadId,
	initial,
	onClose,
}: {
	threadId: string;
	initial: Work | null;
	onClose: () => void;
}) {
	const trpc = useTRPC();
	const cache = useCrmCache();
	const { language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const prefix = useId();
	const people = useQuery(trpc.mailWork.assignees.queryOptions({ threadId }));
	const change = useMutation(trpc.mailWork.change.mutationOptions());
	const [owner, setOwner] = useState(initial?.ownerId ?? "");
	const [status, setStatus] = useState<Work["status"]>(
		initial?.status ?? "NEEDS_REPLY",
	);
	const [snooze, setSnooze] = useState(localDate(initial?.snoozedUntil));
	const [follow, setFollow] = useState(localDate(initial?.followUpAt));
	async function save() {
		try {
			await change.mutateAsync({
				threadId,
				expectedVersion: initial?.version ?? null,
				ownerId: owner || undefined,
				status,
				snoozedUntil: snooze ? new Date(snooze).toISOString() : null,
				followUpAt: follow ? new Date(follow).toISOString() : null,
			});
			await cache.mailWork();
			onClose();
		} catch (error) {
			toast.error(error instanceof Error ? error.message : String(error));
		}
	}
	return (
		<Dialog
			open
			onOpenChange={(next) => {
				if (!next && !change.isPending) onClose();
			}}
		>
			<DialogContent scrollable>
				<DialogHeader>
					<DialogTitle>
						{txt("邮件处理与提醒", "Mail processing and reminders")}
					</DialogTitle>
				</DialogHeader>
				<FieldGroup>
					<FieldDescription>
						{txt(
							"只有负责人或管理员可以修改。改派不会自动授予阅读权限。日期按本地时区输入，服务端持久保存；不会向任何人发提醒邮件。",
							"Only the owner or admin can change this. Assignment does not grant read access. Dates use your local timezone and persist on the server; no reminder emails are sent.",
						)}{" "}
						{Intl.DateTimeFormat().resolvedOptions().timeZone}
					</FieldDescription>
					<Field>
						<FieldLabel htmlFor={`${prefix}-owner`}>
							{txt("负责人", "Owner")}
						</FieldLabel>
						<Select
							value={owner}
							onValueChange={setOwner}
							disabled={change.isPending}
						>
							<SelectTrigger id={`${prefix}-owner`}>
								<SelectValue placeholder={txt("默认本人", "Default: myself")} />
							</SelectTrigger>
							<SelectContent>
								<SelectGroup>
									{people.data?.map((person) => (
										<SelectItem key={person.id} value={person.id}>
											{person.name}
										</SelectItem>
									))}
								</SelectGroup>
							</SelectContent>
						</Select>
					</Field>
					<fieldset
						aria-label={txt("处理状态", "Processing status")}
						className="flex flex-wrap gap-2"
					>
						{(
							[
								["NEEDS_REPLY", txt("待回复", "Needs reply")],
								["WAITING", txt("等待客户", "Waiting")],
								["DONE", txt("完成", "Done")],
							] as const
						).map(([value, label]) => (
							<Button
								key={value}
								type="button"
								variant={status === value ? "secondary" : "outline"}
								aria-pressed={status === value}
								disabled={change.isPending}
								onClick={() => setStatus(value)}
							>
								{label}
							</Button>
						))}
					</fieldset>
					<Field>
						<FieldLabel htmlFor={`${prefix}-snooze`}>
							{txt("稍后恢复处理", "Snooze until")}
						</FieldLabel>
						<Input
							id={`${prefix}-snooze`}
							type="datetime-local"
							value={snooze}
							disabled={change.isPending || status === "DONE"}
							onChange={(event) => setSnooze(event.target.value)}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${prefix}-follow`}>
							{txt("等待客户的跟进日期", "Customer follow-up date")}
						</FieldLabel>
						<Input
							id={`${prefix}-follow`}
							type="datetime-local"
							value={follow}
							disabled={change.isPending || status === "DONE"}
							onChange={(event) => setFollow(event.target.value)}
						/>
					</Field>
					<Button
						disabled={change.isPending || people.isError}
						onClick={() => void save()}
					>
						{change.isPending ? <Spinner /> : null}
						<span>{txt("保存", "Save")}</span>
					</Button>
				</FieldGroup>
			</DialogContent>
		</Dialog>
	);
}
function localDate(value?: string | null) {
	if (!value) return "";
	const date = new Date(value);
	return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
		.toISOString()
		.slice(0, 16);
}

"use client";

import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import {
	ListEmpty,
	ListFilter,
	ListFooter,
	ListSearch,
	ListToolbar,
} from "@crm/ui/components/list-workspace";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import {
	Sheet,
	SheetContent,
	SheetHeader,
	SheetTitle,
} from "@crm/ui/components/sheet";
import { Textarea } from "@crm/ui/components/textarea";
import { useSearchInput } from "@crm/ui/hooks/use-search-input";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Settings2 } from "lucide-react";
import {
	parseAsInteger,
	parseAsString,
	parseAsStringLiteral,
	useQueryState,
	useQueryStates,
} from "nuqs";
import { useState } from "react";
import { toast } from "sonner";
import { DealStageIndicator } from "@/components/crm/deal-stage";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useAccess } from "@/lib/use-access";
import { useMailDateTime } from "@/lib/use-mail-date-time";
import { duration, matchText, statuses } from "./presentation";
import { InquirySettings } from "./settings";

const filters = {
	status: parseAsStringLiteral(statuses).withDefault("UNASSIGNED"),
	page: parseAsInteger.withDefault(1),
	q: parseAsString.withDefault(""),
	ownerId: parseAsString,
};

export default function InquiryPage() {
	const access = useAccess();
	const { t } = useLanguage();
	const [reminder, setReminder] = useQueryState("reminder");
	if (!access.can("website_inquiry", "read")) {
		if (reminder)
			return (
				<InquiryDrawer
					key={reminder}
					messageId={reminder}
					canAssign={access.can("website_inquiry", "assign")}
					fromReminder
					close={() => void setReminder(null)}
				/>
			);
		return (
			<p role="status" className="p-6">
				{access.pending
					? t("websiteInquiry.loading")
					: access.permission
						? t("websiteInquiry.denied")
						: t("websiteInquiry.permissionError")}
				{!access.pending && !access.permission && (
					<Button
						size="sm"
						variant="outline"
						onClick={() => void access.retry()}
					>
						{t("websiteInquiry.retry")}
					</Button>
				)}
			</p>
		);
	}
	return (
		<Workbench
			canAssign={access.can("website_inquiry", "assign")}
			canManage={access.can("website_inquiry", "manage")}
			reminder={reminder}
			closeReminder={() => void setReminder(null)}
		/>
	);
}

function Workbench({
	canAssign,
	canManage,
	reminder,
	closeReminder,
}: {
	canAssign: boolean;
	canManage: boolean;
	reminder: string | null;
	closeReminder: () => void;
}) {
	const trpc = useTRPC();
	const { t } = useLanguage();
	const [{ status: tab, page: pageParam, q, ownerId }, setFilters] =
		useQueryStates(filters);
	const page = pageParam > 0 && pageParam <= 100000 ? pageParam : 1;
	const search = q.trim().slice(0, 200);
	const [searchValue, setSearchValue] = useSearchInput(
		q.slice(0, 200),
		(value) => void setFilters({ q: value || null, page: 1 }),
	);
	const [selected, setSelected] = useQueryState("inquiry");
	const [settings, setSettings] = useState(false);
	const status = reminder ? "ASSIGNED" : tab;
	const detailId = reminder || selected;
	const list = useQuery({
		...trpc.websiteInquiry.list.queryOptions({
			status,
			page,
			q: search || undefined,
			ownerId: ownerId || undefined,
		}),
		refetchInterval: 30000,
	});
	const owners = useQuery(trpc.websiteInquiry.owners.queryOptions());
	const rows = list.data?.items ?? [];
	const now = list.dataUpdatedAt || Date.now();
	const formatTime = useMailDateTime();
	return (
		<section className="flex h-full min-h-0 flex-col bg-muted/30 p-3 md:p-4">
			<header className="mb-3 flex items-center justify-between gap-2">
				<h1 className="font-semibold text-lg">{t("websiteInquiry.title")}</h1>
				{canManage && (
					<Button variant="outline" size="sm" onClick={() => setSettings(true)}>
						<Settings2 />
						{t("websiteInquiry.settings")}
					</Button>
				)}
			</header>
			{list.data?.configured === false && (
				<div
					role="status"
					className="mb-3 flex flex-wrap items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm"
				>
					<span>尚未设置官网表单识别规则</span>
					{canManage && (
						<Button variant="link" size="sm" onClick={() => setSettings(true)}>
							去设置
						</Button>
					)}
				</div>
			)}
			<div className="flex min-h-0 flex-1 flex-col rounded-md border bg-background">
				<nav
					aria-label={t("websiteInquiry.title")}
					className="flex shrink-0 gap-1 overflow-x-auto border-b px-2 pt-1"
				>
					{statuses.map((s) => (
						<button
							type="button"
							key={s}
							aria-pressed={s === status}
							className={
								"shrink-0 border-b-2 px-3 py-2 text-sm " +
								(s === status
									? "border-primary font-semibold text-primary"
									: "border-transparent text-muted-foreground")
							}
							onClick={() => {
								void setFilters({ status: s, page: 1 });
								setSelected(null);
								closeReminder();
							}}
						>
							{t(`websiteInquiry.${s}`)}
						</button>
					))}
				</nav>
				<div className="shrink-0 border-b p-3">
					<ListToolbar label="询盘筛选">
						<ListSearch onSubmit={(event) => event.preventDefault()}>
							<Input
								type="search"
								aria-label="搜索询盘"
								placeholder="搜索客户、公司、需求或主题"
								maxLength={200}
								value={searchValue}
								onChange={(event) => setSearchValue(event.target.value)}
							/>
						</ListSearch>
						<ListFilter>
							<Select
								value={ownerId ?? "all"}
								onValueChange={(value) =>
									void setFilters({
										ownerId: value === "all" ? null : value,
										page: 1,
									})
								}
							>
								<SelectTrigger aria-label="筛选负责人">
									<SelectValue placeholder="全部负责人" />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="all">全部负责人</SelectItem>
									{owners.data?.map((owner) => (
										<SelectItem key={owner.id} value={owner.id}>
											{owner.name}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							{owners.isError && (
								<Button
									size="sm"
									variant="outline"
									onClick={() => void owners.refetch()}
								>
									重试读取负责人
								</Button>
							)}
						</ListFilter>
					</ListToolbar>
				</div>
				<div className="min-h-0 flex-1 overflow-auto">
					<table className="w-full min-w-[850px] text-left text-sm">
						<thead className="sticky top-0 border-b bg-muted text-xs text-muted-foreground">
							<tr>
								{(
									[
										"received",
										"customer",
										"match",
										"request",
										"owner",
										status === "REPLIED"
											? "firstReply"
											: status === "ASSIGNED"
												? "assigned"
												: "waiting",
									] as const
								).map((key) => (
									<th scope="col" className="px-3 py-2 font-medium" key={key}>
										{t(`websiteInquiry.${key}`)}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{rows.map((row) => {
								const assigned = row.assignedAt
									? new Date(row.assignedAt).getTime()
									: null;
								const received = new Date(row.receivedAt).getTime();
								const replied = row.firstReplyAt
									? new Date(row.firstReplyAt).getTime()
									: null;
								const overdue =
									status === "ASSIGNED" &&
									assigned !== null &&
									now - assigned >= (list.data?.overdueHours ?? 24) * 3600000;
								return (
									<tr
										className="border-b align-top hover:bg-muted/30"
										key={row.messageId}
									>
										<td className="whitespace-nowrap px-3 py-2">
											{formatTime(received)}
											<div className="text-xs text-muted-foreground">
												{row.template === "CONTACT"
													? t("websiteInquiry.CONTACT")
													: t("websiteInquiry.INQUIRY")}
											</div>
										</td>
										<td className="max-w-60 px-3 py-2">
											<button
												type="button"
												className="block max-w-full truncate text-left font-medium text-primary hover:underline"
												onClick={() => setSelected(row.messageId)}
											>
												{row.customerName ||
													row.customerEmail ||
													row.subject ||
													t("websiteInquiry.details")}
											</button>
											<div className="truncate text-xs text-muted-foreground">
												{row.customerEmail || t("websiteInquiry.check")}
											</div>
										</td>
										<td className="max-w-44 px-3 py-2">
											{matchText(t, row.matchLabel)}
										</td>
										<td className="max-w-72 px-3 py-2">
											<div className="line-clamp-2">
												{row.request || row.subject || "—"}
											</div>
										</td>
										<td className="px-3 py-2">{row.ownerName || "—"}</td>
										<td className="whitespace-nowrap px-3 py-2">
											{status === "REPLIED" && replied !== null ? (
												<>
													{formatTime(replied)}
													<div className="text-xs text-muted-foreground">
														{t("websiteInquiry.responseTime")} ·{" "}
														{duration(t, replied - received)}
													</div>
												</>
											) : status === "ASSIGNED" && assigned !== null ? (
												<>
													<span
														className={
															overdue ? "font-medium text-destructive" : ""
														}
													>
														{overdue ? `${t("websiteInquiry.overdue")} · ` : ""}
														{duration(t, now - assigned)}
													</span>
													<div className="text-xs text-muted-foreground">
														{t("websiteInquiry.waiting")} ·{" "}
														{duration(t, now - received)}
													</div>
												</>
											) : status === "UNASSIGNED" ? (
												duration(t, now - received)
											) : (
												"—"
											)}
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
					{list.isPending && (
						<p
							role="status"
							className="p-8 text-center text-muted-foreground text-sm"
						>
							{t("websiteInquiry.loading")}
						</p>
					)}
					{list.isSuccess && !rows.length && (
						<ListEmpty
							title={
								search || ownerId ? "条件未命中" : t("websiteInquiry.empty")
							}
							description={
								search || ownerId ? "试试其他关键词或负责人。" : undefined
							}
						/>
					)}
					{list.error && (
						<div role="alert" className="p-4 text-sm">
							{list.error.message}{" "}
							<Button
								variant="outline"
								size="sm"
								onClick={() => void list.refetch()}
							>
								{t("websiteInquiry.retry")}
							</Button>
						</div>
					)}
				</div>
				<div className="px-3 pb-3">
					<ListFooter
						summary={
							list.data
								? t("websiteInquiry.page", { page, total: list.data.total })
								: undefined
						}
					>
						<Button
							variant="outline"
							size="sm"
							disabled={page === 1}
							onClick={() => void setFilters({ page: page - 1 })}
						>
							{t("websiteInquiry.prev")}
						</Button>
						<Button
							variant="outline"
							size="sm"
							disabled={!list.data || page * 30 >= list.data.total}
							onClick={() => void setFilters({ page: page + 1 })}
						>
							{t("websiteInquiry.next")}
						</Button>
					</ListFooter>
				</div>
			</div>
			{detailId && (
				<InquiryDrawer
					key={detailId}
					messageId={detailId}
					canAssign={canAssign}
					close={() => {
						setSelected(null);
						closeReminder();
					}}
				/>
			)}
			{settings && <InquirySettings close={() => setSettings(false)} />}
		</section>
	);
}

function InquiryDrawer({
	messageId,
	canAssign,
	fromReminder = false,
	close,
}: {
	messageId: string;
	canAssign: boolean;
	fromReminder?: boolean;
	close: () => void;
}) {
	const { t } = useLanguage();
	const trpc = useTRPC();
	const query = fromReminder
		? trpc.websiteInquiry.reminderDetail
		: trpc.websiteInquiry.detail;
	const detail = useQuery(query.queryOptions({ messageId }));
	return (
		<Sheet
			open
			onOpenChange={(open) => {
				if (!open) close();
			}}
		>
			<SheetContent className="flex w-full flex-col gap-0 sm:max-w-xl">
				<SheetHeader>
					<SheetTitle>{t("websiteInquiry.details")}</SheetTitle>
				</SheetHeader>
				{detail.error ? (
					<p role="alert" className="p-4">
						{detail.error.message}
					</p>
				) : detail.data ? (
					<InquiryDetails
						key={detail.data.version}
						row={detail.data}
						canAssign={canAssign}
						close={close}
					/>
				) : (
					<p className="p-4">{t("websiteInquiry.loading")}</p>
				)}
			</SheetContent>
		</Sheet>
	);
}

type Detail = NonNullable<RouterOutputs["websiteInquiry"]["detail"]>;
function InquiryDetails({
	row,
	canAssign,
	close,
}: {
	row: Detail;
	canAssign: boolean;
	close: () => void;
}) {
	const { t } = useLanguage();
	const trpc = useTRPC();
	const client = useQueryClient();
	const [ownerId, setOwner] = useState("");
	const [note, setNote] = useState("");
	const formatTime = useMailDateTime();
	const active = row.status === "UNASSIGNED" || row.status === "ASSIGNED";
	const members = useQuery({
		...trpc.websiteInquiry.members.queryOptions(),
		enabled: canAssign && active,
	});
	const change = useMutation(
		trpc.websiteInquiry.change.mutationOptions({
			onSuccess: async () => {
				close();
				await client.invalidateQueries(trpc.websiteInquiry.pathFilter());
			},
			onError: async (e) => {
				toast.error(e.message);
				await client.invalidateQueries(trpc.websiteInquiry.pathFilter());
			},
		}),
	);
	function submit(action: "ASSIGN" | "INVALID" | "RESTORE") {
		change.mutate({
			messageId: row.messageId,
			version: row.version,
			action,
			note: note.trim(),
			...(action === "ASSIGN" ? { ownerId } : {}),
		});
	}
	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto px-5 pb-5 text-sm">
			<div>
				<h2 className="break-words font-semibold">
					{row.customerName || row.subject || t("websiteInquiry.check")}
				</h2>
				<p className="break-all">
					{row.customerEmail || t("websiteInquiry.check")}
				</p>
				<p className="text-muted-foreground">
					{[row.companyName, row.country, row.phone]
						.filter(Boolean)
						.join(" · ")}
				</p>
			</div>
			<dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
				<dt>{t("websiteInquiry.source")}</dt>
				<dd>
					{t(
						row.template === "CONTACT"
							? "websiteInquiry.CONTACT"
							: "websiteInquiry.INQUIRY",
					)}
				</dd>
				<dt>{t("websiteInquiry.match")}</dt>
				<dd>{matchText(t, row.matchLabel)}</dd>
				<dt>{t("websiteInquiry.received")}</dt>
				<dd>{formatTime(row.receivedAt)}</dd>
				{row.ownerName && (
					<>
						<dt>{t("websiteInquiry.owner")}</dt>
						<dd>{row.ownerName}</dd>
					</>
				)}
				{row.assignedAt && (
					<>
						<dt>{t("websiteInquiry.assigned")}</dt>
						<dd>{formatTime(row.assignedAt)}</dd>
					</>
				)}
				{row.firstReplyAt && (
					<>
						<dt>{t("websiteInquiry.firstReply")}</dt>
						<dd>{formatTime(row.firstReplyAt)}</dd>
					</>
				)}
				{row.note && (
					<>
						<dt>{t("websiteInquiry.note")}</dt>
						<dd className="whitespace-pre-wrap break-words">{row.note}</dd>
					</>
				)}
				{row.linkedCompany && (
					<>
						<dt>{t("websiteInquiry.company")}</dt>
						<dd>{row.linkedCompany}</dd>
					</>
				)}
				{row.linkedStage && (
					<>
						<dt>{t("websiteInquiry.linkedStage")}</dt>
						<dd>
							<DealStageIndicator stage={row.linkedStage} />
						</dd>
					</>
				)}
			</dl>
			{row.request && (
				<div>
					<h3 className="mb-1 font-medium">{t("websiteInquiry.request")}</h3>
					<p className="whitespace-pre-wrap break-words">{row.request}</p>
				</div>
			)}
			<details className="rounded border p-3">
				<summary className="cursor-pointer font-medium">
					{t("websiteInquiry.original")}
				</summary>
				<p className="mt-2 whitespace-pre-wrap break-words">
					{row.body || t("websiteInquiry.noBody")}
				</p>
			</details>
			{canAssign && (active || row.status === "INVALID") && (
				<div className="grid gap-3 border-t pt-4">
					{active && (
						<>
							<label className="grid gap-1">
								{t("websiteInquiry.choose")}
								<select
									className="h-9 w-full rounded-md border bg-background px-2"
									value={ownerId}
									onChange={(e) => setOwner(e.target.value)}
								>
									<option value="">{t("websiteInquiry.choose")}</option>
									{members.data
										?.filter((m) => m.id !== row.ownerId)
										.map((m) => (
											<option key={m.id} value={m.id}>
												{t("websiteInquiry.workload", {
													name: m.name,
													recent: m.recentAssigned,
													pending: m.pending,
												})}
											</option>
										))}
								</select>
							</label>
							{members.error && <p role="alert">{members.error.message}</p>}
							<label className="grid gap-1">
								{t("websiteInquiry.note")}
								<Textarea
									maxLength={2000}
									value={note}
									onChange={(e) => setNote(e.target.value)}
								/>
							</label>
						</>
					)}
					<div className="flex flex-wrap gap-2">
						{active ? (
							<>
								<Button
									disabled={!ownerId || change.isPending}
									onClick={() => submit("ASSIGN")}
								>
									{t(
										row.status === "ASSIGNED"
											? "websiteInquiry.reassign"
											: "websiteInquiry.assign",
									)}
								</Button>
								<Button
									variant="outline"
									disabled={change.isPending}
									onClick={() => submit("INVALID")}
								>
									{t("websiteInquiry.markInvalid")}
								</Button>
							</>
						) : (
							<Button
								disabled={change.isPending}
								onClick={() => submit("RESTORE")}
							>
								{t("websiteInquiry.restore")}
							</Button>
						)}
					</div>
				</div>
			)}
		</div>
	);
}


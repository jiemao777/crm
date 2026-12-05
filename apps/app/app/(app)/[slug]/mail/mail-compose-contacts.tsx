"use client";

import { contactDisplayName } from "@crm/db/contact-display-name";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@crm/ui/components/alert-dialog";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Input } from "@crm/ui/components/input";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
} from "@crm/ui/components/sheet";
import { Spinner } from "@crm/ui/components/spinner";
import { Tabs, TabsList, TabsTrigger } from "@crm/ui/components/tabs";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Search, UserRound, X } from "lucide-react";
import { useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { uniqueMailRecipients } from "@/lib/mail-contact-selection";
import type { MailRecipient } from "@/lib/mail-recipients";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import {
	type AddressBookRow,
	MailAddressBookEditor,
} from "./mail-address-book-editor";
import {
	ContactFilterSelect,
	MailContactFilters,
	type MailFilters,
} from "./mail-contact-filters";

export type ComposeContact = MailRecipient & {
	company?: string | null;
	owner?: string | null;
	title?: string | null;
};

type ContactSource = "contact" | "history" | "user";

function useComposeContacts(
	source: ContactSource,
	q: string,
	page: number,
	enabled: boolean,
	excludeContacts = false,
) {
	const trpc = useTRPC();
	const contacts = useQuery({
		...trpc.contacts.list.queryOptions({
			q,
			page,
			pageSize: 30,
			sort: "lastActivity",
			dir: "desc",
		}),
		enabled: enabled && source === "contact",
	});
	const others = useQuery({
		...trpc.google.recipientSuggestions.queryOptions({
			q,
			limit: 30,
			source,
			excludeContacts,
		}),
		enabled: enabled && source !== "contact",
	});
	const query = source === "contact" ? contacts : others;
	const entries: ComposeContact[] =
		source === "contact"
			? (contacts.data?.rows ?? []).flatMap((entry) =>
					entry.email
						? [
								{
									email: entry.email,
									name: contactDisplayName(entry) || null,
									company: entry.company?.name,
									owner: entry.owner?.name,
									title: entry.title,
								},
							]
						: [],
				)
			: (others.data ?? []);
	return {
		entries,
		pending: query.isPending,
		fetching: query.isFetching,
		error: query.isError,
		retry: () => void query.refetch(),
		pages:
			source === "contact"
				? Math.max(1, Math.ceil((contacts.data?.total ?? 0) / 30))
				: 1,
	};
}

function ContactQueryState({
	pending,
	error,
	retry,
	empty,
}: {
	pending: boolean;
	error: boolean;
	retry: () => void;
	empty: boolean;
}) {
	const { language } = useLanguage();
	if (pending)
		return (
			<div className="p-4" role="status">
				<Spinner />
			</div>
		);
	if (error)
		return (
			<div className="flex flex-col gap-2 p-4" role="alert">
				<p>
					{localizeUiText(
						language,
						"联系人加载失败",
						"Could not load contacts",
					)}
				</p>
				<Button type="button" variant="outline" size="sm" onClick={retry}>
					{localizeUiText(language, "重试", "Retry")}
				</Button>
			</div>
		);
	if (empty)
		return (
			<p className="p-4" role="status">
				{localizeUiText(language, "没有匹配的联系人", "No matching contacts")}
			</p>
		);
	return null;
}

export function ComposeContactSidebar({
	open,
	onOpenChange,
	targetLabel,
	selected,
	disabled,
	onAdd,
	onPicker,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	targetLabel: string;
	selected: readonly MailRecipient[];
	disabled: boolean;
	onAdd: (contact: MailRecipient) => boolean;
	onPicker: () => void;
}) {
	const { language } = useLanguage();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const id = useId();
	const skipId = useId();
	const [source, setSource] = useState<ContactSource>("contact");
	const [page, setPage] = useState(1);
	const [tab, setTab] = useState("recent");
	const [detail, setDetail] = useState<ComposeContact | null>(null);
	const [pending, setPending] = useState<ComposeContact | null>(null);
	const [skipConfirmation, setSkipConfirmation] = useState(false);
	const query = useComposeContacts(source, "", page, open, true);
	const selectedEmails = new Set(
		selected.map((entry) => entry.email.toLowerCase()),
	);
	function add(entry: ComposeContact) {
		if (!onAdd(entry)) return;
		setPending(null);
		setDetail(entry);
		setTab("details");
	}
	return (
		<aside
			data-slot="mail-compose-contacts"
			data-open={open}
			aria-label={text("写信联系人", "Compose contacts")}
		>
			<Button
				type="button"
				data-slot="mail-compose-contact-toggle"
				variant="outline"
				size="icon-sm"
				aria-label={
					open
						? text("收起联系人侧栏", "Collapse contacts sidebar")
						: text("展开联系人侧栏", "Expand contacts sidebar")
				}
				aria-expanded={open}
				aria-controls={id}
				onClick={() => onOpenChange(!open)}
			>
				{open ? <ChevronRight /> : <ChevronLeft />}
			</Button>
			{open ? (
				<div id={id} data-slot="mail-compose-contact-panel">
					<div data-slot="mail-compose-contact-heading">
						<Tabs value={tab} onValueChange={setTab}>
							<TabsList
								variant="line"
								aria-label={text("联系人视图", "Contact view")}
							>
								{detail ? (
									<TabsTrigger value="details">
										{text("联系人资料", "Contact details")}
									</TabsTrigger>
								) : null}
								<TabsTrigger value="recent">
									{text("最近联系人", "Recent contacts")}
								</TabsTrigger>
							</TabsList>
						</Tabs>
						<Button
							type="button"
							variant="ghost"
							size="icon-sm"
							onClick={onPicker}
							disabled={disabled}
							aria-label={text("搜索联系人", "Search contacts")}
						>
							<Search />
						</Button>
						<Button
							type="button"
							data-slot="mail-compose-contact-close"
							variant="ghost"
							size="icon-sm"
							onClick={() => onOpenChange(false)}
							aria-label={text("关闭联系人侧栏", "Close contacts sidebar")}
						>
							<X />
						</Button>
					</div>
					{tab === "details" && detail ? (
						<div data-slot="mail-compose-contact-details">
							<UserRound />
							<h3>{detail.name || detail.email}</h3>
							<p>{detail.email}</p>
							<dl>
								<dt>{text("客户", "Customer")}</dt>
								<dd>{detail.company || "—"}</dd>
								<dt>{text("职位", "Job title")}</dt>
								<dd>{detail.title || "—"}</dd>
								<dt>{text("负责人", "Owner")}</dt>
								<dd>{detail.owner || "—"}</dd>
							</dl>
							<Button
								type="button"
								variant="outline"
								onClick={() => setTab("recent")}
							>
								{text("返回最近联系人", "Back to recent contacts")}
							</Button>
						</div>
					) : (
						<>
							<Tabs
								value={source}
								onValueChange={(value) => {
									setSource(value === "history" ? "history" : "contact");
									setPage(1);
								}}
							>
								<TabsList
									variant="line"
									aria-label={text("联系人来源", "Contact source")}
								>
									<TabsTrigger value="contact">
										{text("客户联系人", "Customer contacts")}
									</TabsTrigger>
									<TabsTrigger value="history">
										{text("其他", "Other")}
									</TabsTrigger>
								</TabsList>
							</Tabs>
							<div data-slot="mail-compose-contact-list">
								<ContactQueryState
									{...query}
									empty={query.entries.length === 0}
								/>
								{!query.pending && !query.error
									? query.entries.map((entry) => (
											<button
												type="button"
												key={entry.email}
												data-slot="mail-compose-contact-row"
												title={
													entry.name
														? `${entry.name} <${entry.email}>`
														: entry.email
												}
												disabled={
													disabled ||
													selectedEmails.has(entry.email.toLowerCase())
												}
												onClick={() =>
													skipConfirmation ? add(entry) : setPending(entry)
												}
											>
												<UserRound />
												<span>{entry.email}</span>
												{selectedEmails.has(entry.email.toLowerCase()) ? (
													<small>{text("已选", "Selected")}</small>
												) : null}
											</button>
										))
									: null}
							</div>
							{query.pages > 1 ? (
								<div data-slot="mail-compose-contact-pagination">
									<Button
										type="button"
										variant="ghost"
										size="icon-sm"
										disabled={page === 1 || query.fetching}
										onClick={() => setPage(page - 1)}
										aria-label={text("上一页", "Previous page")}
									>
										<ChevronLeft />
									</Button>
									<span>
										{page} / {query.pages}
									</span>
									<Button
										type="button"
										variant="ghost"
										size="icon-sm"
										disabled={page >= query.pages || query.fetching}
										onClick={() => setPage(page + 1)}
										aria-label={text("下一页", "Next page")}
									>
										<ChevronRight />
									</Button>
								</div>
							) : null}
						</>
					)}
					<p data-slot="mail-compose-contact-target">
						{text("添加到：", "Add to: ")}
						{targetLabel}
					</p>
				</div>
			) : null}
			<AlertDialog
				open={pending !== null}
				onOpenChange={(value) => {
					if (!value) setPending(null);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{text("添加联系人", "Add contact")}
						</AlertDialogTitle>
						<AlertDialogDescription>
							{pending?.email}
							<br />
							{text("添加到：", "Add to: ")}
							{targetLabel}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<label htmlFor={skipId} className="flex items-center gap-2">
						<Checkbox
							id={skipId}
							checked={skipConfirmation}
							onCheckedChange={(checked) =>
								setSkipConfirmation(checked === true)
							}
						/>
						{text("本次写信不再提示", "Do not ask again for this message")}
					</label>
					<AlertDialogFooter>
						<AlertDialogCancel>{text("取消", "Cancel")}</AlertDialogCancel>
						<AlertDialogAction
							disabled={disabled}
							onClick={(event) => {
								event.preventDefault();
								if (pending) add(pending);
							}}
						>
							{text("添加", "Add")}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</aside>
	);
}

export function ComposeContactPicker({
	targetLabel,
	initial,
	recipientLimit,
	disabled,
	onApply,
	onClose,
}: {
	targetLabel: string;
	initial: readonly MailRecipient[];
	recipientLimit: number;
	disabled: boolean;
	onApply: (entries: readonly MailRecipient[]) => boolean;
	onClose: () => void;
}) {
	const { language } = useLanguage();
	const selectionId = useId();
	const text = (zh: string, en: string) => localizeUiText(language, zh, en);
	const [source, setSource] = useState<
		"customer" | "lead" | "personal" | "team" | "user" | "history"
	>("customer");
	const [input, setInput] = useState("");
	const [q, setQ] = useState("");
	const [page, setPage] = useState(1);
	const [selected, setSelected] = useState(() => uniqueMailRecipients(initial));
	const [filters, setFilters] = useState<MailFilters>({});
	const [appliedFilters, setAppliedFilters] = useState<MailFilters>({});
	const [group, setGroup] = useState("all");
	const [appliedGroup, setAppliedGroup] = useState("all");
	const [editing, setEditing] = useState<AddressBookRow | "new" | null>(null);
	const [removing, setRemoving] = useState<AddressBookRow | null>(null);
	const trpc = useTRPC();
	const isCustomer = source === "customer" || source === "lead";
	const isBook = source === "personal" || source === "team";
	const directory = useQuery({
		...trpc.mailContacts.list.queryOptions({
			source: source === "user" || source === "history" ? "customer" : source,
			q,
			page,
			group: appliedGroup,
			filters: appliedFilters,
		}),
		enabled: isCustomer || isBook,
	});
	const suggestions = useComposeContacts(
		source === "user" ? "user" : "history",
		q,
		page,
		!isCustomer && !isBook,
	);
	const query =
		isCustomer || isBook
			? {
					entries: directory.data?.rows ?? [],
					pending: directory.isPending,
					fetching: directory.isFetching,
					error: directory.isError,
					retry: () => void directory.refetch(),
					pages: Math.max(1, Math.ceil((directory.data?.total ?? 0) / 30)),
				}
			: suggestions;
	const remove = useMutation(
		trpc.mailContacts.remove.mutationOptions({
			onSuccess: () => {
				setRemoving(null);
				void directory.refetch();
			},
		}),
	);
	const canManage =
		isBook && (source === "personal" || directory.data?.canManageTeam === true);
	const entries = uniqueMailRecipients(query.entries);
	const selectedEmails = new Set(
		selected.map((entry) => entry.email.toLowerCase()),
	);
	const allSelected =
		entries.length > 0 &&
		entries.every((entry) => selectedEmails.has(entry.email));
	function search() {
		setQ(input.trim());
		setAppliedFilters(filters);
		setAppliedGroup(group);
		setPage(1);
	}
	return (
		<Sheet
			open
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
		>
			<SheetContent
				size="mail-contacts"
				data-slot="mail-contact-picker"
				closeLabel={text("关闭选人器", "Close contact picker")}
			>
				<SheetHeader>
					<SheetTitle>
						{text("选择联系人", "Choose contacts")} · {targetLabel}
					</SheetTitle>
					<SheetDescription>
						{text(
							"勾选后保存，取消不会改变收件人。",
							"Save to apply your selection. Cancel leaves recipients unchanged.",
						)}
					</SheetDescription>
				</SheetHeader>
				<Tabs
					value={source}
					onValueChange={(value) => {
						setSource(value as typeof source);
						setInput("");
						setQ("");
						setGroup("all");
						setAppliedGroup("all");
						setEditing(null);
						setPage(1);
					}}
				>
					<TabsList
						variant="line"
						aria-label={text("联系人来源", "Contact source")}
					>
						<TabsTrigger value="customer">
							{text("客户联系人", "Customer contacts")}
						</TabsTrigger>
						<TabsTrigger value="lead">
							{text("线索联系人", "Lead contacts")}
						</TabsTrigger>
						<TabsTrigger value="user">
							{text("企业同事", "Colleagues")}
						</TabsTrigger>
						<TabsTrigger value="personal">
							{text("个人通讯录", "Personal address book")}
						</TabsTrigger>
						<TabsTrigger value="team">
							{text("企业通讯录", "Company address book")}
						</TabsTrigger>
						<TabsTrigger value="history">
							{text("最近往来", "Recent correspondents")}
						</TabsTrigger>
					</TabsList>
				</Tabs>
				<div data-slot="mail-contact-filter-scroll">
					{isCustomer ? (
						<MailContactFilters
							value={filters}
							onChange={setFilters}
							search={
								<Input
									aria-label={text("搜索联系人", "Search contacts")}
									placeholder={
										isCustomer
											? text(
													"客户名称/编号/联系人名称/邮箱/社交账号",
													"Customer / number / contact / email / social",
												)
											: text("昵称／邮箱", "Nickname / email")
									}
									value={input}
									maxLength={120}
									onChange={(e) => setInput(e.target.value)}
									onKeyDown={(e) => {
										if (e.key === "Enter" && !e.nativeEvent.isComposing) {
											e.preventDefault();
											search();
										}
									}}
								/>
							}
						/>
					) : (
						<div data-slot="mail-contact-search">
							<Input
								aria-label={text("搜索联系人", "Search contacts")}
								placeholder={
									isCustomer
										? text(
												"客户名称/编号/联系人名称/邮箱/社交账号",
												"Customer / number / contact / email / social",
											)
										: text("昵称／邮箱", "Nickname / email")
								}
								value={input}
								maxLength={120}
								onChange={(e) => setInput(e.target.value)}
								onKeyDown={(e) => {
									if (e.key === "Enter" && !e.nativeEvent.isComposing) {
										e.preventDefault();
										search();
									}
								}}
							/>
						</div>
					)}
					{isBook ? (
						<div data-slot="mail-address-filters">
							<ContactFilterSelect
								label={text("分组", "Group")}
								value={group}
								onChange={setGroup}
								options={[
									{ value: "all", label: text("全部分组", "All groups") },
									{ value: "ungrouped", label: text("未分组", "Ungrouped") },
									...(directory.data?.groups ?? [])
										.filter(Boolean)
										.map((name) => ({ value: name, label: name })),
								]}
							/>
							<p>{text("邮箱是否为空：否", "Empty email: No")}</p>
							{canManage ? (
								<Button
									type="button"
									variant="outline"
									disabled={disabled}
									onClick={() => setEditing("new")}
								>
									{text("新增通讯录联系人", "New address book contact")}
								</Button>
							) : null}
						</div>
					) : null}
					{editing && isBook ? (
						<MailAddressBookEditor
							key={editing === "new" ? source : editing.id}
							scope={source === "personal" ? "PERSONAL" : "TEAM"}
							initial={editing === "new" ? undefined : editing}
							onSaved={() => {
								setEditing(null);
								void directory.refetch();
							}}
							onCancel={() => setEditing(null)}
						/>
					) : null}
					<div data-slot="mail-contact-filter-actions">
						<Button
							type="button"
							variant="outline"
							onClick={() => {
								setInput("");
								setQ("");
								setFilters({});
								setAppliedFilters({});
								setGroup("all");
								setAppliedGroup("all");
								setPage(1);
							}}
						>
							{text("重置", "Reset")}
						</Button>
						<Button type="button" onClick={search}>
							{text("筛选", "Filter")}
						</Button>
					</div>
				</div>
				<div data-slot="mail-contact-picker-columns">
					<section
						data-slot="mail-contact-results"
						aria-label={text("联系人搜索结果", "Contact search results")}
					>
						<p data-slot="mail-contact-results-count">
							{text("联系人", "Contacts")} (
							{isCustomer || isBook
								? (directory.data?.total ?? 0)
								: entries.length}
							)
						</p>
						<label
							data-slot="mail-contact-select-all"
							htmlFor={`${selectionId}-all`}
						>
							<Checkbox
								id={`${selectionId}-all`}
								checked={allSelected}
								disabled={disabled || !entries.length || query.fetching}
								onCheckedChange={(checked) =>
									setSelected((current) =>
										checked === true
											? uniqueMailRecipients([...current, ...entries])
											: current.filter(
													(entry) =>
														!entries.some((row) => row.email === entry.email),
												),
									)
								}
							/>
							{text("全选当前页", "Select current page")}
						</label>
						{isCustomer ? (
							<Button
								type="button"
								variant="link"
								size="sm"
								disabled={query.fetching || !entries.length}
								onClick={() =>
									setSelected((current) =>
										uniqueMailRecipients([...current, ...entries.slice(0, 30)]),
									)
								}
							>
								{text("选取当前页前 30 个邮箱", "Select first 30 on this page")}
							</Button>
						) : null}
						<div data-slot="mail-contact-result-list">
							<ContactQueryState {...query} empty={entries.length === 0} />
							{directory.isError && (isCustomer || isBook) ? (
								<p role="alert">{directory.error.message}</p>
							) : null}
							{!query.pending && !query.error
								? entries.map((entry) => (
										<div key={entry.email} data-slot="mail-address-result">
											<label
												htmlFor={`${selectionId}-${entry.email}`}
												data-slot="mail-contact-result-row"
											>
												<Checkbox
													id={`${selectionId}-${entry.email}`}
													aria-label={`${entry.name || entry.email} <${entry.email}>`}
													checked={selectedEmails.has(entry.email)}
													disabled={disabled}
													onCheckedChange={(checked) =>
														setSelected((current) =>
															checked === true
																? uniqueMailRecipients([...current, entry])
																: current.filter(
																		(item) => item.email !== entry.email,
																	),
														)
													}
												/>
												<span>
													<strong>
														{entry.name
															? `${entry.name}<${entry.email}>`
															: entry.email}
													</strong>
													<span>
														{directory.data?.rows.find(
															(row) => row.email.toLowerCase() === entry.email,
														)?.company ||
															directory.data?.rows.find(
																(row) =>
																	row.email.toLowerCase() === entry.email,
															)?.groupName ||
															(isBook ? text("未分组", "Ungrouped") : "")}
													</span>
												</span>
											</label>
											{canManage ? (
												<div data-slot="mail-address-row-actions">
													<Button
														type="button"
														variant="ghost"
														size="sm"
														disabled={disabled}
														aria-label={`${text("编辑", "Edit")} ${entry.email}`}
														onClick={() => {
															const row = directory.data?.rows.find(
																(row) =>
																	row.email.toLowerCase() === entry.email,
															);
															if (row) setEditing(row);
														}}
													>
														{text("编辑", "Edit")}
													</Button>
													<Button
														type="button"
														variant="ghost"
														size="sm"
														disabled={disabled}
														aria-label={`${text("移除通讯录联系人", "Remove address book contact")} ${entry.email}`}
														onClick={() => {
															const row = directory.data?.rows.find(
																(row) =>
																	row.email.toLowerCase() === entry.email,
															);
															if (row) setRemoving(row);
														}}
													>
														{text("移除", "Remove")}
													</Button>
												</div>
											) : null}
										</div>
									))
								: null}
						</div>
						<div data-slot="mail-compose-contact-pagination">
							<Button
								type="button"
								variant="ghost"
								size="icon-sm"
								disabled={page === 1 || query.fetching}
								onClick={() => setPage(page - 1)}
								aria-label={text("上一页", "Previous page")}
							>
								<ChevronLeft />
							</Button>
							<span>
								{page} / {query.pages}
							</span>
							<Button
								type="button"
								variant="ghost"
								size="icon-sm"
								disabled={page >= query.pages || query.fetching}
								onClick={() => setPage(page + 1)}
								aria-label={text("下一页", "Next page")}
							>
								<ChevronRight />
							</Button>
						</div>
					</section>
					<section
						data-slot="mail-contact-selected"
						aria-label={text("已选联系人", "Selected contacts")}
					>
						<div data-slot="mail-contact-selected-heading">
							<span>
								{text("已选联系人", "Selected contacts")} ({selected.length}/
								{recipientLimit})
							</span>
							<Button
								type="button"
								size="sm"
								variant="ghost"
								onClick={() => setSelected([])}
								disabled={disabled}
							>
								{text("清空选项", "Clear selection")}
							</Button>
						</div>
						<div data-slot="mail-contact-selected-list">
							{selected.map((entry) => (
								<div key={entry.email} data-slot="mail-contact-selected-row">
									<span title={entry.email}>
										{entry.name
											? `${entry.name} <${entry.email}>`
											: entry.email}
									</span>
									<Button
										type="button"
										size="icon-sm"
										variant="ghost"
										disabled={disabled}
										aria-label={`${text("移除", "Remove")} ${entry.email}`}
										onClick={() =>
											setSelected((current) =>
												current.filter((item) => item.email !== entry.email),
											)
										}
									>
										<X />
									</Button>
								</div>
							))}
						</div>
					</section>
				</div>
				{selected.length > recipientLimit ? (
					<p role="alert">
						{text(
							"收件人、抄送和密送合计最多 100 个地址。",
							"To, Cc, and Bcc can have up to 100 addresses combined.",
						)}
					</p>
				) : null}
				<AlertDialog
					open={removing !== null}
					onOpenChange={(open) => {
						if (!open) setRemoving(null);
					}}
				>
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>
								{text("移除通讯录联系人", "Remove address book contact")}
							</AlertDialogTitle>
							<AlertDialogDescription>{removing?.email}</AlertDialogDescription>
						</AlertDialogHeader>
						{remove.isError ? <p role="alert">{remove.error.message}</p> : null}
						<AlertDialogFooter>
							<AlertDialogCancel>{text("取消", "Cancel")}</AlertDialogCancel>
							<AlertDialogAction
								disabled={remove.isPending}
								onClick={(e) => {
									e.preventDefault();
									if (removing)
										remove.mutate({
											id: removing.id,
											version: removing.version,
										});
								}}
							>
								{text("移除", "Remove")}
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
				<SheetFooter>
					<Button type="button" variant="outline" onClick={onClose}>
						{text("取消", "Cancel")}
					</Button>
					<Button
						type="button"
						disabled={
							disabled ||
							selected.length > Math.max(recipientLimit, initial.length)
						}
						onClick={() => {
							if (onApply(selected)) onClose();
						}}
					>
						{text("保存", "Save")}
					</Button>
				</SheetFooter>
			</SheetContent>
		</Sheet>
	);
}

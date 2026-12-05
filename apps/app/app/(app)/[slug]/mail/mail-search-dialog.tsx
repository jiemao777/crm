"use client";

import { contactDisplayName } from "@crm/db/contact-display-name";
import { MAIL_SYSTEM_TAGS } from "@crm/db/mail-system-tags";
import { Button } from "@crm/ui/components/button";
import {
	Command,
	CommandEmpty,
	CommandInput,
	CommandItem,
	CommandList,
} from "@crm/ui/components/command";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@crm/ui/components/dialog";
import { FilterMultiSelect } from "@crm/ui/components/filter-multi-select";
import { Input } from "@crm/ui/components/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { RadioGroup, RadioGroupItem } from "@crm/ui/components/radio-group";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useQuery } from "@tanstack/react-query";
import { Filter } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import {
	emptyMailSearch,
	type MailSearchFields,
	type MailSearchTarget,
} from "@/lib/mail-search";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";
import "@crm/ui/mail-search-layout.css";

export type SearchFields = MailSearchFields;
export const emptySearch = emptyMailSearch;

export function MailSearchDialog({
	value,
	onApply,
	keyword = "",
	compact = false,
	currentFolder,
	folders = [],
	mailboxes = [],
	subordinate: initialSubordinate = false,
	subordinateId,
	departmentId,
	open: controlledOpen,
	onOpenChange,
}: {
	value: SearchFields;
	onApply: (
		value: SearchFields,
		folder?: string,
		keyword?: string,
		target?: MailSearchTarget,
	) => void;
	keyword?: string;
	compact?: boolean;
	currentFolder?: { value: string; label: string };
	folders?: { value: string; label: string }[];
	viewerId?: string;
	mailboxes?: { id: string; email: string }[];
	subordinate?: boolean;
	subordinateId?: string;
	departmentId?: string;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
}) {
	const [localOpen, setLocalOpen] = useState(false);
	const [subordinate, setSubordinate] = useState(initialSubordinate);
	const [owner, setOwner] = useState(subordinateId ?? "");
	const [department, setDepartment] = useState(departmentId ?? "");
	const open = controlledOpen ?? localOpen;
	function setOpen(next: boolean) {
		setLocalOpen(next);
		onOpenChange?.(next);
	}
	const [form, setForm] = useState({
		...value,
		addressMatch:
			!value.from && !value.to ? ("ANY" as const) : value.addressMatch,
		labelMatch: value.labelIds.length ? value.labelMatch : ("ANY" as const),
	});
	const [query, setQuery] = useState(keyword);
	const [folderMode, setFolderMode] = useState("all");
	const [folder, setFolder] = useState("all");
	const [customerOpen, setCustomerOpen] = useState(false);
	const [customerQuery, setCustomerQuery] = useState("");
	const [customerLabel, setCustomerLabel] = useState("");
	const { language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const id = useId();
	const companies = useQuery({
		...trpc.companies.options.queryOptions({ q: customerQuery.trim() }),
		enabled: open,
	});
	const contacts = useQuery({
		...trpc.contacts.list.queryOptions({
			company: form.mailCompanyId,
			pageSize: 100,
		}),
		enabled: open && !!form.mailCompanyId,
	});
	const organization = useQuery({
		...trpc.mailOrganization.list.queryOptions(),
		enabled: open && !subordinate,
		staleTime: 0,
		retry: false,
	});
	const members = useQuery({
		...trpc.mailSubordinates.members.queryOptions(),
		enabled: open && subordinate,
		staleTime: 0,
		retry: false,
	});
	const ownerAllowed =
		!owner || members.data?.members.some((member) => member.id === owner);
	const departmentAllowed =
		!department ||
		members.data?.departments.some((item) => item.id === department);
	const canSearchSubordinates =
		members.isSuccess &&
		!!members.data.members.length &&
		ownerAllowed &&
		departmentAllowed;
	const ownerScope = {
		subordinateId: owner || undefined,
		departmentId: department || undefined,
	};
	const subordinateAccounts = useQuery({
		...trpc.mailSubordinates.accounts.queryOptions(ownerScope),
		enabled: open && subordinate && !!canSearchSubordinates,
		staleTime: 0,
		retry: false,
	});
	const subordinateFolders = useQuery({
		...trpc.mailSubordinates.folders.queryOptions({
			...ownerScope,
			mailboxAccountIds: form.mailboxAccountIds,
		}),
		enabled: open && subordinate && !!canSearchSubordinates,
		staleTime: 0,
		retry: false,
	});
	const subordinateLabels = useQuery({
		...trpc.mailSubordinates.labels.queryOptions({
			...ownerScope,
			mailboxAccountIds: form.mailboxAccountIds,
		}),
		enabled: open && subordinate && !!canSearchSubordinates,
		staleTime: 0,
		retry: false,
	});
	const ownAccounts = useQuery({
		...trpc.mailAccounts.list.queryOptions(),
		enabled: open && !subordinate && initialSubordinate,
		retry: false,
	});
	const ownFolders = useQuery({
		...trpc.google.mailCounts.queryOptions({ scope: "mine" }),
		enabled: open && !subordinate && initialSubordinate,
		retry: false,
	});
	const labels = subordinate
		? canSearchSubordinates && !subordinateLabels.isError
			? (subordinateLabels.data ?? [])
			: []
		: organization.isError
			? []
			: (organization.data?.labels ?? []);
	const mailboxChoices = subordinate
		? canSearchSubordinates && !subordinateAccounts.isError
			? (subordinateAccounts.data ?? [])
			: []
		: initialSubordinate
			? (ownAccounts.data?.items.filter(
					(account) => account.canRead && account.enabled && account.owned,
				) ?? [])
			: mailboxes;
	const availableFolders = subordinate
		? [
				{ value: "inbox", label: txt("收件箱", "Inbox") },
				{ value: "sent", label: txt("已发送", "Sent") },
				...(canSearchSubordinates && !subordinateFolders.isError
					? (subordinateFolders.data ?? [])
					: []),
			]
		: initialSubordinate
			? (ownFolders.isError ? [] : (ownFolders.data ?? [])).map((item) => ({
					value:
						item.kind === "INBOX"
							? "inbox"
							: item.kind === "SENT"
								? "sent"
								: item.path,
					label:
						item.kind === "INBOX"
							? txt("收件箱", "Inbox")
							: item.kind === "SENT"
								? txt("已发送", "Sent")
								: item.path,
				}))
			: folders;
	const choices = availableFolders.filter(
		(item, index) =>
			item.value !== "drafts" &&
			item.value !== "pending" &&
			availableFolders.findIndex((other) => other.value === item.value) ===
				index,
	);
	const hasCurrent =
		!subordinate &&
		!initialSubordinate &&
		currentFolder &&
		!["drafts", "pending", "all"].includes(currentFolder.value);
	function patch<K extends keyof SearchFields>(key: K, next: SearchFields[K]) {
		setForm((current) => ({ ...current, [key]: next }));
	}
	function clear() {
		setForm({ ...emptySearch, addressMatch: "ANY", labelMatch: "ANY" });
		setQuery("");
		setFolderMode("all");
		setFolder("all");
		setOwner("");
		setDepartment("");
		setCustomerQuery("");
		setCustomerLabel("");
	}
	const subordinateError =
		subordinate &&
		(members.isError
			? members.error.message
			: members.isSuccess && !canSearchSubordinates
				? txt(
						"没有可查看的下属邮件，请联系管理员检查主管部门和邮件查看权限。",
						"No readable team mail. Check managed departments and mail permissions.",
					)
				: subordinateAccounts.error?.message ||
					subordinateFolders.error?.message ||
					subordinateLabels.error?.message);
	const blocked =
		subordinate &&
		(!canSearchSubordinates ||
			members.isFetching ||
			subordinateAccounts.isPending ||
			subordinateFolders.isPending ||
			subordinateLabels.isPending ||
			!!subordinateError);
	const multiLabels = (placeholder: string) => ({
		placeholder,
		search: txt("搜索", "Search"),
		empty: txt("暂无数据", "No data"),
		selected: txt("已选", "Selected"),
		clear: txt("清除", "Clear"),
		done: txt("确定", "Done"),
	});

	const row = (label: string, children: ReactNode) => (
		<div className="mail-search-row">
			<span className="mail-search-label">{label}</span>
			<div className="mail-search-control">{children}</div>
		</div>
	);
	function radio<K extends keyof SearchFields>(
		key: K,
		label: string,
		options: readonly (readonly [SearchFields[K], string])[],
		disabled = false,
	) {
		return (
			<SearchRadios
				label={label}
				value={String(form[key])}
				disabled={disabled}
				choices={options.map(([value, label]) => ({
					value: String(value),
					label,
				}))}
				onChange={(next) => {
					const found = options.find(([value]) => value === next);
					if (found) patch(key, found[0]);
				}}
			/>
		);
	}
	return (
		<Dialog
			open={open}
			onOpenChange={(next) => {
				if (next) {
					setSubordinate(initialSubordinate);
					setOwner(subordinateId ?? "");
					setDepartment(departmentId ?? "");
					setForm({
						...value,
						labelMatch: value.labelIds.length ? value.labelMatch : "ANY",
						addressMatch: !value.from && !value.to ? "ANY" : value.addressMatch,
					});
					setQuery(keyword);
					setFolderMode("all");
					setFolder("all");
				}
				setOpen(next);
			}}
		>
			<DialogTrigger asChild>
				<Button
					size={compact ? "icon-sm" : "sm"}
					variant={compact ? "ghost" : "outline"}
					aria-label={txt("邮件高级搜索", "Advanced mail search")}
					title={txt("邮件高级搜索", "Advanced mail search")}
				>
					{compact ? <Filter /> : txt("高级搜索", "Advanced search")}
				</Button>
			</DialogTrigger>
			<DialogContent
				className="mail-search-dialog"
				aria-describedby={`${id}-description`}
			>
				<DialogHeader>
					<DialogTitle>
						{subordinate
							? txt("下属邮件高级搜索", "Advanced team mail search")
							: txt("邮件高级搜索", "Advanced mail search")}
					</DialogTitle>
					<DialogDescription id={`${id}-description`} className="sr-only">
						{txt("选择条件筛选邮件", "Filter mail using the selected criteria")}
					</DialogDescription>
				</DialogHeader>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						if (blocked || (folderMode === "specified" && folder === "all"))
							return;
						onApply(
							form,
							folderMode === "current"
								? currentFolder?.value
								: folderMode === "specified"
									? folder
									: "all",
							query,
							{
								scope: subordinate ? "subordinates" : "mail",
								subordinateId: owner || undefined,
								departmentId: department || undefined,
							},
						);
						setOpen(false);
					}}
				>
					<div className="mail-search-fields">
						{row(
							txt("搜索范围", "Search scope"),
							<SearchRadios
								label={txt("搜索范围", "Search scope")}
								value={subordinate ? "subordinates" : "mail"}
								choices={[
									{ value: "mail", label: txt("邮件", "Mail") },
									{
										value: "subordinates",
										label: txt("下属邮件", "Team mail"),
									},
								]}
								onChange={(next) => {
									clear();
									setSubordinate(next === "subordinates");
								}}
							/>,
						)}
						{subordinate &&
							row(
								txt("下属", "Member"),
								<SearchSelect
									label={txt("下属", "Member")}
									value={
										department ? `department:${department}` : owner || "all"
									}
									disabled={
										members.isPending ||
										members.isError ||
										!members.data?.members.length
									}
									choices={[
										{ value: "all", label: txt("不限", "Any") },
										...(department
											? [
													{
														value: `department:${department}`,
														label:
															members.data?.departments.find(
																(item) => item.id === department,
															)?.name ?? txt("已选部门", "Selected department"),
													},
												]
											: []),
										...(!members.isError
											? (members.data?.members ?? [])
											: []
										).map((member) => ({
											value: member.id,
											label: `${member.name || member.email}${member.name ? ` (${member.email})` : ""}`,
										})),
									]}
									onChange={(next) => {
										setOwner(next === "all" ? "" : next);
										setDepartment("");
										setForm((current) => ({
											...current,
											mailboxAccountIds: [],
											labelIds: [],
										}));
										setFolder("all");
										setFolderMode("all");
									}}
								/>,
							)}
						{subordinateError ? <p role="alert">{subordinateError}</p> : null}
						{row(
							txt("关键字", "Keyword"),
							<div className="mail-search-inline">
								<SearchSelect
									label={txt("关键字范围", "Keyword field")}
									value={form.keywordField}
									choices={[
										{ value: "all", label: txt("全部", "All") },
										{ value: "subject", label: txt("主题", "Subject") },
										{ value: "body", label: txt("正文", "Body") },
										{
											value: "attachment",
											label: txt("附件名", "Attachment name"),
										},
									]}
									onChange={(next) => {
										if (
											next === "all" ||
											next === "subject" ||
											next === "body" ||
											next === "attachment"
										)
											patch("keywordField", next);
									}}
								/>
								<Input
									value={query}
									maxLength={200}
									onChange={(event) => setQuery(event.target.value)}
									aria-label={txt("关键字", "Keyword")}
									placeholder={txt(
										"请输入邮件主题/正文/附件名",
										"Subject, body or attachment name",
									)}
								/>
							</div>,
						)}
						{row(
							txt("绑定邮箱", "Mailbox"),
							subordinate ? (
								<SearchSelect
									label={txt("绑定邮箱", "Mailbox")}
									value={form.mailboxAccountIds[0] ?? "all"}
									disabled={
										!canSearchSubordinates ||
										subordinateAccounts.isPending ||
										subordinateAccounts.isError
									}
									choices={[
										{ value: "all", label: txt("不限", "Any") },
										...mailboxChoices.map((box) => ({
											value: box.id,
											label: box.email,
										})),
									]}
									onChange={(next) => {
										setForm((current) => ({
											...current,
											mailboxAccountIds: next === "all" ? [] : [next],
											labelIds: [],
										}));
										setFolder("all");
										setFolderMode("all");
									}}
								/>
							) : (
								<FilterMultiSelect
									selectedLabels
									maximum={20}
									options={mailboxChoices.map((box) => ({
										value: box.id,
										label: box.email,
									}))}
									value={form.mailboxAccountIds}
									onChange={(next) => {
										setForm((current) => ({
											...current,
											mailboxAccountIds: next,
											...(subordinate ? { labelIds: [] } : {}),
										}));
										if (subordinate) {
											setFolder("all");
											setFolderMode("all");
										}
									}}
									labels={multiLabels(
										txt("所有绑定邮箱", "All readable mailboxes"),
									)}
								/>
							),
						)}
						{row(
							txt("客户", "Customer"),
							<Popover open={customerOpen} onOpenChange={setCustomerOpen}>
								<PopoverTrigger asChild>
									<Button
										type="button"
										variant="outline"
										className="w-full justify-start"
										aria-label={txt("客户", "Customer")}
									>
										{form.mailCompanyId
											? companies.data?.find(
													(company) => company.id === form.mailCompanyId,
												)?.name ||
												customerLabel ||
												txt("已选客户", "Selected customer")
											: txt(
													"请输入客户名称/编号/邮箱/联系人昵称",
													"Customer name, number or email",
												)}
									</Button>
								</PopoverTrigger>
								<PopoverContent align="start">
									<Command shouldFilter={false}>
										<CommandInput
											value={customerQuery}
											onValueChange={setCustomerQuery}
											placeholder={txt("搜索客户", "Search customers")}
										/>
										<CommandList>
											<CommandEmpty>
												{companies.isError
													? companies.error.message
													: txt("暂无数据", "No data")}
											</CommandEmpty>
											<CommandItem
												value="all"
												onSelect={() => {
													setForm((current) => ({
														...current,
														mailCompanyId: "",
														mailContactId: "",
													}));
													setCustomerOpen(false);
												}}
											>
												{txt("不限", "Any")}
											</CommandItem>
											{companies.data?.map((company) => (
												<CommandItem
													key={company.id}
													value={company.id}
													onSelect={() => {
														setForm((current) => ({
															...current,
															mailCompanyId: company.id,
															mailContactId: "",
														}));
														setCustomerLabel(company.name);
														setCustomerOpen(false);
													}}
												>
													{company.name}
												</CommandItem>
											))}
										</CommandList>
									</Command>
								</PopoverContent>
							</Popover>,
						)}
						{row(
							txt("客户联系人", "Customer contact"),
							<SearchSelect
								label={txt("客户联系人", "Customer contact")}
								value={form.mailContactId || "all"}
								disabled={
									!form.mailCompanyId || contacts.isPending || contacts.isError
								}
								choices={[
									{
										value: "all",
										label: txt("请选择客户联系人", "Select customer contact"),
									},
									...(contacts.data?.rows ?? []).map((contact) => ({
										value: contact.id,
										label: [contactDisplayName(contact), contact.email]
											.filter(Boolean)
											.join(" · "),
									})),
								]}
								onChange={(next) =>
									patch("mailContactId", next === "all" ? "" : next)
								}
							/>,
						)}
						{row(
							txt("收发件人", "Sender / recipient"),
							<>
								<SearchRadios
									label={txt("收发件人条件", "Address matching")}
									value={form.addressMatch}
									choices={[
										{
											value: "ANY",
											label: txt("发件人或收件人", "Sender or recipient"),
										},
										{
											value: "ALL",
											label: txt("发件人和收件人", "Sender and recipient"),
										},
									]}
									onChange={(next) => {
										if (next === "ANY" || next === "ALL")
											setForm((current) => ({
												...current,
												addressMatch: next,
												address:
													next === "ANY"
														? current.address || current.from || current.to
														: "",
												from: next === "ANY" ? "" : current.from,
												to: next === "ANY" ? "" : current.to,
											}));
									}}
								/>
								{form.addressMatch === "ANY" ? (
									<Input
										value={form.address}
										onChange={(event) => patch("address", event.target.value)}
										aria-label={txt("发件人或收件人", "Sender or recipient")}
										placeholder={txt(
											"请填写发件人或收件人",
											"Sender or recipient",
										)}
									/>
								) : (
									<div className="mail-search-inline">
										<Input
											value={form.to}
											onChange={(event) => patch("to", event.target.value)}
											aria-label={txt("收件人", "Recipient")}
											placeholder={txt("请填写收件人", "Recipient")}
										/>
										<Input
											value={form.from}
											onChange={(event) => patch("from", event.target.value)}
											aria-label={txt("发件人", "Sender")}
											placeholder={txt("请填写发件人", "Sender")}
										/>
									</div>
								)}
							</>,
						)}
						{row(
							txt("邮件标签", "Mail labels"),
							<>
								<SearchRadios
									label={txt("邮件标签匹配", "Label matching")}
									value={form.labelMatch}
									choices={[
										{
											value: "ANY",
											label: txt("包含任一标签", "Any selected label"),
										},
										{
											value: "ALL",
											label: txt("包含全部标签", "All selected labels"),
										},
									]}
									onChange={(next) => {
										if (next === "ANY" || next === "ALL")
											setForm((current) => ({
												...current,
												labelMatch: next,
											}));
									}}
								/>
								<FilterMultiSelect
									selectedLabels
									maximum={20}
									options={labels.map((label) => ({
										value: label.id,
										label: label.name,
									}))}
									value={form.labelIds}
									onChange={(next) => patch("labelIds", next)}
									labels={multiLabels(txt("请选择标签", "Select labels"))}
								/>
								{!subordinate && organization.isError ? (
									<p role="alert">{organization.error.message}</p>
								) : null}
							</>,
						)}
						{row(
							txt("时间", "Date"),
							<div className="mail-search-inline">
								<Input
									type="date"
									value={form.after}
									max={form.before || undefined}
									onChange={(event) => patch("after", event.target.value)}
									aria-label={txt("开始时间", "From date")}
								/>
								<span>—</span>
								<Input
									type="date"
									value={form.before}
									min={form.after || undefined}
									onChange={(event) => patch("before", event.target.value)}
									aria-label={txt("结束时间", "Through date")}
								/>
							</div>,
						)}
						{row(
							txt("文件夹", "Folder"),
							<>
								<SearchRadios
									label={txt("文件夹范围", "Folder scope")}
									value={folderMode}
									choices={[
										{ value: "all", label: txt("全部", "All") },
										...(!subordinate
											? [
													{
														value: "current",
														label: txt("当前文件夹", "Current folder"),
														disabled: !hasCurrent,
													},
												]
											: []),
										{
											value: "specified",
											label: txt("指定文件夹", "Specified folder"),
										},
									]}
									onChange={setFolderMode}
								/>
								{folderMode === "specified" ? (
									<SearchSelect
										label={txt("指定文件夹", "Specified folder")}
										value={folder}
										choices={[
											{
												value: "all",
												label: txt("请选择文件夹", "Select folder"),
											},
											...choices,
										]}
										onChange={setFolder}
									/>
								) : null}
							</>,
						)}
						{row(
							txt("附件", "Attachments"),
							radio("attachmentFilter", txt("附件", "Attachments"), [
								["all", txt("不限", "Any")],
								["has", txt("含附件", "With attachments")],
								["none", txt("不含附件", "Without attachments")],
							]),
						)}
						{row(
							txt("打钉", "Pinned"),
							radio("pinState", txt("打钉", "Pinned"), [
								["all", txt("不限", "Any")],
								["pinned", txt("有", "Yes")],
								["unpinned", txt("无", "No")],
							]),
						)}
						{row(
							txt("收发类型", "Direction"),
							<SearchRadios
								label={txt("收发类型", "Direction")}
								value={form.mailDirection}
								choices={[
									{ value: "all", label: txt("不限", "Any") },
									{ value: "received", label: txt("收取的", "Received") },
									{ value: "sent", label: txt("发送的", "Sent") },
								]}
								onChange={(next) => {
									if (next === "all" || next === "received" || next === "sent")
										setForm((current) => ({
											...current,
											mailDirection: next,
											readState:
												next === "received" ? current.readState : "all",
											replyState:
												next === "received" ? current.replyState : "all",
											sendState:
												next === "received" ? "all" : current.sendState,
										}));
								}}
							/>,
						)}
						{!subordinate &&
							row(
								txt("阅读情况", "Read status"),
								radio(
									"readState",
									txt("阅读情况", "Read status"),
									[
										["all", txt("不限", "Any")],
										["unread", txt("未读", "Unread")],
										["read", txt("已读", "Read")],
									],
									form.mailDirection !== "received",
								),
							)}
						{row(
							txt("回复情况", "Reply status"),
							radio(
								"replyState",
								txt("回复情况", "Reply status"),
								[
									["all", txt("不限", "Any")],
									["replied", txt("我方已回复", "Replied")],
									["unreplied", txt("我方未回复", "Unreplied")],
								],
								form.mailDirection !== "received",
							),
						)}
						{row(
							txt("发送情况", "Send status"),
							radio(
								"sendState",
								txt("发送情况", "Send status"),
								[
									["all", txt("不限", "Any")],
									["failed", txt("发送失败", "Failed")],
									["succeeded", txt("发送成功", "Succeeded")],
								],
								form.mailDirection === "received",
							),
						)}
						<details
							open={
								!!form.companySearch ||
								!!form.attachment ||
								form.starState !== "all" ||
								form.systemTagIds.length > 0
							}
						>
							<summary className="cursor-pointer text-muted-foreground">
								{txt("更多条件", "More filters")}
							</summary>
							{row(
								txt("客户关键字", "Customer keyword"),
								<Input
									value={form.companySearch}
									onChange={(event) =>
										patch("companySearch", event.target.value)
									}
									aria-label={txt("客户关键字", "Customer keyword")}
								/>,
							)}
							{row(
								txt("附件名称", "Attachment name"),
								<Input
									value={form.attachment}
									onChange={(event) => patch("attachment", event.target.value)}
									aria-label={txt("附件名称", "Attachment name")}
								/>,
							)}
							{row(
								txt("星标", "Starred"),
								radio("starState", txt("星标", "Starred"), [
									["all", txt("不限", "Any")],
									["starred", txt("有", "Yes")],
									["unstarred", txt("无", "No")],
								]),
							)}
							{!subordinate &&
								row(
									txt("系统标签", "System tags"),
									<>
										{radio(
											"systemTagMatch",
											txt("系统标签匹配", "System tag matching"),
											[
												["ANY", txt("包含任一标签", "Any")],
												["ALL", txt("包含全部标签", "All")],
											],
										)}
										<FilterMultiSelect
											options={MAIL_SYSTEM_TAGS.map((tag) => ({
												value: tag.id,
												label: tag.name,
											}))}
											value={form.systemTagIds}
											onChange={(next) => patch("systemTagIds", next)}
											labels={multiLabels(
												txt("请选择系统标签", "Select system tags"),
											)}
										/>
									</>,
								)}
						</details>
					</div>
					<div className="mail-search-footer">
						<Button type="button" variant="outline" onClick={clear}>
							{txt("清空", "Clear")}
						</Button>
						<Button
							type="submit"
							disabled={
								blocked || (folderMode === "specified" && folder === "all")
							}
						>
							{txt("筛选", "Apply")}
						</Button>
					</div>
				</form>
			</DialogContent>
		</Dialog>
	);
}

function SearchSelect({
	label,
	value,
	choices,
	onChange,
	disabled = false,
}: {
	label: string;
	value: string;
	choices: { value: string; label: string }[];
	onChange: (value: string) => void;
	disabled?: boolean;
}) {
	return (
		<Select value={value} onValueChange={onChange} disabled={disabled}>
			<SelectTrigger aria-label={label}>
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				{choices.map((choice) => (
					<SelectItem key={choice.value} value={choice.value}>
						{choice.label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}
function SearchRadios({
	label,
	value,
	choices,
	onChange,
	disabled = false,
}: {
	label: string;
	value: string;
	choices: { value: string; label: string; disabled?: boolean }[];
	onChange: (value: string) => void;
	disabled?: boolean;
}) {
	const id = useId();
	return (
		<RadioGroup
			aria-label={label}
			className="mail-search-radios"
			value={value}
			onValueChange={onChange}
			disabled={disabled}
		>
			{choices.map((choice) => (
				<label
					key={choice.value}
					htmlFor={`${id}-${choice.value}`}
					data-disabled={disabled || choice.disabled || undefined}
				>
					<RadioGroupItem
						id={`${id}-${choice.value}`}
						value={choice.value}
						disabled={disabled || choice.disabled}
					/>
					{choice.label}
				</label>
			))}
		</RadioGroup>
	);
}

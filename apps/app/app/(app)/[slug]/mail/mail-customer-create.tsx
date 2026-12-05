"use client";

import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@crm/ui/components/dropdown-menu";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { FilterMultiSelect } from "@crm/ui/components/filter-multi-select";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Search } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import {
	type MailCustomerSourceMessage,
	mailCustomerSourceText,
} from "@/lib/mail-customer-source";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { CreateCompanySheet } from "../companies/create-company-sheet";
import { MailPhoneFields } from "./mail-customer-research";

type Props = {
	text?: string;
	canIntake: boolean;
	canCreate: boolean;
	threadId: string;
	name: string;
	email: string;
	onCreated: () => Promise<unknown>;
};
export function MailCustomerCreate({
	conversationMessages,
	...props
}: Props & { conversationMessages: readonly MailCustomerSourceMessage[] }) {
	const [mode, setMode] = useState<
		"new" | "ai" | "company" | "contact" | "address" | null
	>(null);
	const [sourceText, setSourceText] = useState("");
	const { language } = useLanguage();
	const access = useAccess();
	const trpc = useTRPC();
	const ai = useQuery(trpc.settings.aiStatus.queryOptions());
	const { canIntake: intake, canCreate: create } = props;
	const company =
		intake &&
		access.can("company", "update") &&
		access.can("contact", "create");
	const contact =
		intake &&
		access.can("company", "update") &&
		access.can("contact", "update");
	const address = access.can("mail", "update");
	function openCustomerForm(nextMode: "new" | "ai") {
		setSourceText(
			mailCustomerSourceText(conversationMessages, props.email, props.text),
		);
		setMode(nextMode);
	}
	if (!create && !company && !contact && !address) return null;
	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button variant="ghost" size="icon-xs" aria-label="快捷新建">
						<Plus />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end" data-slot="mail-customer-create-menu">
					<DropdownMenuGroup>
						<DropdownMenuItem
							disabled={!create}
							onSelect={() => openCustomerForm("new")}
						>
							添加为新客户
						</DropdownMenuItem>
						{ai.data?.enabled === false ? null : (
							<DropdownMenuItem
								disabled={!create}
								onSelect={() => openCustomerForm("ai")}
							>
								{localizeUiText(
									language,
									"AI 新建客户",
									"Create customer with AI",
								)}
							</DropdownMenuItem>
						)}
						<DropdownMenuItem
							disabled={!company}
							onSelect={() => setMode("company")}
						>
							添加到已有客户
						</DropdownMenuItem>
						<DropdownMenuItem
							disabled={!contact}
							onSelect={() => setMode("contact")}
						>
							匹配到客户联系人
						</DropdownMenuItem>
						<DropdownMenuItem
							disabled={!address}
							onSelect={() => setMode("address")}
						>
							添加到通讯录
						</DropdownMenuItem>
					</DropdownMenuGroup>
				</DropdownMenuContent>
			</DropdownMenu>
			{mode === "new" || mode === "ai" ? (
				<CreateCompanySheet
					showTrigger={false}
					initialAi={mode === "ai"}
					mailContext={{
						...props,
						text: sourceText,
						onClose: () => setMode(null),
					}}
				/>
			) : null}
			{mode === "company" || mode === "contact" ? (
				<MailCustomerPicker
					{...props}
					kind={mode}
					onClose={() => setMode(null)}
				/>
			) : null}
			{mode === "address" ? (
				<MailAddressCreate {...props} onClose={() => setMode(null)} />
			) : null}
		</>
	);
}

function MailCustomerPicker({
	kind,
	onClose,
	...props
}: Props & { kind: "company" | "contact"; onClose: () => void }) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const [q, setQ] = useState("");
	const [ownerIds, setOwners] = useState<string[]>([]);
	const [groupId, setGroup] = useState("");
	const [filter, setFilter] = useState({
		q: "",
		ownerIds: [] as string[],
		groupId: "",
		recent: kind === "company",
		page: 1,
	});
	const [searched, setSearched] = useState(kind === "company");
	const [selected, setSelected] = useState("");
	const options = useQuery(trpc.mailContacts.options.queryOptions());
	const list = useQuery({
		...trpc.mailCustomer.picker.queryOptions({
			threadId: props.threadId,
			kind,
			...filter,
		}),
		enabled: searched,
	});
	const save = useMutation(
		trpc.mailCustomer.linkCustomer.mutationOptions({
			onSuccess: async () => {
				await Promise.all([
					props.onCreated(),
					client.invalidateQueries({ queryKey: trpc.mailCustomer.pathKey() }),
					client.invalidateQueries({ queryKey: trpc.companies.pathKey() }),
					client.invalidateQueries({ queryKey: trpc.contacts.pathKey() }),
					client.invalidateQueries({ queryKey: trpc.mailContacts.pathKey() }),
				]);
				toast.success(kind === "company" ? "已添加到客户" : "已匹配客户联系人");
				onClose();
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const search = () => {
		setSelected("");
		setSearched(true);
		setFilter({ q, ownerIds, groupId, recent: false, page: 1 });
	};
	return (
		<Dialog
			open
			onOpenChange={(next) => {
				if (!next && !save.isPending) onClose();
			}}
		>
			<DialogContent
				surface="customer"
				data-mail-customer-picker
				aria-describedby={undefined}
				onInteractOutside={(event) => event.preventDefault()}
			>
				<DialogHeader>
					<DialogTitle>
						{kind === "company" ? "选择客户" : "选择客户联系人"}
					</DialogTitle>
				</DialogHeader>
				<div data-slot="mail-customer-picker-body">
					<FieldGroup>
						<Field>
							<FieldLabel htmlFor="mail-customer-keyword">关键字</FieldLabel>
							<div className="flex gap-2">
								<Input
									id="mail-customer-keyword"
									placeholder="客户名称、编号、联系人名称、邮箱"
									value={q}
									onChange={(event) => setQ(event.target.value)}
									onKeyDown={(event) => {
										if (event.key === "Enter") {
											event.preventDefault();
											search();
										}
									}}
								/>
								<Button
									variant="outline"
									size="icon"
									aria-label="搜索"
									onClick={search}
								>
									<Search />
								</Button>
							</div>
						</Field>
						<div className="grid grid-cols-2 gap-4">
							<Field>
								<FieldLabel htmlFor="mail-picker-owner">跟进人</FieldLabel>
								<FilterMultiSelect
									id="mail-picker-owner"
									options={(options.data?.owners ?? []).map((row) => ({
										value: row.id,
										label: row.name,
									}))}
									value={ownerIds}
									onChange={setOwners}
									selectedLabels
									labels={{
										placeholder: "请选择",
										search: "搜索跟进人",
										empty: "没有匹配成员",
										selected: "已选择",
										clear: "清空",
										done: "完成",
									}}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor="mail-picker-group">分组</FieldLabel>
								<Select
									value={groupId || "all"}
									onValueChange={(value) =>
										setGroup(value === "all" ? "" : value)
									}
								>
									<SelectTrigger id="mail-picker-group">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="all">全部分组</SelectItem>
										{options.data?.groups.map((row) => (
											<SelectItem key={row.id} value={row.id}>
												{row.name}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
						</div>
						<div className="flex justify-end gap-2">
							<Button
								variant="outline"
								onClick={() => {
									setQ("");
									setOwners([]);
									setGroup("");
									setSelected("");
									setSearched(false);
								}}
							>
								重置
							</Button>
							<Button onClick={search}>筛选</Button>
						</div>
					</FieldGroup>
					{kind === "company" ? (
						<Button
							variant="ghost"
							className="mt-4"
							onClick={() => {
								setFilter({
									q: "",
									ownerIds: [],
									groupId: "",
									recent: true,
									page: 1,
								});
								setSelected("");
								setSearched(true);
							}}
						>
							最近选择客户
						</Button>
					) : null}
					<div
						data-slot="mail-customer-picker-results"
						role="radiogroup"
						aria-label={kind === "company" ? "客户" : "客户联系人"}
					>
						{!searched ? (
							<p>请选择联系人筛选条件</p>
						) : list.isPending ? (
							<p role="status">加载中…</p>
						) : list.isError ? (
							<p role="alert">{list.error.message}</p>
						) : !list.data?.rows.length ? (
							<p>没有搜索到匹配的客户</p>
						) : (
							list.data.rows.map((row) => (
								<label key={row.id}>
									<input
										type="radio"
										name="mail-customer-target"
										value={row.id}
										checked={selected === row.id}
										onChange={() => setSelected(row.id)}
										disabled={save.isPending}
									/>
									<span>
										{row.name}
										<small>{row.detail}</small>
									</span>
								</label>
							))
						)}
					</div>
					{searched && (list.data?.total ?? 0) > 20 ? (
						<div className="flex items-center justify-between">
							<Button
								variant="ghost"
								disabled={filter.page === 1 || list.isFetching}
								onClick={() => {
									setSelected("");
									setFilter({ ...filter, page: filter.page - 1 });
								}}
							>
								上一页
							</Button>
							<span>
								{filter.page} / {Math.ceil((list.data?.total ?? 0) / 20)}
							</span>
							<Button
								variant="ghost"
								disabled={
									filter.page * 20 >= (list.data?.total ?? 0) || list.isFetching
								}
								onClick={() => {
									setSelected("");
									setFilter({ ...filter, page: filter.page + 1 });
								}}
							>
								下一页
							</Button>
						</div>
					) : null}
				</div>
				<DialogFooter>
					<Button variant="outline" onClick={onClose} disabled={save.isPending}>
						取消
					</Button>
					<Button
						disabled={!selected || save.isPending || list.isFetching}
						onClick={() =>
							save.mutate({
								kind,
								threadId: props.threadId,
								targetId: selected,
								name: props.name,
								email: props.email,
							})
						}
					>
						{save.isPending ? "保存中…" : "确定"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function MailAddressCreate({
	name: initialName,
	email: initialEmail,
	onClose,
	onCreated,
}: Props & { onClose: () => void }) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const [name, setName] = useState(initialName);
	const [email, setEmail] = useState(initialEmail);
	const [group, setGroup] = useState("");
	const [phoneCode, setPhoneCode] = useState("");
	const [phone, setPhone] = useState("");
	const [notes, setNotes] = useState("");
	const list = useQuery(
		trpc.mailContacts.list.queryOptions({ source: "personal" }),
	);
	const save = useMutation(
		trpc.mailContacts.save.mutationOptions({
			onSuccess: async () => {
				await client.invalidateQueries({
					queryKey: trpc.mailContacts.pathKey(),
				});
				await onCreated();
				toast.success("已添加到通讯录");
				onClose();
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	return (
		<Dialog
			open
			onOpenChange={(next) => {
				if (!next && !save.isPending) onClose();
			}}
		>
			<DialogContent
				surface="customer"
				data-mail-address-create
				onInteractOutside={(event) => event.preventDefault()}
			>
				<DialogHeader>
					<DialogTitle>添加到通讯录</DialogTitle>
					<DialogDescription className="sr-only">
						保存到个人通讯录
					</DialogDescription>
				</DialogHeader>
				<form
					id="mail-address-create"
					onSubmit={(event) => {
						event.preventDefault();
						save.mutate({
							scope: "PERSONAL",
							name,
							email,
							groupName: group,
							phoneCode,
							phone,
							notes,
						});
					}}
				>
					<FieldGroup>
						<Field>
							<FieldLabel htmlFor="mail-address-name">名称 *</FieldLabel>
							<Input
								id="mail-address-name"
								required
								maxLength={200}
								value={name}
								onChange={(event) => setName(event.target.value)}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor="mail-address-group">分组</FieldLabel>
							<Select
								value={group || "none"}
								onValueChange={(value) =>
									setGroup(value === "none" ? "" : value)
								}
							>
								<SelectTrigger id="mail-address-group">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value="none">未分组</SelectItem>
									{list.data?.groups.filter(Boolean).map((value) => (
										<SelectItem key={value} value={value}>
											{value}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
						<Field>
							<FieldLabel htmlFor="mail-address-phone">电话</FieldLabel>
							<MailPhoneFields
								id="mail-address-phone"
								phone={phone}
								code={phoneCode}
								onPhone={setPhone}
								onCode={setPhoneCode}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor="mail-address-email">邮箱</FieldLabel>
							<Input
								id="mail-address-email"
								type="email"
								required
								value={email}
								onChange={(event) => setEmail(event.target.value)}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor="mail-address-notes">备注</FieldLabel>
							<Textarea
								id="mail-address-notes"
								maxLength={4000}
								value={notes}
								onChange={(event) => setNotes(event.target.value)}
							/>
						</Field>
					</FieldGroup>
				</form>
				<DialogFooter>
					<Button variant="outline" disabled={save.isPending} onClick={onClose}>
						取消
					</Button>
					<Button
						form="mail-address-create"
						type="submit"
						disabled={save.isPending || !name.trim() || !email.trim()}
					>
						{save.isPending ? "保存中…" : "确认"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

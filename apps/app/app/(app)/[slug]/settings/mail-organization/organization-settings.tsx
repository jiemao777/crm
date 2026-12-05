"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	MailOrganizationActions,
	MailOrganizationFields,
	MailOrganizationHint,
	MailOrganizationRow,
	MailOrganizationStack,
} from "@crm/ui/components/mail-organization-layout";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Skeleton } from "@crm/ui/components/skeleton";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { inferRouterInputs } from "@trpc/server";
import type { AppRouter } from "api/app-router";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

type SettingRow = { id: string; userId: string; version: number };
type Data = {
	folders: (SettingRow & {
		name: string;
		parentId: string | null;
		mailboxAccountId: string | null;
	})[];
	labels: (SettingRow & { name: string; color: string })[];
	rules: (SettingRow & {
		name: string;
		direction: string;
		enabled: boolean;
		priority: number;
		match: string;
		conditions: unknown;
		actions: unknown;
		stopProcessing: boolean;
		mailboxAccountId: string | null;
	})[];
	blacklist: (SettingRow & {
		kind: string;
		value: string;
		mailboxAccountId: string | null;
	})[];
	accounts: {
		id: string;
		email: string;
		label: string | null;
		enabled: boolean;
	}[];
};
type Inputs = inferRouterInputs<AppRouter>["mailOrganization"];
type Kind = "folder" | "label" | "rule" | "blacklist";
type RuleInput = Inputs["saveRule"];
type Condition = NonNullable<RuleInput["conditions"]>[number];
type Action = NonNullable<RuleInput["actions"]>[number];
const fields = [
	"from",
	"to",
	"subject",
	"body",
	"attachment",
	"direction",
] as const;
const actionTypes = [
	"folder",
	"label",
	"read",
	"unread",
	"star",
	"unstar",
	"archive",
	"trash",
	"mute",
] as const;

function useWords() {
	const { language } = useLanguage();
	return (zh: UiText, en: string) => localizeUiText(language, zh, en);
}
function TextField({
	label,
	value,
	onChange,
	type = "text",
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	type?: "text" | "number";
}) {
	const id = useId();
	return (
		<Field>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<Input
				id={id}
				type={type}
				value={value}
				onChange={(event) => onChange(event.target.value)}
				maxLength={500}
			/>
		</Field>
	);
}
function Choice({
	label,
	value,
	onChange,
	options,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	options: { value: string; label: string }[];
}) {
	const id = useId();
	return (
		<Field>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
			<Select value={value} onValueChange={onChange}>
				<SelectTrigger id={id}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					{options.map((option) => (
						<SelectItem key={option.value} value={option.value}>
							{option.label}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
		</Field>
	);
}
function Toggle({
	label,
	value,
	onChange,
}: {
	label: string;
	value: boolean;
	onChange: (value: boolean) => void;
}) {
	const id = useId();
	return (
		<Field orientation="horizontal">
			<Checkbox
				id={id}
				checked={value}
				onCheckedChange={(checked) => onChange(checked === true)}
			/>
			<FieldLabel htmlFor={id}>{label}</FieldLabel>
		</Field>
	);
}
function AccountChoice({
	data,
	value,
	onChange,
}: {
	data: Data;
	value: string | null;
	onChange: (value: string | null) => void;
}) {
	const w = useWords();
	return (
		<Choice
			label={w("邮箱范围", "Mailbox scope")}
			value={value ?? "all"}
			onChange={(id) => onChange(id === "all" ? null : id)}
			options={[
				{ value: "all", label: w("我的所有邮箱", "All my mailboxes") },
				...data.accounts.map((account) => ({
					value: account.id,
					label: account.label || account.email,
				})),
			]}
		/>
	);
}
function fieldName(field: string, w: (zh: string, en: string) => string) {
	return (
		(
			{
				from: w("发件人", "From"),
				to: w("收件人（包括抄送）", "Recipient (including Cc)"),
				subject: w("主题", "Subject"),
				body: w("正文", "Body"),
				attachment: w("附件名称", "Attachment name"),
				direction: w("方向 INBOUND / OUTBOUND", "Direction INBOUND / OUTBOUND"),
			} as Record<string, string>
		)[field] ?? field
	);
}
function actionName(type: string, w: (zh: string, en: string) => string) {
	return (
		(
			{
				folder: w("移动到文件夹", "Move to folder"),
				label: w("添加标签", "Add label"),
				read: w("标为已读", "Mark read"),
				unread: w("标为未读", "Mark unread"),
				star: w("加星标", "Star"),
				unstar: w("取消星标", "Unstar"),
				archive: w("归档", "Archive"),
				trash: w("移入 CRM 垃圾箱", "Move to CRM trash"),
				mute: w("关闭通知", "Mute notifications"),
			} as Record<string, string>
		)[type] ?? type
	);
}
function parseConditions(value: unknown): Condition[] {
	return Array.isArray(value)
		? value.flatMap((item) =>
				item &&
				typeof item === "object" &&
				"field" in item &&
				"operator" in item &&
				"value" in item &&
				fields.includes(item.field as Condition["field"]) &&
				(item.operator === "exact" || item.operator === "contains") &&
				typeof item.value === "string"
					? [
							{
								field: item.field as Condition["field"],
								operator: item.operator,
								value: item.value,
							},
						]
					: [],
			)
		: [];
}
function parseActions(value: unknown): Action[] {
	return Array.isArray(value)
		? value.flatMap<Action>((item) => {
				if (!item || typeof item !== "object" || !("type" in item)) return [];
				if (
					item.type === "folder" &&
					"folderId" in item &&
					typeof item.folderId === "string"
				)
					return [{ type: "folder", folderId: item.folderId }];
				if (
					item.type === "label" &&
					"labelId" in item &&
					typeof item.labelId === "string"
				)
					return [{ type: "label", labelId: item.labelId }];
				return typeof item.type === "string" &&
					[
						"read",
						"unread",
						"star",
						"unstar",
						"archive",
						"trash",
						"mute",
					].includes(item.type)
					? [
							{
								type: item.type as
									| "read"
									| "unread"
									| "star"
									| "unstar"
									| "archive"
									| "trash"
									| "mute",
							},
						]
					: [];
			})
		: [];
}

function FolderEditor({
	data,
	id,
	save,
	pending,
}: {
	data: Data;
	id?: string;
	save: (input: Inputs["saveFolder"]) => void;
	pending: boolean;
}) {
	const w = useWords();
	const before = data.folders.find((row) => row.id === id);
	const [name, setName] = useState(before?.name ?? "");
	const [parentId, setParentId] = useState<string | null>(
		before?.parentId ?? null,
	);
	const [account, setAccount] = useState<string | null>(
		before?.mailboxAccountId ?? null,
	);
	return (
		<FieldGroup>
			<TextField
				label={w("文件夹名称", "Folder name")}
				value={name}
				onChange={setName}
			/>
			<Choice
				label={w("上级文件夹", "Parent folder")}
				value={parentId ?? "root"}
				onChange={(value) => setParentId(value === "root" ? null : value)}
				options={[
					{ value: "root", label: w("顶层", "Top level") },
					...data.folders
						.filter((row) => row.id !== id)
						.map((row) => ({ value: row.id, label: row.name })),
				]}
			/>
			<AccountChoice data={data} value={account} onChange={setAccount} />
			<Button
				disabled={pending || !name.trim()}
				onClick={() =>
					save({
						id,
						name,
						parentId,
						mailboxAccountId: account,
						version: before?.version ?? 0,
					})
				}
			>
				{w("保存文件夹", "Save folder")}
			</Button>
		</FieldGroup>
	);
}
function LabelEditor({
	data,
	id,
	save,
	pending,
}: {
	data: Data;
	id?: string;
	save: (input: Inputs["saveLabel"]) => void;
	pending: boolean;
}) {
	const w = useWords();
	const before = data.labels.find((row) => row.id === id);
	const [name, setName] = useState(before?.name ?? "");
	const [color, setColor] = useState<NonNullable<Inputs["saveLabel"]["color"]>>(
		(before?.color as NonNullable<Inputs["saveLabel"]["color"]>) ?? "blue",
	);
	return (
		<FieldGroup>
			<TextField
				label={w("标签名称", "Label name")}
				value={name}
				onChange={setName}
			/>
			<Choice
				label={w("颜色", "Color")}
				value={color}
				onChange={(value) => setColor(value as typeof color)}
				options={[
					{ value: "blue", label: w("蓝色", "Blue") },
					{ value: "green", label: w("绿色", "Green") },
					{ value: "violet", label: w("紫色", "Violet") },
					{ value: "orange", label: w("橙色", "Orange") },
					{ value: "rose", label: w("玫瑰色", "Rose") },
					{ value: "graphite", label: w("石墨色", "Graphite") },
				]}
			/>
			<Button
				disabled={pending || !name.trim()}
				onClick={() => save({ id, name, color, version: before?.version ?? 0 })}
			>
				{w("保存标签", "Save label")}
			</Button>
		</FieldGroup>
	);
}
function BlacklistEditor({
	data,
	id,
	save,
	pending,
}: {
	data: Data;
	id?: string;
	save: (input: Inputs["saveBlacklist"]) => void;
	pending: boolean;
}) {
	const w = useWords();
	const before = data.blacklist.find((row) => row.id === id);
	const [kind, setKind] = useState<"ADDRESS" | "DOMAIN">(
		before?.kind === "DOMAIN" ? "DOMAIN" : "ADDRESS",
	);
	const [value, setValue] = useState(before?.value ?? "");
	const [account, setAccount] = useState<string | null>(
		before?.mailboxAccountId ?? null,
	);
	return (
		<FieldGroup>
			<Choice
				label={w("屏蔽类型", "Block type")}
				value={kind}
				onChange={(next) => setKind(next as typeof kind)}
				options={[
					{ value: "ADDRESS", label: w("邮箱地址", "Email address") },
					{
						value: "DOMAIN",
						label: w("域名及子域名", "Domain and subdomains"),
					},
				]}
			/>
			<TextField
				label={
					kind === "ADDRESS"
						? w("邮箱地址", "Email address")
						: w("域名", "Domain")
				}
				value={value}
				onChange={setValue}
			/>
			<AccountChoice data={data} value={account} onChange={setAccount} />
			<Button
				disabled={pending || !value.trim()}
				onClick={() =>
					save({
						id,
						kind,
						value,
						mailboxAccountId: account,
						version: before?.version ?? 0,
					})
				}
			>
				{w("保存黑名单", "Save block")}
			</Button>
		</FieldGroup>
	);
}

function RuleEditor({
	data,
	id,
	save,
	pending,
}: {
	data: Data;
	id?: string;
	save: (input: RuleInput) => void;
	pending: boolean;
}) {
	const w = useWords();
	const before = data.rules.find((row) => row.id === id);
	const editorId = useId();
	const [name, setName] = useState(before?.name ?? "");
	const [direction, setDirection] = useState<"INCOMING" | "OUTGOING">(
		before?.direction === "OUTGOING" ? "OUTGOING" : "INCOMING",
	);
	const [enabled, setEnabled] = useState(before?.enabled ?? true);
	const [priority, setPriority] = useState(String(before?.priority ?? 100));
	const [match, setMatch] = useState<"ALL" | "ANY">(
		before?.match === "ANY" ? "ANY" : "ALL",
	);
	const [conditions, setConditions] = useState<(Condition & { key: string })[]>(
		() =>
			(before
				? parseConditions(before.conditions)
				: [{ field: "from" as const, operator: "contains" as const, value: "" }]
			).map((row, index) => ({
				...row,
				key: `${editorId}-condition-${index}`,
			})),
	);
	const [actions, setActions] = useState<(Action & { key: string })[]>(() =>
		(before ? parseActions(before.actions) : [{ type: "read" as const }]).map(
			(row, index) => ({ ...row, key: `${editorId}-action-${index}` }),
		),
	);
	const [stop, setStop] = useState(before?.stopProcessing ?? false);
	const [account, setAccount] = useState<string | null>(
		before?.mailboxAccountId ?? null,
	);
	const updateCondition = (index: number, patch: Partial<Condition>) =>
		setConditions((rows) =>
			rows.map((row, position) =>
				position === index ? { ...row, ...patch } : row,
			),
		);
	const chooseAction = (index: number, type: Action["type"]) =>
		setActions((rows) =>
			rows.map((row, position) =>
				position !== index
					? row
					: type === "folder"
						? { type, folderId: data.folders[0]?.id ?? "", key: row.key }
						: type === "label"
							? { type, labelId: data.labels[0]?.id ?? "", key: row.key }
							: { type, key: row.key },
			),
		);
	const valid =
		name.trim() &&
		conditions.length &&
		conditions.every((condition) => condition.value.trim()) &&
		actions.length &&
		actions.every((action) =>
			action.type === "folder"
				? action.folderId
				: action.type === "label"
					? action.labelId
					: true,
		) &&
		Number.isInteger(Number(priority)) &&
		Number(priority) >= 0 &&
		Number(priority) <= 10000;
	return (
		<FieldGroup>
			<MailOrganizationFields>
				<TextField
					label={w("规则名称", "Rule name")}
					value={name}
					onChange={setName}
				/>
				<Choice
					label={w("应用时机", "When to apply")}
					value={direction}
					onChange={(next) => setDirection(next as typeof direction)}
					options={[
						{
							value: "INCOMING",
							label: w("收到新邮件时", "When incoming mail is received"),
						},
						{
							value: "OUTGOING",
							label: w("邮件发送成功后", "After mail is sent"),
						},
					]}
				/>
				<TextField
					label={w(
						"优先级（数字小的先执行）",
						"Priority (lower numbers run first)",
					)}
					value={priority}
					onChange={setPriority}
					type="number"
				/>
				<AccountChoice data={data} value={account} onChange={setAccount} />
			</MailOrganizationFields>
			<Choice
				label={w("条件关系", "Condition matching")}
				value={match}
				onChange={(next) => setMatch(next as typeof match)}
				options={[
					{ value: "ALL", label: w("全部满足", "Match all") },
					{ value: "ANY", label: w("任意满足", "Match any") },
				]}
			/>
			{conditions.map((condition, index) => (
				<MailOrganizationRow
					key={condition.key}
					actions={
						<Button
							variant="ghost"
							disabled={conditions.length === 1}
							onClick={() =>
								setConditions((rows) =>
									rows.filter((_, position) => position !== index),
								)
							}
						>
							{w("移除条件", "Remove condition")}
						</Button>
					}
				>
					<MailOrganizationFields>
						<Choice
							label={w("条件字段", "Condition field")}
							value={condition.field}
							onChange={(field) =>
								updateCondition(index, { field: field as Condition["field"] })
							}
							options={fields.map((field) => ({
								value: field,
								label: fieldName(field, w),
							}))}
						/>
						<Choice
							label={w("匹配方式", "Match method")}
							value={condition.operator}
							onChange={(operator) =>
								updateCondition(index, {
									operator: operator as Condition["operator"],
								})
							}
							options={[
								{ value: "contains", label: w("包含", "Contains") },
								{ value: "exact", label: w("完全匹配", "Exact") },
							]}
						/>
						<TextField
							label={w("匹配内容", "Match text")}
							value={condition.value}
							onChange={(value) => updateCondition(index, { value })}
						/>
					</MailOrganizationFields>
				</MailOrganizationRow>
			))}
			<Button
				variant="outline"
				disabled={conditions.length >= 20}
				onClick={() =>
					setConditions((rows) => [
						...rows,
						{
							field: "subject",
							operator: "contains",
							value: "",
							key: crypto.randomUUID(),
						},
					])
				}
			>
				{w("添加条件", "Add condition")}
			</Button>
			{actions.map((action, index) => (
				<MailOrganizationRow
					key={action.key}
					actions={
						<Button
							variant="ghost"
							disabled={actions.length === 1}
							onClick={() =>
								setActions((rows) =>
									rows.filter((_, position) => position !== index),
								)
							}
						>
							{w("移除动作", "Remove action")}
						</Button>
					}
				>
					<Choice
						label={w("执行动作", "Action")}
						value={action.type}
						onChange={(type) => chooseAction(index, type as Action["type"])}
						options={actionTypes
							.filter((type) => type !== "folder" || data.folders.length)
							.filter((type) => type !== "label" || data.labels.length)
							.map((type) => ({ value: type, label: actionName(type, w) }))}
					/>
					{action.type === "folder" ? (
						<Choice
							label={w("目标文件夹", "Destination folder")}
							value={action.folderId}
							onChange={(folderId) =>
								setActions((rows) =>
									rows.map((row, position) =>
										position === index
											? { type: "folder", folderId, key: row.key }
											: row,
									),
								)
							}
							options={data.folders.map((folder) => ({
								value: folder.id,
								label: folder.name,
							}))}
						/>
					) : action.type === "label" ? (
						<Choice
							label={w("标签", "Label")}
							value={action.labelId}
							onChange={(labelId) =>
								setActions((rows) =>
									rows.map((row, position) =>
										position === index
											? { type: "label", labelId, key: row.key }
											: row,
									),
								)
							}
							options={data.labels.map((label) => ({
								value: label.id,
								label: label.name,
							}))}
						/>
					) : null}
				</MailOrganizationRow>
			))}
			<Button
				variant="outline"
				disabled={actions.length >= 20}
				onClick={() =>
					setActions((rows) => [
						...rows,
						{ type: "star", key: crypto.randomUUID() },
					])
				}
			>
				{w("添加动作", "Add action")}
			</Button>
			<Toggle
				label={w("启用规则", "Enable rule")}
				value={enabled}
				onChange={setEnabled}
			/>
			<Toggle
				label={w("匹配后停止后续规则", "Stop further rules after a match")}
				value={stop}
				onChange={setStop}
			/>
			<MailOrganizationHint>
				{w(
					"规则只处理以后收到或成功发送的邮件。条件忽略大小写；后执行的动作可覆盖先前动作。文件夹、标签、已读、星标和垃圾箱只影响你的 CRM 视图。",
					"Rules apply to future incoming or successfully sent mail. Matching ignores case; later actions may override earlier actions. Folder, label, read, star and trash changes affect your CRM view.",
				)}
			</MailOrganizationHint>
			<Button
				disabled={pending || !valid}
				onClick={() =>
					save({
						id,
						name,
						direction,
						enabled,
						priority: Number(priority),
						match,
						conditions: conditions.map(
							({ key: _key, ...condition }) => condition,
						),
						actions: actions.map(({ key: _key, ...action }) => action),
						stopProcessing: stop,
						mailboxAccountId: account,
						version: before?.version ?? 0,
					})
				}
			>
				{w("保存规则", "Save rule")}
			</Button>
		</FieldGroup>
	);
}

export function MailOrganizationSettings() {
	const w = useWords();
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const access = useAccess();
	const query = useQuery(trpc.mailOrganization.list.queryOptions());
	const [editor, setEditor] = useState<{ kind: Kind; id?: string } | null>(
		null,
	);
	const [removing, setRemoving] = useState<{
		kind: Kind;
		id: string;
		name: string;
		version: number;
	} | null>(null);
	const refresh = async () => {
		await queryClient.invalidateQueries({
			queryKey: trpc.mailOrganization.pathKey(),
		});
	};
	const success = async () => {
		setEditor(null);
		await refresh();
		toast.success(w("已保存", "Saved"));
	};
	const onError = (error: { message: string }) => toast.error(error.message);
	const folder = useMutation(
		trpc.mailOrganization.saveFolder.mutationOptions({
			onSuccess: success,
			onError,
		}),
	);
	const label = useMutation(
		trpc.mailOrganization.saveLabel.mutationOptions({
			onSuccess: success,
			onError,
		}),
	);
	const rule = useMutation(
		trpc.mailOrganization.saveRule.mutationOptions({
			onSuccess: success,
			onError,
		}),
	);
	const blacklist = useMutation(
		trpc.mailOrganization.saveBlacklist.mutationOptions({
			onSuccess: success,
			onError,
		}),
	);
	const remove = useMutation(
		trpc.mailOrganization.remove.mutationOptions({
			onSuccess: async () => {
				setRemoving(null);
				await refresh();
			},
			onError,
		}),
	);
	const pending =
		folder.isPending ||
		label.isPending ||
		rule.isPending ||
		blacklist.isPending ||
		remove.isPending;
	const editable = access.can("mail", "update");
	const data: Data | undefined = query.data;
	if (query.isPending) return <Skeleton />;
	if (query.isError || !data)
		return (
			<Alert variant="destructive">
				<AlertDescription>
					{w(
						"无法读取邮件分类设置。",
						"Could not load mail organization settings.",
					)}
					<Button variant="outline" onClick={() => void query.refetch()}>
						{w("重试", "Retry")}
					</Button>
				</AlertDescription>
			</Alert>
		);
	const kinds: {
		kind: Kind;
		title: string;
		description: string;
		rows: { id: string; name: string; version: number; detail?: string }[];
	}[] = [
		{
			kind: "folder",
			title: w("个人文件夹", "Personal folders"),
			description: w(
				"可创建子文件夹。删除文件夹后，其子文件夹移到顶层，邮件返回未分类。",
				"Create subfolders. Deleting a folder moves its children to the top level and leaves its mail uncategorized.",
			),
			rows: data.folders.map((row) => ({
				...row,
				detail: row.parentId
					? `${w("上级", "Parent")}: ${data.folders.find((parent) => parent.id === row.parentId)?.name ?? "—"}`
					: w("顶层文件夹", "Top-level folder"),
			})),
		},
		{
			kind: "label",
			title: w("个人标签", "Personal labels"),
			description: w(
				"一封邮件可有多个标签。标签只对你可见。",
				"A message can have multiple labels. Labels are visible to you.",
			),
			rows: data.labels.map((row) => ({ ...row })),
		},
		{
			kind: "rule",
			title: w("收发件规则", "Incoming and outgoing rules"),
			description: w(
				"按优先级数字从小到大执行。只处理新增邮件，不修改原邮箱。",
				"Rules run from lower to higher priority numbers, apply to new mail, and change your CRM view.",
			),
			rows: data.rules.map((row) => ({
				...row,
				detail: `${row.direction === "INCOMING" ? w("收件", "Incoming") : w("发件", "Outgoing")} · ${w("优先级", "Priority")} ${row.priority} · ${row.enabled ? w("已启用", "Enabled") : w("已停用", "Disabled")} · ${parseConditions(
					row.conditions,
				)
					.map(
						(condition) =>
							`${fieldName(condition.field, w)} ${condition.operator === "exact" ? "=" : w("包含", "contains")} ${condition.value}`,
					)
					.join(
						row.match === "ANY" ? w(" 或 ", " OR ") : w(" 且 ", " AND "),
					)} → ${parseActions(row.actions)
					.map((action) => actionName(action.type, w))
					.join(" · ")}`,
			})),
		},
		{
			kind: "blacklist",
			title: w("黑名单", "Blacklist"),
			description: w(
				"匹配地址或域名的新邮件移入你的 CRM 垃圾箱并关闭通知。域名含子域名；发件规则在发送成功后处理，不拦截 SMTP，不删除客户资料。",
				"New mail matching blocked addresses or domains goes to your CRM trash and is muted. Domains include subdomains. Outgoing rules run after successful delivery; they do not block SMTP or delete customer records.",
			),
			rows: data.blacklist.map((row) => ({
				...row,
				name: row.value,
				detail:
					row.kind === "DOMAIN"
						? w("域名及子域名", "Domain and subdomains")
						: w("邮箱地址", "Email address"),
			})),
		},
	];
	return (
		<MailOrganizationStack>
			{kinds.map((section) => (
				<Card key={section.kind}>
					<CardHeader>
						<CardTitle>{section.title}</CardTitle>
						<CardDescription>{section.description}</CardDescription>
					</CardHeader>
					<CardContent>
						<MailOrganizationStack>
							<MailOrganizationActions>
								<Button
									disabled={pending || !editable}
									onClick={() => setEditor({ kind: section.kind })}
								>
									{w("新增", "Add")}
								</Button>
								<Badge variant="secondary">{section.rows.length}</Badge>
							</MailOrganizationActions>
							{section.rows.length ? (
								section.rows.map((row) => (
									<MailOrganizationRow
										key={row.id}
										actions={
											<>
												<Button
													variant="outline"
													disabled={pending || !editable}
													onClick={() =>
														setEditor({ kind: section.kind, id: row.id })
													}
												>
													{w("编辑", "Edit")}
												</Button>
												<Button
													variant="ghost"
													disabled={pending || !editable}
													onClick={() =>
														setRemoving({
															kind: section.kind,
															id: row.id,
															name: row.name,
															version: row.version,
														})
													}
												>
													{w("删除", "Delete")}
												</Button>
											</>
										}
									>
										<strong>{row.name}</strong>
										{row.detail ? (
											<MailOrganizationHint>{row.detail}</MailOrganizationHint>
										) : null}
									</MailOrganizationRow>
								))
							) : (
								<MailOrganizationHint>
									{w("尚无记录", "No entries yet")}
								</MailOrganizationHint>
							)}
						</MailOrganizationStack>
					</CardContent>
				</Card>
			))}
			<Dialog
				open={!!editor}
				onOpenChange={(open) => {
					if (!open && !pending) setEditor(null);
				}}
			>
				<DialogContent scrollable>
					<DialogHeader>
						<DialogTitle>
							{kinds.find((section) => section.kind === editor?.kind)?.title}
						</DialogTitle>
						<DialogDescription>
							{w("仅应用于你的个人邮件。", "Applies to your personal mail.")}
						</DialogDescription>
					</DialogHeader>
					{editor?.kind === "folder" ? (
						<FolderEditor
							key={editor.id ?? "new-folder"}
							data={data}
							id={editor.id}
							pending={pending || !editable}
							save={(input) => folder.mutate(input)}
						/>
					) : editor?.kind === "label" ? (
						<LabelEditor
							key={editor.id ?? "new-label"}
							data={data}
							id={editor.id}
							pending={pending || !editable}
							save={(input) => label.mutate(input)}
						/>
					) : editor?.kind === "rule" ? (
						<RuleEditor
							key={editor.id ?? "new-rule"}
							data={data}
							id={editor.id}
							pending={pending || !editable}
							save={(input) => rule.mutate(input)}
						/>
					) : editor?.kind === "blacklist" ? (
						<BlacklistEditor
							key={editor.id ?? "new-block"}
							data={data}
							id={editor.id}
							pending={pending || !editable}
							save={(input) => blacklist.mutate(input)}
						/>
					) : null}
				</DialogContent>
			</Dialog>
			<Dialog
				open={!!removing}
				onOpenChange={(open) => {
					if (!open && !remove.isPending) setRemoving(null);
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>{w("删除此项？", "Delete this entry?")}</DialogTitle>
						<DialogDescription>{removing?.name}</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button
							variant="outline"
							disabled={remove.isPending}
							onClick={() => setRemoving(null)}
						>
							{w("取消", "Cancel")}
						</Button>
						<Button
							variant="destructive"
							disabled={remove.isPending}
							onClick={() => {
								if (removing)
									remove.mutate({
										kind: removing.kind,
										id: removing.id,
										version: removing.version,
									});
							}}
						>
							{w("删除", "Delete")}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</MailOrganizationStack>
	);
}

"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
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
import {
	type UseQueryOptions,
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

type Organization = {
	folders: { id: string; name: string; parentId: string | null }[];
	labels: { id: string; name: string; color: string }[];
	accounts: { id: string; email: string; label: string }[];
};
type Condition = {
	field: "from" | "to" | "subject" | "body" | "attachment" | "direction";
	operator: "contains" | "exact";
	value: string;
};

function folderPath(
	folders: Organization["folders"],
	folderId: string,
): string {
	const parts: string[] = [];
	const seen = new Set<string>();
	let id: string | null = folderId;
	while (id && !seen.has(id)) {
		seen.add(id);
		const item = folders.find((folder) => folder.id === id);
		if (!item) break;
		parts.unshift(item.name);
		id = item.parentId;
	}
	return parts.join(" / ");
}

export function MailOrganizationDialog({
	open,
	onOpenChange,
	mode,
	messageIds = [],
	initialFolderId,
	initialLabelId,
	onOpenThread,
	onUpdated,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	messageIds?: string[];
	mode?: "folder" | "labels";
	initialFolderId?: string;
	initialLabelId?: string;
	onOpenThread: (id: string) => void;
	onUpdated: (result: { moved: boolean }) => Promise<unknown>;
}) {
	const { language, locale } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const id = useId();
	const trpc = useTRPC();
	const access = useAccess();
	const queryClient = useQueryClient();
	const organization = useQuery(
		trpc.mailOrganization.list.queryOptions() as UseQueryOptions<Organization>,
	);
	const [folder, setFolder] = useState(initialFolderId ?? "all");
	const [labels, setLabels] = useState<string[]>(
		initialLabelId ? [initialLabelId] : [],
	);
	const [account, setAccount] = useState("all");
	const [subfolders, setSubfolders] = useState(true);
	const [match, setMatch] = useState<"ALL" | "ANY">("ALL");
	const [labelMatch, setLabelMatch] = useState<"ALL" | "ANY">("ALL");
	const [conditions, setConditions] = useState<(Condition & { key: number })[]>(
		[],
	);
	const [nextKey, setNextKey] = useState(0);
	const results = useInfiniteQuery(
		trpc.mailOrganization.search.infiniteQueryOptions(
			{
				folderId: folder === "all" ? undefined : folder,
				mailboxAccountId: account === "all" ? undefined : account,
				includeSubfolders: subfolders,
				labelIds: labels,
				labelMatch,
				match,
				conditions: conditions
					.filter((condition) => condition.value.trim())
					.map(({ key, ...condition }) => ({
						...condition,
						value: condition.value.trim(),
					})),
				limit: 50,
			},
			{
				enabled: open && !messageIds.length,
				getNextPageParam: (last) => last.nextCursor ?? undefined,
			},
		),
	);
	const [moveTo, setMoveTo] = useState("unchanged");
	const [addLabels, setAddLabels] = useState<string[]>([]);
	const [removeLabels, setRemoveLabels] = useState<string[]>([]);
	const organize = useMutation(
		trpc.mailOrganization.organize.mutationOptions({
			onSuccess: async (_result, input) => {
				await Promise.all([
					onUpdated({ moved: input.folderId !== undefined }),
					queryClient.invalidateQueries({
						queryKey: trpc.mailOrganization.search.pathKey(),
					}),
				]);
				toast.success(
					txt("已更新个人文件夹与标签", "Personal folder and labels updated"),
				);
				onOpenChange(false);
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	function toggle(values: string[], value: string, checked: boolean) {
		return checked
			? [...new Set([...values, value])]
			: values.filter((item) => item !== value);
	}
	const fieldLabels = {
		from: txt("发件人", "Sender"),
		to: txt("收件人", "Recipient"),
		subject: txt("主题", "Subject"),
		body: txt("正文", "Body"),
		attachment: txt("附件名称", "Attachment name"),
		direction: txt("收发方向", "Direction"),
	};
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent size="wide" scrollable>
				<DialogHeader>
					<DialogTitle>
						{messageIds.length
							? mode === "folder"
								? txt("移动到", "Move to")
								: mode === "labels"
									? txt("标签", "Labels")
									: txt("移动与标签", "Move and label")
							: txt(
									"个人文件夹与组合搜索",
									"Personal folders and combined search",
								)}
					</DialogTitle>
					<DialogDescription>
						{messageIds.length
							? txt(
									{
										parts: ["为当前 ", " 封邮件设置个人归类。"],
										values: [messageIds.length],
									},
									`Organize ${messageIds.length} messages for your view.`,
								)
							: txt(
									"选择文件夹、标签和匹配方式，搜索有权查看的邮件。",
									"Search readable mail by folder, labels, and matching conditions.",
								)}
					</DialogDescription>
				</DialogHeader>
				{organization.isError ? (
					<Alert variant="destructive">
						<AlertDescription>{organization.error.message}</AlertDescription>
					</Alert>
				) : !organization.data ? (
					<p>{txt("加载中…", "Loading…")}</p>
				) : messageIds.length ? (
					<FieldGroup>
						{mode !== "labels" ? (
							<Field>
								<FieldLabel htmlFor={`${id}-move`}>
									{txt("个人文件夹", "Personal folder")}
								</FieldLabel>
								<Select value={moveTo} onValueChange={setMoveTo}>
									<SelectTrigger id={`${id}-move`}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="unchanged">
											{txt("不改变文件夹", "Keep current folder")}
										</SelectItem>
										<SelectItem value="none">
											{txt("移出个人文件夹", "Remove personal folder")}
										</SelectItem>
										{organization.data.folders.map((item) => (
											<SelectItem key={item.id} value={item.id}>
												{folderPath(organization.data?.folders ?? [], item.id)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
						) : null}
						{mode !== "folder" &&
							organization.data.labels.map((label) => (
								<MailOrganizationRow key={label.id}>
									<p>{label.name}</p>
									<MailOrganizationActions>
										<Field>
											<FieldLabel htmlFor={`${id}-add-${label.id}`}>
												{txt("添加", "Add")}
											</FieldLabel>
											<Checkbox
												id={`${id}-add-${label.id}`}
												checked={addLabels.includes(label.id)}
												onCheckedChange={(checked) => {
													setAddLabels(
														toggle(addLabels, label.id, checked === true),
													);
													if (checked)
														setRemoveLabels(
															removeLabels.filter(
																(value) => value !== label.id,
															),
														);
												}}
											/>
										</Field>
										<Field>
											<FieldLabel htmlFor={`${id}-remove-${label.id}`}>
												{txt("移除", "Remove")}
											</FieldLabel>
											<Checkbox
												id={`${id}-remove-${label.id}`}
												checked={removeLabels.includes(label.id)}
												onCheckedChange={(checked) => {
													setRemoveLabels(
														toggle(removeLabels, label.id, checked === true),
													);
													if (checked)
														setAddLabels(
															addLabels.filter((value) => value !== label.id),
														);
												}}
											/>
										</Field>
									</MailOrganizationActions>
								</MailOrganizationRow>
							))}
						{mode === "labels" && !organization.data.labels.length ? (
							<p className="text-sm text-muted-foreground">
								{txt(
									"暂无个人标签，请先在邮件设置中创建标签。",
									"No personal labels. Create a label in mail settings first.",
								)}
							</p>
						) : null}
						<DialogFooter>
							<Button
								disabled={
									organize.isPending ||
									!access.can("mail", "update") ||
									(moveTo === "unchanged" &&
										!addLabels.length &&
										!removeLabels.length)
								}
								onClick={() =>
									organize.mutate({
										messageIds,
										folderId:
											moveTo === "unchanged"
												? undefined
												: moveTo === "none"
													? null
													: moveTo,
										addLabelIds: addLabels,
										removeLabelIds: removeLabels,
									})
								}
							>
								{txt("保存归类", "Save organization")}
							</Button>
						</DialogFooter>
					</FieldGroup>
				) : (
					<MailOrganizationStack>
						<MailOrganizationFields>
							<Field>
								<FieldLabel htmlFor={`${id}-folder`}>
									{txt("个人文件夹", "Personal folder")}
								</FieldLabel>
								<Select value={folder} onValueChange={setFolder}>
									<SelectTrigger id={`${id}-folder`}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="all">
											{txt("全部个人文件夹", "All personal folders")}
										</SelectItem>
										{organization.data.folders.map((item) => (
											<SelectItem key={item.id} value={item.id}>
												{folderPath(organization.data?.folders ?? [], item.id)}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
							<Field>
								<FieldLabel htmlFor={`${id}-account`}>
									{txt("邮箱账户", "Mailbox account")}
								</FieldLabel>
								<Select value={account} onValueChange={setAccount}>
									<SelectTrigger id={`${id}-account`}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="all">
											{txt("所有可读邮箱", "All readable accounts")}
										</SelectItem>
										{organization.data.accounts.map((item) => (
											<SelectItem key={item.id} value={item.id}>
												{item.label || item.email}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
							<Field>
								<FieldLabel htmlFor={`${id}-match`}>
									{txt("条件匹配", "Match conditions")}
								</FieldLabel>
								<Select
									value={match}
									onValueChange={(value) => setMatch(value as "ALL" | "ANY")}
								>
									<SelectTrigger id={`${id}-match`}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="ALL">
											{txt("同时满足全部条件", "All conditions")}
										</SelectItem>
										<SelectItem value="ANY">
											{txt("满足任一条件", "Any condition")}
										</SelectItem>
									</SelectContent>
								</Select>
							</Field>
							<Field>
								<FieldLabel htmlFor={`${id}-sub`}>
									{txt("包含子文件夹", "Include subfolders")}
								</FieldLabel>
								<Checkbox
									id={`${id}-sub`}
									checked={subfolders}
									onCheckedChange={(checked) => setSubfolders(checked === true)}
								/>
							</Field>
						</MailOrganizationFields>
						<MailOrganizationActions>
							{organization.data.labels.map((label) => (
								<Field key={label.id}>
									<FieldLabel htmlFor={`${id}-filter-${label.id}`}>
										{label.name}
									</FieldLabel>
									<Checkbox
										id={`${id}-filter-${label.id}`}
										checked={labels.includes(label.id)}
										onCheckedChange={(checked) =>
											setLabels(toggle(labels, label.id, checked === true))
										}
									/>
								</Field>
							))}
							{labels.length > 1 ? (
								<Select
									value={labelMatch}
									onValueChange={(value) =>
										setLabelMatch(value as "ALL" | "ANY")
									}
								>
									<SelectTrigger aria-label={txt("标签匹配", "Label matching")}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value="ALL">
											{txt("同时具有全部标签", "All labels")}
										</SelectItem>
										<SelectItem value="ANY">
											{txt("具有任一标签", "Any label")}
										</SelectItem>
									</SelectContent>
								</Select>
							) : null}
						</MailOrganizationActions>
						{conditions.map((condition) => (
							<MailOrganizationRow
								key={condition.key}
								actions={
									<Button
										variant="outline"
										size="sm"
										aria-label={txt("删除条件", "Remove condition")}
										onClick={() =>
											setConditions(
												conditions.filter((item) => item.key !== condition.key),
											)
										}
									>
										{txt("删除", "Remove")}
									</Button>
								}
							>
								<MailOrganizationFields>
									<Select
										value={condition.field}
										onValueChange={(value) =>
											setConditions(
												conditions.map((item) =>
													item.key === condition.key
														? { ...item, field: value as Condition["field"] }
														: item,
												),
											)
										}
									>
										<SelectTrigger aria-label={txt("搜索字段", "Search field")}>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											{Object.entries(fieldLabels).map(([value, label]) => (
												<SelectItem key={value} value={value}>
													{label}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
									<Select
										value={condition.operator}
										onValueChange={(value) =>
											setConditions(
												conditions.map((item) =>
													item.key === condition.key
														? {
																...item,
																operator: value as Condition["operator"],
															}
														: item,
												),
											)
										}
									>
										<SelectTrigger
											aria-label={txt("匹配方式", "Match operator")}
										>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="contains">
												{txt("包含", "Contains")}
											</SelectItem>
											<SelectItem value="exact">
												{txt("精确相等", "Equals")}
											</SelectItem>
										</SelectContent>
									</Select>
									<Input
										value={condition.value}
										maxLength={500}
										aria-label={fieldLabels[condition.field]}
										onChange={(event) =>
											setConditions(
												conditions.map((item) =>
													item.key === condition.key
														? { ...item, value: event.target.value }
														: item,
												),
											)
										}
									/>
								</MailOrganizationFields>
							</MailOrganizationRow>
						))}
						<Button
							variant="outline"
							size="sm"
							disabled={conditions.length >= 20}
							onClick={() => {
								setConditions([
									...conditions,
									{
										key: nextKey,
										field: "subject",
										operator: "contains",
										value: "",
									},
								]);
								setNextKey(nextKey + 1);
							}}
						>
							{txt("添加搜索条件", "Add condition")}
						</Button>
						{results.isError ? (
							<Alert variant="destructive">
								<AlertDescription>{results.error.message}</AlertDescription>
							</Alert>
						) : results.isPending ? (
							<p>{txt("搜索中…", "Searching…")}</p>
						) : !results.data?.pages.flatMap((page) => page.items).length ? (
							<p>{txt("没有匹配的邮件", "No matching messages")}</p>
						) : (
							results.data?.pages
								.flatMap((page) => page.items)
								.map((item) => (
									<MailOrganizationRow
										key={item.id}
										actions={
											<Button
												variant="outline"
												size="sm"
												onClick={() => {
													onOpenChange(false);
													onOpenThread(item.threadId);
												}}
											>
												{txt("打开邮件", "Open mail")}
											</Button>
										}
									>
										<p>{item.subject || txt("无主题", "No subject")}</p>
										<MailOrganizationHint>
											{item.fromName || item.fromEmail} ·{" "}
											{new Date(item.sentAt).toLocaleString(locale)}
										</MailOrganizationHint>
										<MailOrganizationHint>{item.snippet}</MailOrganizationHint>
										<MailOrganizationActions>
											{item.personalLabels.map((entry) => (
												<Badge key={entry.label.id} variant="secondary">
													{entry.label.name}
												</Badge>
											))}
										</MailOrganizationActions>
									</MailOrganizationRow>
								))
						)}
						{results.hasNextPage ? (
							<Button
								variant="outline"
								disabled={results.isFetchingNextPage}
								onClick={() => void results.fetchNextPage()}
							>
								{txt("加载更多", "Load more")}
							</Button>
						) : null}
					</MailOrganizationStack>
				)}
			</DialogContent>
		</Dialog>
	);
}

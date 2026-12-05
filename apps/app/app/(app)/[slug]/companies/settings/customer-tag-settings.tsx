"use client";

import { grantScopes } from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { CustomerTag } from "@crm/ui/components/customer-tag";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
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
import {
	SettingsActionBar,
	SettingsEmpty,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { Tabs, TabsList, TabsTrigger } from "@crm/ui/components/tabs";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { CustomerTagForm } from "@/components/crm/customer-tag-form";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

type Tag = RouterOutputs["customerSettings"]["tags"]["rows"][number];
type Scope = "COMPANY" | "PRIVATE";

export function CustomerTagSettings() {
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const access = useAccess();
	const [scope, setScope] = useState<Scope>("COMPANY");
	const [draft, setDraft] = useState("");
	const [q, setQ] = useState("");
	const [page, setPage] = useState(1);
	const [open, setOpen] = useState(false);
	const [editing, setEditing] = useState<Tag | null>(null);
	const [removing, setRemoving] = useState<Tag | null>(null);
	const searchId = useId();
	const canRead = access.can("company", "read");
	const canManageCompany =
		!!access.permission &&
		(access.permission.enabled
			? grantScopes(
					access.permission.grants,
					"settings",
					"manage_customer",
				).includes("all")
			: ["admin", "owner"].includes(access.permission.systemRole));
	const canManage = (value: Scope) =>
		value === "COMPANY" ? canManageCompany : access.can("company", "update");
	const tags = useQuery({
		...trpc.customerSettings.tags.queryOptions({
			scope,
			q,
			page,
			pageSize: 50,
		}),
		enabled: canRead,
	});
	const options = useQuery({
		...trpc.customerSettings.tagOptions.queryOptions(),
		enabled: canRead && open && !!editing,
	});
	const refresh = async () => {
		await Promise.all([
			client.invalidateQueries({ queryKey: trpc.customerSettings.pathKey() }),
			client.invalidateQueries({ queryKey: trpc.companies.pathKey() }),
		]);
	};
	const deleted = async () => {
		setRemoving(null);
		await refresh();
		toast.success(zh ? localizeUiText(language, "标签已删除") : "Tag deleted");
	};
	const deleteCompany = useMutation(
		trpc.customerSettings.deleteCompanyTag.mutationOptions({
			onSuccess: deleted,
		}),
	);
	const deletePrivate = useMutation(
		trpc.customerSettings.deletePrivateTag.mutationOptions({
			onSuccess: deleted,
		}),
	);
	const deletion =
		removing?.scope === "PRIVATE" ? deletePrivate : deleteCompany;
	if (access.pending)
		return (
			<p>
				{zh
					? localizeUiText(language, "正在读取标签权限…")
					: "Loading tag permissions…"}
			</p>
		);
	if (!canRead)
		return (
			<Alert>
				<AlertDescription>
					{zh
						? localizeUiText(language, "当前角色没有读取客户标签的权限")
						: "You cannot read customer tags."}
				</AlertDescription>
			</Alert>
		);
	return (
		<section className="grid min-w-0 gap-4">
			<SettingsActionBar
				actions={
					canManage(scope) && (
						<Button
							onClick={(event) => {
								rememberTrigger(event.currentTarget);

								setEditing(null);
								setOpen(true);
							}}
						>
							{zh
								? scope === "COMPANY"
									? localizeUiText(language, "添加公司标签")
									: localizeUiText(language, "添加我的标签")
								: "Add tag"}
						</Button>
					)
				}
			>
				<h2>{zh ? localizeUiText(language, "标签管理") : "Tag management"}</h2>
			</SettingsActionBar>
			<Tabs
				value={scope}
				onValueChange={(value) => {
					setScope(value === "PRIVATE" ? "PRIVATE" : "COMPANY");
					setPage(1);
					setQ("");
					setDraft("");
				}}
			>
				<TabsList>
					<TabsTrigger value="COMPANY">
						{zh ? localizeUiText(language, "公司标签") : "Company tags"}
					</TabsTrigger>
					<TabsTrigger value="PRIVATE">
						{zh ? localizeUiText(language, "我的标签") : "My tags"}
					</TabsTrigger>
				</TabsList>
			</Tabs>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					setQ(draft.trim());
					setPage(1);
				}}
			>
				<FieldGroup>
					<Field>
						<FieldLabel htmlFor={searchId}>
							{zh ? localizeUiText(language, "搜索标签") : "Search tags"}
						</FieldLabel>
						<Input
							id={searchId}
							value={draft}
							maxLength={100}
							onChange={(event) => setDraft(event.target.value)}
							placeholder={
								zh
									? localizeUiText(language, "输入搜索标签")
									: "Search tag names"
							}
						/>
					</Field>
					<Button type="submit" variant="outline">
						{zh ? localizeUiText(language, "搜索") : "Search"}
					</Button>
				</FieldGroup>
			</form>
			{tags.isPending ? (
				<p>
					{zh ? localizeUiText(language, "正在读取标签…") : "Loading tags…"}
				</p>
			) : tags.isError ? (
				<Alert>
					<AlertDescription>{tags.error.message}</AlertDescription>
					<Button variant="outline" onClick={() => tags.refetch()}>
						{zh ? localizeUiText(language, "重试") : "Retry"}
					</Button>
				</Alert>
			) : (
				<>
					<SimpleTable
						density="settings"
						columns={[
							{
								header: zh ? localizeUiText(language, "标签名称") : "Tag name",
							},
							{
								align: "right",
								header: zh ? localizeUiText(language, "操作") : "Actions",
							},
						]}
					>
						{tags.data.rows.map((tag) => (
							<SimpleTableRow key={tag.id}>
								<TableCell>
									<CustomerTag name={tag.name} color={tag.color} />
								</TableCell>
								<TableCell className="text-right">
									<SettingsRowActions>
										{canManage(tag.scope) && (
											<>
												<Button
													variant="link"
													size="sm"
													onClick={(event) => {
														rememberTrigger(event.currentTarget);

														setEditing(tag);
														setOpen(true);
													}}
												>
													{zh ? localizeUiText(language, "编辑") : "Edit"}
												</Button>
												<Button
													variant="destructive-link"
													size="sm"
													onClick={(event) => {
														rememberTrigger(event.currentTarget);

														deleteCompany.reset();
														deletePrivate.reset();
														setRemoving(tag);
													}}
												>
													{zh ? localizeUiText(language, "删除") : "Delete"}
												</Button>
											</>
										)}
									</SettingsRowActions>
								</TableCell>
							</SimpleTableRow>
						))}
						{tags.data.rows.length === 0 && (
							<SimpleTableRow>
								<TableCell colSpan={2}>
									<SettingsEmpty>
										{zh
											? localizeUiText(language, "没有匹配的标签")
											: "No matching tags"}
									</SettingsEmpty>
								</TableCell>
							</SimpleTableRow>
						)}
					</SimpleTable>
					<FieldDescription>
						{zh
							? localizeUiText(language, {
									parts: ["共 ", " 个标签，第 ", " 页"],
									values: [tags.data.total, page],
								})
							: `${tags.data.total} tags · Page ${page}`}
					</FieldDescription>
					<SettingsActionBar
						actions={
							<>
								<Button
									variant="outline"
									disabled={page === 1 || tags.isFetching}
									onClick={() => setPage((value) => value - 1)}
								>
									{zh ? localizeUiText(language, "上一页") : "Previous"}
								</Button>
								<Button
									variant="outline"
									disabled={page * 50 >= tags.data.total || tags.isFetching}
									onClick={() => setPage((value) => value + 1)}
								>
									{zh ? localizeUiText(language, "下一页") : "Next"}
								</Button>
							</>
						}
					/>
				</>
			)}
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent onCloseAutoFocus={restoreFocus}>
					<DialogHeader>
						<DialogTitle>
							{zh ? localizeUiText(language, "编辑标签") : "Edit tag"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(
										language,
										"设置标签名称和颜色，作用范围在创建后保持不变。",
									)
								: "Set the name and color. The scope stays fixed after creation."}
						</DialogDescription>
					</DialogHeader>
					{open && (
						<CustomerTagForm
							key={
								editing ? `${editing.id}:${editing.version}` : `new:${scope}`
							}
							tag={editing ?? undefined}
							scope={editing?.scope ?? scope}
							disabled={!canManage(editing?.scope ?? scope)}
							onRefresh={refresh}
							onReload={() => {
								const current = options.data?.find(
									(tag) => tag.id === editing?.id,
								);
								if (current) setEditing(current);
							}}
							onSaved={async () => {
								setOpen(false);
								await refresh();
							}}
						/>
					)}
				</DialogContent>
			</Dialog>
			<Dialog
				open={removing !== null}
				onOpenChange={(value) => {
					if (!value && !deletion.isPending) setRemoving(null);
				}}
			>
				<DialogContent onCloseAutoFocus={restoreFocus}>
					<DialogHeader>
						<DialogTitle>
							{zh ? localizeUiText(language, "删除标签") : "Delete tag"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(language, "仍关联客户的标签需先移除关联。")
								: "Remove customer assignments before deleting a tag."}
						</DialogDescription>
					</DialogHeader>
					{deletion.isError && (
						<Alert>
							<AlertDescription>{deletion.error.message}</AlertDescription>
						</Alert>
					)}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={deletion.isPending}
							onClick={() => setRemoving(null)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							variant="destructive"
							disabled={
								!removing || !canManage(removing.scope) || deletion.isPending
							}
							onClick={() => {
								if (removing)
									deletion.mutate({
										id: removing.id,
										version: removing.version,
									});
							}}
						>
							{zh ? localizeUiText(language, "删除") : "Delete"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</section>
	);
}

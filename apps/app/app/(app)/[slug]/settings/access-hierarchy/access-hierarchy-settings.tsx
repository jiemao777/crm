"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@crm/ui/components/alert-dialog";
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
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import { MailSettingSelect } from "@crm/ui/components/mail-setting-select";
import {
	MailSettingsActions,
	MailSettingsEntry,
	MailSettingsList,
} from "@crm/ui/components/mail-settings-layout";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";
import { MailPermissionInventory } from "./mail-permission-inventory";

type Department = {
	id: string;
	name: string;
	parentId: string | null;
	version: number;
	depth: number;
	directMemberCount: number;
	pendingInvitationCount: number;
};
type MailPresetId =
	| "access-mail-reader"
	| "access-mail-writer"
	| "access-mail-operator";
const presetIds: MailPresetId[] = [
	"access-mail-reader",
	"access-mail-writer",
	"access-mail-operator",
];

export function AccessHierarchyTitle() {
	const { language } = useLanguage();
	return language !== "en"
		? localizeUiText(language, "部门与邮件角色")
		: "Departments and mail roles";
}
export function AccessHierarchySettings() {
	return (
		<FieldGroup>
			<Departments />
			<MailRolePresets />
			<MailPermissionInventory />
		</FieldGroup>
	);
}

function departmentPath(department: Department, rows: Department[]) {
	const path = [department.name];
	const seen = new Set([department.id]);
	let parentId = department.parentId;
	while (parentId && !seen.has(parentId)) {
		seen.add(parentId);
		const parent = rows.find((row) => row.id === parentId);
		if (!parent) break;
		path.unshift(parent.name);
		parentId = parent.parentId;
	}
	return path.join(" / ");
}
function descendantOf(row: Department, id: string, rows: Department[]) {
	const seen = new Set<string>();
	let current: Department | undefined = row;
	while (current && !seen.has(current.id)) {
		if (current.id === id) return true;
		seen.add(current.id);
		current = rows.find((row) => row.id === current?.parentId);
	}
	return false;
}
function Departments() {
	const { language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const { slug } = useParams<{ slug: string }>();
	const [editing, setEditing] = useState<Department | "new" | null>(null);
	const departments = useQuery(trpc.accessHierarchy.departments.queryOptions());
	const remove = useMutation(
		trpc.accessHierarchy.removeDepartment.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.accessHierarchy.departments.queryKey(),
				});
				await queryClient.invalidateQueries({
					queryKey: trpc.access.overview.queryKey(),
				});
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const rows = departments.data ?? [];
	return (
		<Card variant="settings">
			<CardHeader>
				<CardTitle>{txt("部门层级", "Department hierarchy")}</CardTitle>
				<CardDescription className="block">
					{txt(
						"成员所属部门与主管部门分别配置。客户范围由角色选择本部门、包含下级部门或主管部门范围；邮箱内容仍需独立授权。",
						"Membership and supervised departments are assigned separately. Customer roles choose direct, descendant or supervised department scopes; mailbox content requires separate authorization.",
					)}
				</CardDescription>
			</CardHeader>
			<CardContent>
				<FieldGroup>
					<MailSettingsActions>
						<Button type="button" variant="outline" asChild>
							<Link href={`/${slug}/settings/members`}>
								{txt(
									"管理成员分配与权限",
									"Manage member assignments and access",
								)}
							</Link>
						</Button>
						<Button type="button" onClick={() => setEditing("new")}>
							{txt("新增部门", "New department")}
						</Button>
					</MailSettingsActions>
					{departments.isError ? (
						<Alert variant="destructive">
							<AlertDescription>{departments.error.message}</AlertDescription>
						</Alert>
					) : departments.isPending ? (
						<p>{txt("正在加载…", "Loading…")}</p>
					) : !rows.length ? (
						<p>{txt("尚无部门。", "No departments yet.")}</p>
					) : (
						<MailSettingsList>
							{[...rows]
								.sort((left, right) =>
									departmentPath(left, rows).localeCompare(
										departmentPath(right, rows),
									),
								)
								.map((department) => (
									<MailSettingsEntry
										key={department.id}
										title={departmentPath(department, rows)}
										description={`${txt("直属成员", "Direct members")}: ${department.directMemberCount} · ${txt("主管", "Supervisors")}: ${department.supervisorCount} · ${txt("待接受邀请", "Pending invitations")}: ${department.pendingInvitationCount}`}
										actions={
											<>
												<Button
													type="button"
													size="sm"
													variant="outline"
													onClick={() => setEditing(department)}
												>
													{txt("编辑", "Edit")}
												</Button>
												<AlertDialog>
													<AlertDialogTrigger asChild>
														<Button
															type="button"
															size="sm"
															variant="outline"
															disabled={
																remove.isPending ||
																department.directMemberCount > 0 ||
																department.pendingInvitationCount > 0 ||
																department.supervisorCount > 0 ||
																rows.some(
																	(row) => row.parentId === department.id,
																)
															}
														>
															{txt("删除", "Delete")}
														</Button>
													</AlertDialogTrigger>
													<AlertDialogContent>
														<AlertDialogHeader>
															<AlertDialogTitle>
																{txt(
																	"删除空部门？",
																	"Delete this empty department?",
																)}
															</AlertDialogTitle>
															<AlertDialogDescription>
																{txt(
																	"仅可删除没有子部门、成员分配、主管关系或待接受邀请的部门。",
																	"Only departments without children, assigned members, supervisors or pending invitations can be removed.",
																)}
															</AlertDialogDescription>
														</AlertDialogHeader>
														<AlertDialogFooter>
															<AlertDialogCancel>
																{txt("取消", "Cancel")}
															</AlertDialogCancel>
															<AlertDialogAction
																onClick={() =>
																	remove.mutate({
																		id: department.id,
																		expectedVersion: department.version,
																	})
																}
															>
																{txt("删除", "Delete")}
															</AlertDialogAction>
														</AlertDialogFooter>
													</AlertDialogContent>
												</AlertDialog>
											</>
										}
									/>
								))}
						</MailSettingsList>
					)}
					<Dialog
						open={editing !== null}
						onOpenChange={(open) => {
							if (!open) setEditing(null);
						}}
					>
						<DialogContent>
							<DialogHeader>
								<DialogTitle>
									{editing === "new"
										? txt("新增部门", "New department")
										: txt("编辑部门", "Edit department")}
								</DialogTitle>
							</DialogHeader>
							{editing ? (
								<DepartmentForm
									key={
										editing === "new"
											? "new"
											: `${editing.id}:${editing.version}`
									}
									existing={editing === "new" ? null : editing}
									rows={rows}
									onClose={() => setEditing(null)}
								/>
							) : null}
						</DialogContent>
					</Dialog>
				</FieldGroup>
			</CardContent>
		</Card>
	);
}
function DepartmentForm({
	existing,
	rows,
	onClose,
}: {
	existing: Department | null;
	rows: Department[];
	onClose: () => void;
}) {
	const { language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const nameId = useId();
	const [name, setName] = useState(existing?.name ?? "");
	const [parentId, setParentId] = useState(existing?.parentId ?? null);
	const save = useMutation(
		trpc.accessHierarchy.saveDepartment.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.accessHierarchy.departments.queryKey(),
				});
				await queryClient.invalidateQueries({
					queryKey: trpc.access.overview.queryKey(),
				});
				onClose();
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				save.mutate({
					id: existing?.id,
					name,
					parentId,
					expectedVersion: existing?.version ?? null,
				});
			}}
		>
			<FieldGroup>
				<Field>
					<FieldLabel htmlFor={nameId}>
						{txt("部门名称", "Department name")}
					</FieldLabel>
					<Input
						id={nameId}
						value={name}
						onChange={(event) => setName(event.target.value)}
						maxLength={80}
						required
						autoFocus
						disabled={save.isPending}
					/>
				</Field>
				<MailSettingSelect
					label={txt("上级部门", "Parent department")}
					value={parentId ?? "__root__"}
					disabled={save.isPending}
					onChange={(value) => setParentId(value === "__root__" ? null : value)}
					choices={[
						{
							value: "__root__",
							label: txt(
								"无上级（顶层部门）",
								"No parent (top-level department)",
							),
						},
						...rows
							.filter(
								(row) => !existing || !descendantOf(row, existing.id, rows),
							)
							.map((row) => ({
								value: row.id,
								label: departmentPath(row, rows),
							})),
					]}
				/>
				{save.error ? (
					<Alert variant="destructive">
						<AlertDescription>{save.error.message}</AlertDescription>
					</Alert>
				) : null}
				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						disabled={save.isPending}
						onClick={onClose}
					>
						{txt("取消", "Cancel")}
					</Button>
					<Button type="submit" disabled={save.isPending || !name.trim()}>
						{save.isPending
							? txt("正在保存…", "Saving…")
							: txt("保存部门", "Save department")}
					</Button>
				</DialogFooter>
			</FieldGroup>
		</form>
	);
}
function MailRolePresets() {
	const { language } = useLanguage();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const confirmId = useId();
	const [selected, setSelected] = useState<MailPresetId[]>(presetIds);
	const [reviewing, setReviewing] = useState(false);
	const [confirmed, setConfirmed] = useState(false);
	const catalog = useQuery(trpc.accessHierarchy.presets.queryOptions());
	const preview = useQuery(
		trpc.accessHierarchy.preview.queryOptions(
			{ templateIds: selected },
			{ enabled: reviewing && selected.length > 0 },
		),
	);
	const apply = useMutation(
		trpc.accessHierarchy.applyPresets.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.access.overview.queryKey(),
				});
				await queryClient.invalidateQueries({
					queryKey: trpc.accessHierarchy.preview.queryKey(),
				});
				setReviewing(false);
				setConfirmed(false);
				toast.success(
					txt(
						"邮件角色已安装，请按需明确分配成员。",
						"Mail roles installed. Assign them to members explicitly when needed.",
					),
				);
			},
			onError: (error) => {
				setReviewing(false);
				setConfirmed(false);
				toast.error(error.message);
			},
		}),
	);
	const actionNames: Record<string, string> = {
		read: txt("阅读", "Read"),
		create: txt("创建草稿", "Create drafts"),
		update: txt("编辑草稿", "Edit drafts"),
		delete: txt("删除", "Delete"),
		send: txt("发送", "Send"),
		download: txt("下载附件", "Download attachments"),
		intake: txt("归档客户", "Create customer records"),
	};
	return (
		<Card variant="settings">
			<CardHeader>
				<CardTitle>{txt("邮件角色预设", "Mail role presets")}</CardTitle>
				<CardDescription className="block">
					{txt(
						"先查看具体动作及变更预览，再安装未分配的角色。现有角色、成员、邮箱授权和精细权限开关不改变。邮箱内容仍需要独立授权。",
						"Review the exact actions and changes before installing unassigned roles. Existing roles, members, mailbox grants and the detailed access switch are preserved. Mailbox content still requires separate authorization.",
					)}
				</CardDescription>
			</CardHeader>
			<CardContent>
				<FieldGroup>
					{catalog.isError ? (
						<Alert variant="destructive">
							<AlertDescription>{catalog.error.message}</AlertDescription>
						</Alert>
					) : !catalog.data ? (
						<p>{txt("正在加载…", "Loading…")}</p>
					) : (
						catalog.data.map((preset) => (
							<Field key={preset.id} orientation="horizontal">
								<Checkbox
									id={`preset-${preset.id}`}
									checked={selected.includes(preset.id as MailPresetId)}
									disabled={apply.isPending}
									onCheckedChange={(checked) => {
										setSelected((current) =>
											checked
												? [...current, preset.id as MailPresetId]
												: current.filter((id) => id !== preset.id),
										);
										setReviewing(false);
										setConfirmed(false);
									}}
								/>
								<FieldLabel htmlFor={`preset-${preset.id}`}>
									{preset.name}:{" "}
									{preset.grants
										.map((grant) => actionNames[grant.action] ?? grant.action)
										.join("、")}{" "}
									· {txt("范围：本人", "Scope: own")}
								</FieldLabel>
							</Field>
						))
					)}
					<MailSettingsActions>
						<Button
							type="button"
							variant="outline"
							disabled={!selected.length || apply.isPending}
							onClick={async () => {
								await queryClient.invalidateQueries({
									queryKey: trpc.accessHierarchy.preview.queryKey(),
								});
								setReviewing(true);
								setConfirmed(false);
							}}
						>
							{txt("查看安装预览", "Preview installation")}
						</Button>
					</MailSettingsActions>
					{reviewing ? (
						preview.isError ? (
							<Alert variant="destructive">
								<AlertDescription>{preview.error.message}</AlertDescription>
							</Alert>
						) : !preview.data || preview.isFetching ? (
							<p>{txt("正在生成预览…", "Preparing preview…")}</p>
						) : (
							<FieldGroup>
								<MailSettingsList>
									{preview.data.roles.map((role) => (
										<MailSettingsEntry
											key={role.id}
											title={role.name}
											description={
												role.blocked
													? role.reason
													: role.existing
														? txt(
																"已有相同角色，保留原值。",
																"The same role exists and is preserved.",
															)
														: txt(
																"新增未分配角色。",
																"Create a new unassigned role.",
															)
											}
											actions={null}
										/>
									))}
								</MailSettingsList>
								<p>
									{txt("新增角色", "New roles")}: {preview.data.newRoleCount} ·{" "}
									{txt("成员分配变更", "Member assignment changes")}: 0 ·{" "}
									{txt("邮箱授权变更", "Mailbox grant changes")}: 0
								</p>
								<Field orientation="horizontal">
									<Checkbox
										id={confirmId}
										checked={confirmed}
										disabled={apply.isPending || preview.data.blocked}
										onCheckedChange={(value) => setConfirmed(value === true)}
									/>
									<FieldLabel htmlFor={confirmId}>
										{txt(
											"我已核对预览，只安装未分配角色，保留当前策略和授权。",
											"I reviewed the preview and will install unassigned roles while preserving the current policy and grants.",
										)}
									</FieldLabel>
								</Field>
								<MailSettingsActions>
									<Button
										type="button"
										disabled={
											apply.isPending || !confirmed || preview.data.blocked
										}
										onClick={() => {
											if (preview.data)
												apply.mutate({
													templateIds: selected,
													fingerprint: preview.data.fingerprint,
													expectedPolicyVersion: preview.data.policyVersion,
													confirmUnassigned: true,
												});
										}}
									>
										{txt("确认安装角色", "Confirm role installation")}
									</Button>
								</MailSettingsActions>
							</FieldGroup>
						)
					) : null}
					{apply.error ? (
						<Alert variant="destructive">
							<AlertDescription>{apply.error.message}</AlertDescription>
						</Alert>
					) : null}
				</FieldGroup>
			</CardContent>
		</Card>
	);
}

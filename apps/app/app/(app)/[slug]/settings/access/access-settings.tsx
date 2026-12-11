"use client";

import {
	ACCESS_SCOPES,
	type AccessGrant,
	type AccessScope,
	RESOURCE_ACTIONS,
	validGrant,
} from "@crm/db/access-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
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
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import {
	Field,
	FieldDescription,
	FieldLabel,
	FieldLegend,
	FieldSet,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import {
	SettingsEmpty,
	SettingsNotice,
} from "@crm/ui/components/settings-page";
import { SettingsTabs } from "@crm/ui/components/settings-tabs";
import { SettingsContent } from "@crm/ui/components/settings-workspace";
import { Spinner } from "@crm/ui/components/spinner";
import { Tabs, TabsContent, TabsTrigger } from "@crm/ui/components/tabs";
import { useMountEffect } from "@crm/ui/hooks/use-mount-effect";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { CreateAccountCard, MemberAccountControls } from "./account-controls";
import { MailImpactPreview } from "./mail-impact-preview";
import { RoleFieldPermissions } from "./role-field-permissions";
import {
	moduleSelection,
	permissionScopes,
	roleMembership,
	togglePermission,
	togglePermissionModule,
} from "./role-permission-model";
import { RoleWorkspace } from "./role-workspace";
import { useRoleText } from "./role-workspace-text";

type Overview = RouterOutputs["access"]["overview"];
const resources = {
	company: "客户",
	customer_pool: "公海客户",
	contact: "联系人",
	followup: "跟进",
	mail: "邮件",
	user: "成员",
	settings: "设置",
	product: "产品",
	sales_order: "销售订单",
	supplier: "供应商",
	supplier_contact: "供应商联系人",
	supplier_bank_account: "供应商银行账户",
	supplier_quote: "供应商报价",
	supplier_document: "供应商附件",
	purchase_order: "采购订单",
	shipment: "出运安排",
	logistics: "物流公司",
	payment_request: "请款单",
	supplier_payment: "付款登记",
	receipt: "收款核销",
	finance_report: "应收应付与利润",
	website_inquiry: "官网询盘管理",
};
const actions: Record<string, string> = {
	merge: "合并客户",
	reassign: "重新分配",
	cancel_following: "取消自身跟进",
	remove_follower: "移除跟进人",
	bulk_followup: "批量写跟进",
	purge: "彻底删除",
	read: "查看",
	create: "创建",
	update: "编辑",
	delete: "删除",
	assign: "分配",
	export: "导出",
	send: "发送",
	download: "下载附件",
	intake: "归档客户",
	share: "共享",
	complete: "完成",
	invite: "邀请",
	disable: "停用",
	manage: "管理",
	approve: "审批",
	track: "更新跟单节点",
	void: "作废",
	manage_customer: "客户设置",
	manage_duplicate: "客户判重设置",
	manage_pool_groups: "公海分组设置",
	use_company_seal: "使用公司印章",
	manage_orders: "销售订单设置",
	upload_attachment: "上传附件",
	delete_attachment: "删除附件",
	create_public_group_customer: "公共公海组建档",
	claim: "移入私海",
	release: "移入公海",
	delete_document: "删除文件",
	edit_code_create: "编辑产品编号（新建产品）",
	edit_code_update: "编辑产品编号（编辑产品）",
	manage_recycle_bin: "回收站操作资格",
	duplicate_search: "客户查重页面－查看",
};
function actionLabel(
	resource: string,
	action: string,
	text?: (zh: string, en: string) => string,
) {
	if (action === "approve" && resource === "supplier")
		return (
			text?.("供应商档案审核", "Approve supplier records") ?? "供应商档案审核"
		);
	if (action === "approve" && resource === "logistics")
		return (
			text?.("物流商档案审核", "Approve logistics provider records") ??
			"物流商档案审核"
		);
	if (resource === "company" && action === "assign") return "转移";
	if (resource === "product" && action === "export") return "产品批量下载";
	if (resource === "sales_order" && action === "export")
		return "销售订单批量下载";
	if (resource === "product" && action === "manage") return "产品设置";
	return action === "download" &&
		["company", "customer_pool"].includes(resource)
		? "下载文件"
		: actions[action];
}
function productGrants(): AccessGrant[] {
	return RESOURCE_ACTIONS.product.map((action) => ({
		resource: "product" as const,
		action,
		scope: "all" as const,
	}));
}
const auditLabels: Record<string, string> = {
	"policy.initialize": "初始化权限",
	"policy.enable": "启用细化权限",
	"policy.disable": "恢复兼容模式",
	"role.save": "保存角色",
	"role.backfill-product": "回填产品授权",
	"member.assign": "调整成员权限",
	"team.create": "创建团队",
	"user.invite": "登记邀请",
	"user.create": "创建账号",
	"user.password": "重置密码",
	"user.disable": "停用账号",
	"user.enable": "恢复账号",
	"mailbox.grant": "调整邮箱授权",
	"mail.sender": "选择发件邮箱",
	"record.share": "共享资料",
	"record.revoke": "撤销资料共享",
	"member.systemRole": "调整系统角色",
	"mailbox.share": "共享邮箱",
	"mailbox.revoke": "撤销邮箱共享",
	"workspace.menu": "调整菜单显示",
};

const scopes = {
	own: "本人",
	team: "所在团队",
	all: "全部",
	shared: "明确共享",
	department: "本部门",
	department_tree: "本部门及下级部门",
	managed_department_tree: "主管部门及下级部门",
};

export function RoleEditor({
	role,
	refresh,
	overview,
	onDone,
}: {
	onDone?: (roleId?: string) => void;
	role?: Overview["roles"][number];
	refresh: () => Promise<unknown>;
	overview: Overview;
}) {
	const trpc = useTRPC();
	const nameId = useId();
	const [name, setName] = useState(role?.name ?? "");
	const initialGrants = useRef<AccessGrant[]>(
		role?.grants ?? productGrants(),
	).current;
	const [grants, setGrants] = useState<AccessGrant[]>(initialGrants);
	const [defaultScope, setDefaultScope] = useState<AccessScope>(
		role?.grants.find(
			(grant) => grant.resource === "company" && grant.action === "read",
		)?.scope ?? "own",
	);
	const [savedId, setSavedId] = useState(role?.id);
	const [editorVersion, setEditorVersion] = useState(role?.version ?? 0);
	const currentRole =
		overview.roles.find((item) => item.id === savedId) ?? role;
	const [managing, setManaging] = useState<Overview["roles"][number] | null>(
		null,
	);
	const [advanced, setAdvanced] = useState(false);
	const baseline = useRef(
		JSON.stringify({ name: role?.name ?? "", grants: initialGrants }),
	);
	const dirty = JSON.stringify({ name, grants }) !== baseline.current;
	const guard = useRef({ dirty, pending: false });
	guard.current.dirty = dirty;
	const text = useRoleText();
	useMountEffect(() => {
		const discard = () =>
			!guard.current.dirty ||
			window.confirm(
				text("有未保存的修改，确定离开？", "Discard unsaved changes?"),
			);
		const unload = (event: BeforeUnloadEvent) => {
			if (guard.current.dirty || guard.current.pending) {
				event.preventDefault();
				event.returnValue = "";
			}
		};
		const click = (event: MouseEvent) => {
			const target =
				event.target instanceof Element
					? event.target.closest("a[href], [role=tab]")
					: null;
			if (target && (guard.current.pending || !discard())) {
				event.preventDefault();
				event.stopPropagation();
			}
		};
		const navigation = (window as unknown as { navigation?: EventTarget })
			.navigation;
		const navigate = (event: Event) => {
			const change = event as Event & {
				navigationType?: string;
				cancelable: boolean;
			};
			if (
				change.navigationType === "traverse" &&
				change.cancelable &&
				(guard.current.pending || !discard())
			)
				change.preventDefault();
		};
		window.addEventListener("beforeunload", unload);
		window.addEventListener("click", click, true);
		navigation?.addEventListener("navigate", navigate);
		return () => {
			window.removeEventListener("beforeunload", unload);
			window.removeEventListener("click", click, true);
			navigation?.removeEventListener("navigate", navigate);
		};
	});
	const save = useMutation(
		trpc.access.saveRole.mutationOptions({
			onError: (error) => toast.error(error.message),
		}),
	);
	const submit = async (manage: boolean) => {
		if (guard.current.pending) return;
		if (currentRole && !dirty) {
			onDone?.(manage ? currentRole.id : undefined);
			return;
		}
		guard.current.pending = true;
		try {
			const saved = await save.mutateAsync({
				id: currentRole?.id,
				name,
				grants,
				version: editorVersion,
			});
			setSavedId(saved.id);
			setEditorVersion(saved.version);
			baseline.current = JSON.stringify({ name, grants });
			guard.current.dirty = false;
			if (manage && !onDone) setManaging(saved);
			await refresh();
			toast.success("角色权限已保存");
			onDone?.(manage ? saved.id : undefined);
		} catch {
		} finally {
			guard.current.pending = false;
		}
	};
	return (
		<Card variant="settings">
			<CardHeader>
				<CardTitle>{role ? "编辑角色" : "新建角色"}</CardTitle>
			</CardHeader>
			<CardContent>
				<div className="flex flex-col gap-6">
					<FieldSet>
						<FieldLegend>基本信息</FieldLegend>
						<div className="grid gap-4 sm:grid-cols-2">
							<Field>
								<FieldLabel htmlFor={nameId}>角色名称</FieldLabel>
								<Input
									id={nameId}
									value={name}
									onChange={(event) => setName(event.target.value)}
									maxLength={80}
								/>
							</Field>
							<Field>
								<FieldLabel>角色可见范围（新增勾选默认值）</FieldLabel>
								<Select
									value={defaultScope}
									onValueChange={(value) =>
										setDefaultScope(value as AccessScope)
									}
								>
									<SelectTrigger aria-label="角色可见范围">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{(defaultScope === "team" || defaultScope === "shared") && (
											<SelectItem value={defaultScope}>
												{scopes[defaultScope]}（兼容既有范围）
											</SelectItem>
										)}
										{(
											[
												"own",
												"department",
												"department_tree",
												"all",
												"managed_department_tree",
											] as const
										).map((scope) => (
											<SelectItem key={scope} value={scope}>
												{scopes[scope]}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
						</div>
						<FieldDescription>
							现有权限范围逐项保留。改变默认值仅影响新增勾选，不会覆盖已有范围。仅支持全部范围的操作将使用全部；其他不支持的范围使用本人。
						</FieldDescription>
					</FieldSet>
					<div className="flex flex-wrap items-center justify-between gap-3">
						<strong>权限配置</strong>
						<Button variant="outline" onClick={() => setAdvanced(!advanced)}>
							{advanced ? "收起逐项范围" : "查看及调整逐项范围"}
						</Button>
					</div>
					{Object.entries(overview.catalog).map(([resourceKey, allowed]) => {
						const resource = resourceKey as AccessGrant["resource"];
						const actionOrder = [
							"read",
							"create",
							"update",
							"assign",
							"reassign",
							"remove_follower",
							"cancel_following",
							"share",
							"release",
							"merge",
							"claim",
							"create_public_group_customer",
							"bulk_followup",
							"download",
							"delete_document",
							"duplicate_search",
							"export",
						];
						const orderedActions = [...allowed].sort(
							(a, b) =>
								(actionOrder.indexOf(a) < 0 ? 100 : actionOrder.indexOf(a)) -
								(actionOrder.indexOf(b) < 0 ? 100 : actionOrder.indexOf(b)),
						);
						return (
							<FieldSet key={resource}>
								<FieldLegend variant="label">
									<label
										htmlFor={`${nameId}-${resource}-all`}
										className="flex items-center gap-2"
									>
										<Checkbox
											id={`${nameId}-${resource}-all`}
											aria-label={`${text("全选", "Select all")} ${resources[resource]}`}
											checked={moduleSelection(grants, resource, allowed)}
											onCheckedChange={(checked) =>
												setGrants((current) =>
													togglePermissionModule(
														current,
														resource,
														checked === true,
														defaultScope,
														allowed,
													),
												)
											}
										/>
										{resources[resource]}
									</label>
								</FieldLegend>
								{currentRole &&
									(resource === "company" || resource === "customer_pool") && (
										<RoleFieldPermissions
											roleId={currentRole.id}
											object={resource}
										/>
									)}
								{resource === "mail" && (
									<FieldDescription>
										本人邮件、主管的下属只读邮件及明确共享邮箱分别检查权限；勾选不会自动共享整个邮箱。
									</FieldDescription>
								)}
								<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
									{orderedActions.map((action) => {
										const existing = permissionScopes(grants, resource, action);
										return (
											<Field key={action}>
												<label
													className="flex items-center gap-2"
													htmlFor={`${nameId}-${resource}-${action}`}
												>
													<Checkbox
														id={`${nameId}-${resource}-${action}`}
														checked={existing.length > 0}
														onCheckedChange={(checked) =>
															setGrants(
																togglePermission(
																	grants,
																	resource,
																	action,
																	checked === true,
																	defaultScope,
																),
															)
														}
													/>
													{actionLabel(resource, action, text)}
												</label>
												{existing.length > 0 && (
													<FieldDescription>
														{existing.map((scope) => scopes[scope]).join("、")}
													</FieldDescription>
												)}
												{advanced && existing.length > 0 && (
													<Select
														value={
															existing.length === 1 ? existing[0] : "preserve"
														}
														onValueChange={(scope) => {
															if (scope !== "preserve")
																setGrants([
																	...grants.filter(
																		(grant) =>
																			grant.resource !== resource ||
																			grant.action !== action,
																	),
																	{
																		resource,
																		action,
																		scope: scope as AccessScope,
																	},
																]);
														}}
													>
														<SelectTrigger
															aria-label={`${resources[resource]}${actionLabel(resource, action, text)}范围`}
														>
															<SelectValue />
														</SelectTrigger>
														<SelectContent>
															{existing.length > 1 && (
																<SelectItem value="preserve">
																	保留多个范围
																</SelectItem>
															)}
															{ACCESS_SCOPES.filter((scope) =>
																validGrant({ resource, action, scope }),
															).map((scope) => (
																<SelectItem key={scope} value={scope}>
																	{scopes[scope]}
																</SelectItem>
															))}
														</SelectContent>
													</Select>
												)}
											</Field>
										);
									})}
								</div>
							</FieldSet>
						);
					})}
					<div className="flex flex-wrap justify-end gap-2">
						<Button
							variant="outline"
							disabled={save.isPending}
							onClick={() => {
								if (
									dirty &&
									!window.confirm(
										text("放弃未保存的修改？", "Discard unsaved changes?"),
									)
								)
									return;
								guard.current.dirty = false;
								if (onDone) {
									onDone();
									return;
								}
								setEditorVersion(currentRole?.version ?? 0);
								setName(currentRole?.name ?? "");
								setGrants(initialGrants);
								setDefaultScope("own");
							}}
						>
							取消修改
						</Button>
						<Button
							variant="outline"
							disabled={!name.trim() || save.isPending}
							onClick={() => submit(true)}
						>
							保存并管理成员
						</Button>
						<Button
							disabled={!name.trim() || save.isPending}
							onClick={() => submit(false)}
						>
							保存角色
						</Button>
					</div>
				</div>
				<Dialog
					open={!!managing}
					onOpenChange={(open) => {
						if (!open) setManaging(null);
					}}
				>
					<DialogContent size="wide" scrollable>
						<DialogHeader>
							<DialogTitle>
								{managing?.name}
								{managing?.hidden && "（已隐藏）"} · 管理成员
							</DialogTitle>
						</DialogHeader>
						{managing && (
							<RoleMembers
								role={managing}
								overview={overview}
								refresh={refresh}
							/>
						)}
					</DialogContent>
				</Dialog>
			</CardContent>
		</Card>
	);
}

function RoleMembers({
	role,
	overview,
	refresh,
}: {
	role: Overview["roles"][number];
	overview: Overview;
	refresh: () => Promise<unknown>;
}) {
	const [search, setSearch] = useState("");
	return (
		<div className="flex flex-col gap-4">
			<p>
				仅增减当前角色，保留成员的其他角色、所属部门和主管关系。每位成员单独保存。
			</p>
			<Input
				aria-label="搜索成员"
				placeholder="搜索姓名或邮箱"
				value={search}
				onChange={(event) => setSearch(event.target.value)}
			/>
			{overview.members
				.filter(
					(member) =>
						!role.hidden ||
						overview.assignments.some(
							(a) => a.userId === member.userId && a.roleIds.includes(role.id),
						),
				)
				.filter((member) =>
					`${member.user.name} ${member.user.email}`
						.toLowerCase()
						.includes(search.toLowerCase()),
				)
				.map((member) => (
					<RoleMember
						key={`${member.userId}:${overview.assignments.find((item) => item.userId === member.userId)?.version ?? 0}`}
						roleId={role.id}
						hidden={role.hidden}
						member={member}
						assignment={overview.assignments.find(
							(item) => item.userId === member.userId,
						)}
						refresh={refresh}
					/>
				))}
		</div>
	);
}

function RoleMember({
	hidden,
	roleId,
	member,
	assignment,
	refresh,
}: {
	roleId: string;
	hidden: boolean;
	member: Overview["members"][number];
	assignment: Overview["assignments"][number] | undefined;
	refresh: () => Promise<unknown>;
}) {
	const trpc = useTRPC();
	const checkboxId = useId();
	const assigned = assignment?.roleIds.includes(roleId) ?? false;
	const [selected, setSelected] = useState(assigned);
	const save = useMutation(
		trpc.access.assign.mutationOptions({
			onSuccess: async () => {
				await refresh();
				toast.success("成员角色已保存");
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	return (
		<div className="flex flex-wrap items-center justify-between gap-3">
			<label className="flex items-center gap-2" htmlFor={checkboxId}>
				<Checkbox
					id={checkboxId}
					checked={selected}
					disabled={
						save.isPending ||
						(!!member.user.disabledAt && !(hidden && assigned))
					}
					onCheckedChange={(value) => setSelected(value === true)}
				/>
				<span>
					{member.user.name} · {member.user.email}
					{member.user.disabledAt ? "（已停用）" : ""}
				</span>
			</label>
			<Button
				variant="outline"
				disabled={
					selected === assigned ||
					save.isPending ||
					(!!member.user.disabledAt && !(hidden && assigned))
				}
				onClick={() =>
					save.mutate({
						userId: member.userId,
						roleIds: roleMembership(
							assignment?.roleIds ?? [],
							roleId,
							selected,
						),
						teamIds: assignment?.teamIds ?? [],
						managedTeamIds: assignment?.managedTeamIds ?? [],
						version: assignment?.version ?? 0,
					})
				}
			>
				保存分配
			</Button>
		</div>
	);
}

function MemberEditor({
	member,
	overview,
	refresh,
}: {
	member: Overview["members"][number];
	overview: Overview;
	refresh: () => Promise<unknown>;
}) {
	const trpc = useTRPC();
	const assignmentId = useId();
	const { language } = useLanguage();
	const viewer = useQuery(trpc.access.me.queryOptions());
	const mayDisable =
		viewer.data?.userId !== member.userId &&
		(viewer.data?.systemRole === "owner" || member.role === "member");
	const assignment = overview.assignments.find(
		(entry) => entry.userId === member.userId,
	);
	const [selectedRoles, setRoleIds] = useState(assignment?.roleIds ?? []);
	const assignableRoles = overview.roles.filter(
		(role) => !role.hidden || assignment?.roleIds.includes(role.id),
	);
	const roleIds = selectedRoles.filter((id) =>
		assignableRoles.some((role) => role.id === id),
	);
	const [teamIds, setTeamIds] = useState(assignment?.teamIds ?? []);
	const [managedTeamIds, setManagedTeamIds] = useState(
		assignment?.managedTeamIds ?? [],
	);
	const changed = (current: string[], saved: string[] = []) =>
		current.length !== saved.length ||
		current.some((id) => !saved.includes(id));
	const dirty =
		changed(roleIds, assignment?.roleIds) ||
		changed(teamIds, assignment?.teamIds) ||
		changed(managedTeamIds, assignment?.managedTeamIds);
	const assign = useMutation(
		trpc.access.assign.mutationOptions({
			onSuccess: async () => {
				await refresh();
				toast.success(
					localizeUiText(language, "成员分配已保存", "Assignments saved"),
				);
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const disable = useMutation(
		trpc.access.disable.mutationOptions({
			onSuccess: refresh,
			onError: (error) => toast.error(error.message),
		}),
	);
	const effective = useQuery(
		trpc.access.effective.queryOptions(
			{ userId: member.userId },
			{ enabled: !member.user.disabledAt },
		),
	);
	const toggle = (values: string[], id: string, checked: boolean) =>
		checked
			? [...new Set([...values, id])]
			: values.filter((value) => value !== id);
	return (
		<Card variant="settings">
			<CardHeader>
				<CardTitle>
					{member.user.name}{" "}
					{member.user.disabledAt
						? localizeUiText(language, "已停用", "Disabled")
						: ""}
				</CardTitle>
				<CardDescription>
					{member.user.email} ·{" "}
					{member.role === "owner"
						? localizeUiText(language, "所有者", "Owner")
						: member.role === "admin"
							? localizeUiText(language, "管理员", "Admin")
							: localizeUiText(language, "成员", "Member")}
				</CardDescription>
			</CardHeader>
			<CardContent>
				<div className="flex flex-col gap-4">
					<FieldSet>
						<FieldLegend variant="label">
							{localizeUiText(language, "业务角色", "Business roles")}
						</FieldLegend>
						<div className="flex flex-wrap gap-4">
							{assignableRoles.map((role) => (
								<label
									key={role.id}
									htmlFor={`${assignmentId}-role-${role.id}`}
									className="flex items-center gap-2"
								>
									<Checkbox
										id={`${assignmentId}-role-${role.id}`}
										checked={roleIds.includes(role.id)}
										disabled={!!member.user.disabledAt && !role.hidden}
										onCheckedChange={(checked) =>
											setRoleIds(toggle(roleIds, role.id, checked === true))
										}
									/>
									{role.name}
									{role.hidden && "（已隐藏）"}
								</label>
							))}
						</div>
					</FieldSet>
					<FieldSet>
						<FieldLegend variant="label">
							{localizeUiText(
								language,
								"所属部门／团队",
								"Departments / teams",
							)}
						</FieldLegend>
						<div className="flex flex-wrap gap-4">
							{overview.teams.map((team) => (
								<label
									key={team.id}
									htmlFor={`${assignmentId}-team-${team.id}`}
									className="flex items-center gap-2"
								>
									<Checkbox
										id={`${assignmentId}-team-${team.id}`}
										checked={teamIds.includes(team.id)}
										disabled={!!member.user.disabledAt}
										onCheckedChange={(checked) =>
											setTeamIds(toggle(teamIds, team.id, checked === true))
										}
									/>
									{team.name}
								</label>
							))}
							{!overview.teams.length ? (
								<p>
									{localizeUiText(language, "尚未创建团队", "No teams yet")}
								</p>
							) : null}
						</div>
					</FieldSet>
					<FieldSet>
						<FieldLegend variant="label">
							{localizeUiText(language, "主管部门", "Managed departments")}
						</FieldLegend>
						<p>
							{localizeUiText(
								language,
								"仅设置主管关系；客户访问还需角色授予“主管部门及下级部门”范围。",
								"Supervision alone does not grant customer access. A role must also grant the managed department and descendants scope.",
							)}
						</p>
						<div className="flex flex-wrap gap-4">
							{overview.teams.map((team) => (
								<label
									key={team.id}
									htmlFor={`${assignmentId}-managed-${team.id}`}
									className="flex items-center gap-2"
								>
									<Checkbox
										id={`${assignmentId}-managed-${team.id}`}
										checked={managedTeamIds.includes(team.id)}
										disabled={assign.isPending || !!member.user.disabledAt}
										onCheckedChange={(checked) =>
											setManagedTeamIds(
												toggle(managedTeamIds, team.id, checked === true),
											)
										}
									/>
									{team.name}
								</label>
							))}
						</div>
						{!overview.teams.length && (
							<p>
								{localizeUiText(language, "尚未创建部门", "No departments yet")}
							</p>
						)}
					</FieldSet>
					<div className="flex flex-wrap items-center gap-3">
						<Button
							disabled={
								!dirty ||
								assign.isPending ||
								(!!member.user.disabledAt &&
									!assignment?.roleIds.some((id) => !roleIds.includes(id)))
							}
							onClick={() =>
								assign.mutate({
									userId: member.userId,
									roleIds,
									teamIds,
									managedTeamIds,
									version: assignment?.version ?? 0,
								})
							}
						>
							{localizeUiText(language, "保存分配", "Save assignments")}
						</Button>
						<p role="status" className="text-muted-foreground text-sm">
							{dirty
								? localizeUiText(
										language,
										"有未保存的修改，保存后生效",
										"Unsaved changes. Save to apply them.",
									)
								: null}
						</p>
					</div>
					<p>
						{localizeUiText(language, "有效权限", "Effective permissions")}:{" "}
						{effective.data?.grants.length ?? 0}
					</p>
					<details>
						<summary>
							{localizeUiText(
								language,
								"查看有效权限与来源",
								"View effective permissions and sources",
							)}
						</summary>
						<div className="flex flex-col gap-2">
							{effective.data?.grants
								.filter(
									(grant, index, all) =>
										all.findIndex(
											(other) =>
												other.resource === grant.resource &&
												other.action === grant.action &&
												other.scope === grant.scope,
										) === index,
								)
								.map((grant) => (
									<p key={`${grant.resource}:${grant.action}:${grant.scope}`}>
										{resources[grant.resource]} ·{" "}
										{actionLabel(grant.resource, grant.action)} ·{" "}
										{scopes[grant.scope]} —{" "}
										{effective.data?.roles
											.filter((role) =>
												role.grants.some(
													(value) =>
														value.resource === grant.resource &&
														value.action === grant.action &&
														value.scope === grant.scope,
												),
											)
											.map((role) => role.name)
											.join("、") || "系统角色"}
									</p>
								))}
						</div>
					</details>
					<MemberAccountControls
						member={member}
						overview={overview}
						viewerId={viewer.data?.userId}
						viewerRole={viewer.data?.systemRole}
						refresh={refresh}
					/>
					<div className="flex flex-wrap gap-2">
						<Button
							variant={member.user.disabledAt ? "outline" : "destructive"}
							disabled={disable.isPending || !mayDisable}
							title={
								!mayDisable
									? localizeUiText(
											language,
											"不能停用自己，管理员或所有者账号只能由其他所有者停用",
											"You cannot disable yourself. Only another owner can disable an admin or owner.",
										)
									: undefined
							}
							onClick={() =>
								disable.mutate({
									userId: member.userId,
									disabled: !member.user.disabledAt,
								})
							}
						>
							{member.user.disabledAt
								? localizeUiText(language, "恢复账号", "Enable account")
								: localizeUiText(language, "停用账号", "Disable account")}
						</Button>
					</div>
				</div>
			</CardContent>
		</Card>
	);
}

function MailboxEditor({
	ownerId,
	recipientId,
	grant,
	refresh,
}: {
	ownerId: string;
	recipientId: string;
	grant?: Overview["mailboxGrants"][number];
	refresh: () => Promise<unknown>;
}) {
	const trpc = useTRPC();
	const controlsId = useId();
	const [canRead, setCanRead] = useState(grant?.canRead ?? false);
	const [canSend, setCanSend] = useState(grant?.canSend ?? false);
	const [canDownload, setCanDownload] = useState(grant?.canDownload ?? false);
	const save = useMutation(
		trpc.access.saveMailbox.mutationOptions({
			onSuccess: async () => {
				await refresh();
				toast.success("邮箱授权已保存");
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	return (
		<div className="flex flex-col gap-4">
			<label htmlFor={`${controlsId}-read`} className="flex items-center gap-2">
				<Checkbox
					id={`${controlsId}-read`}
					checked={canRead}
					onCheckedChange={(checked) => setCanRead(checked === true)}
				/>
				查看邮件
			</label>
			<label htmlFor={`${controlsId}-send`} className="flex items-center gap-2">
				<Checkbox
					id={`${controlsId}-send`}
					checked={canSend}
					onCheckedChange={(checked) => setCanSend(checked === true)}
				/>
				使用此邮箱发送邮件
			</label>
			<label
				htmlFor={`${controlsId}-download`}
				className="flex items-center gap-2"
			>
				<Checkbox
					id={`${controlsId}-download`}
					checked={canDownload}
					disabled={!canRead}
					onCheckedChange={(checked) => setCanDownload(checked === true)}
				/>
				下载附件
			</label>
			<p>
				发信必须同时获得业务角色的发送权限；授权后可在写信窗口选择发件邮箱。
			</p>
			<div>
				<Button
					disabled={
						!ownerId ||
						!recipientId ||
						ownerId === recipientId ||
						save.isPending
					}
					onClick={() =>
						save.mutate({
							ownerId,
							recipientId,
							canRead,
							canSend,
							canDownload: canRead && canDownload,
							version: grant?.version ?? 0,
						})
					}
				>
					保存邮箱授权
				</Button>
			</div>
		</div>
	);
}

function MailboxAdministration({
	overview,
	viewer,
	refresh,
}: {
	overview: Overview;
	viewer: RouterOutputs["access"]["me"];
	refresh: () => Promise<unknown>;
}) {
	const [ownerId, setOwnerId] = useState(viewer.userId);
	const [recipientId, setRecipientId] = useState("");
	const grant = overview.mailboxGrants.find(
		(entry) => entry.ownerId === ownerId && entry.recipientId === recipientId,
	);
	return (
		<Card variant="settings">
			<CardHeader>
				<CardTitle>邮箱独立授权</CardTitle>
				<CardDescription>
					客户、联系人和团队权限不会赋予邮箱访问权。只有邮箱所有者或工作区所有者可以授权。
				</CardDescription>
			</CardHeader>
			<CardContent>
				<div className="flex flex-col gap-4">
					<Field>
						<FieldLabel>邮箱所有者</FieldLabel>
						<Select value={ownerId} onValueChange={setOwnerId}>
							<SelectTrigger aria-label="邮箱所有者">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectGroup>
									{overview.members
										.filter(
											(member) =>
												!member.user.disabledAt &&
												(viewer.systemRole === "owner" ||
													member.userId === viewer.userId),
										)
										.map((member) => (
											<SelectItem key={member.userId} value={member.userId}>
												{member.user.name} · {member.user.email}
											</SelectItem>
										))}
								</SelectGroup>
							</SelectContent>
						</Select>
					</Field>
					<Field>
						<FieldLabel>授权给</FieldLabel>
						<Select value={recipientId} onValueChange={setRecipientId}>
							<SelectTrigger aria-label="邮箱授权成员">
								<SelectValue placeholder="选择成员" />
							</SelectTrigger>
							<SelectContent>
								<SelectGroup>
									{overview.members
										.filter(
											(member) =>
												!member.user.disabledAt && member.userId !== ownerId,
										)
										.map((member) => (
											<SelectItem key={member.userId} value={member.userId}>
												{member.user.name}
											</SelectItem>
										))}
								</SelectGroup>
							</SelectContent>
						</Select>
					</Field>
					{recipientId && recipientId !== ownerId ? (
						<MailboxEditor
							key={`${ownerId}:${recipientId}:${grant?.version ?? 0}`}
							ownerId={ownerId}
							recipientId={recipientId}
							grant={grant}
							refresh={refresh}
						/>
					) : null}
				</div>
			</CardContent>
		</Card>
	);
}

function RecordSharing({
	overview,
	refresh,
}: {
	overview: Overview;
	refresh: () => Promise<unknown>;
}) {
	const trpc = useTRPC();
	const [query, setQuery] = useState("");
	const [record, setRecord] = useState<{
		id: string;
		resource: "company" | "contact";
		label: string;
	} | null>(null);
	const [userId, setUserId] = useState("");
	const search = useQuery(
		trpc.search.quick.queryOptions(
			{ q: query },
			{ enabled: query.trim().length >= 2 },
		),
	);
	const shares = useQuery(trpc.access.recordShares.queryOptions());
	const share = useMutation(
		trpc.access.shareRecord.mutationOptions({
			onSuccess: refresh,
			onError: (error) => toast.error(error.message),
		}),
	);
	return (
		<Card variant="settings">
			<CardHeader>
				<CardTitle>明确共享的资料</CardTitle>
				<CardDescription>
					只共享指定记录。请给接收人分配“共享资料查看”角色；不会连带共享该客户的邮件或其他联系人。
				</CardDescription>
			</CardHeader>
			<CardContent>
				<div className="flex flex-col gap-4">
					<Field>
						<FieldLabel>搜索资料</FieldLabel>
						<Input
							value={query}
							onChange={(event) => setQuery(event.target.value)}
							aria-label="搜索共享资料"
							placeholder="输入客户或联系人名称"
						/>
					</Field>
					<div className="flex flex-wrap gap-2">
						{search.data?.hits
							.filter((hit) => hit.kind === "company" || hit.kind === "contact")
							.map((hit) => (
								<Button
									key={hit.id}
									variant={record?.id === hit.id ? "secondary" : "outline"}
									onClick={() =>
										setRecord({
											id: hit.id,
											resource: hit.kind as "company" | "contact",
											label: hit.label,
										})
									}
								>
									{hit.kind === "company" ? "客户" : "联系人"} · {hit.label}
								</Button>
							))}
					</div>
					{record ? <p>已选择：{record.label}</p> : null}
					<Field>
						<FieldLabel>共享给</FieldLabel>
						<Select value={userId} onValueChange={setUserId}>
							<SelectTrigger aria-label="共享资料接收人">
								<SelectValue placeholder="选择成员" />
							</SelectTrigger>
							<SelectContent>
								<SelectGroup>
									{overview.members
										.filter((member) => !member.user.disabledAt)
										.map((member) => (
											<SelectItem key={member.userId} value={member.userId}>
												{member.user.name}
											</SelectItem>
										))}
								</SelectGroup>
							</SelectContent>
						</Select>
					</Field>
					<div>
						<Button
							disabled={!record || !userId || share.isPending}
							onClick={() =>
								record &&
								share.mutate({
									resource: record.resource,
									recordId: record.id,
									userId,
									shared: true,
								})
							}
						>
							共享记录
						</Button>
					</div>
					{shares.data?.map((entry) => (
						<div key={entry.id} className="flex flex-wrap items-center gap-3">
							<span>
								{entry.recordName} →{" "}
								{overview.members.find(
									(member) => member.userId === entry.userId,
								)?.user.name ?? "成员"}
							</span>
							<Button
								variant="outline"
								disabled={share.isPending}
								onClick={() =>
									share.mutate({
										resource: entry.resource as
											| "company"
											| "contact"
											| "followup",
										recordId: entry.recordId,
										userId: entry.userId,
										shared: false,
									})
								}
							>
								撤销共享
							</Button>
						</div>
					))}
				</div>
			</CardContent>
		</Card>
	);
}

export function AccessSettings({
	mode = "roles",
}: {
	mode?: "members" | "roles";
}) {
	const { language } = useLanguage();
	const trpc = useTRPC();
	const inviteControlsId = useId();
	const queryClient = useQueryClient();
	const overview = useQuery({
		...trpc.access.overview.queryOptions(),
		retry: (count, error) => error.data?.code !== "FORBIDDEN" && count < 3,
	});
	const me = useQuery(trpc.access.me.queryOptions());
	const [previewRevision, setPreviewRevision] = useState(0);
	const [email, setEmail] = useState("");
	const [expandedMembers, setExpandedMembers] = useState<string[]>([]);
	const [selectedInviteRoles, setInviteRoleIds] = useState<string[]>([
		"access-sales",
	]);
	const inviteRoleIds = selectedInviteRoles.filter((id) =>
		overview.data?.roles.some((role) => role.id === id && !role.hidden),
	);
	const refresh = async () => {
		setPreviewRevision((current) => current + 1);
		await queryClient.invalidateQueries({ queryKey: trpc.access.pathKey() });
	};
	const initialize = useMutation(
		trpc.access.initialize.mutationOptions({
			onSuccess: refresh,
			onError: (error) => toast.error(error.message),
		}),
	);
	const invite = useMutation(
		trpc.access.invite.mutationOptions({
			onSuccess: async () => {
				setEmail("");
				await refresh();
				toast.success(
					localizeUiText(
						language,
						"邀请已登记，对方使用现有登录入口登录即可加入",
						"Invitation registered. The member can join using the existing sign-in page.",
					),
				);
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const policy = useMutation(
		trpc.access.setEnabled.mutationOptions({
			onSuccess: refresh,
			onError: (error) => toast.error(error.message),
		}),
	);
	if (overview.isPending)
		return (
			<div className="flex items-center gap-2" role="status">
				<Spinner />
				{localizeUiText(
					language,
					"正在读取权限配置…",
					"Loading access settings…",
				)}
			</div>
		);
	if (
		overview.isError &&
		(!overview.data ||
			["FORBIDDEN", "UNAUTHORIZED"].includes(overview.error.data?.code ?? ""))
	)
		return (
			<Alert variant="destructive">
				<AlertDescription>
					{overview.error.data?.code === "FORBIDDEN"
						? localizeUiText(
								language,
								"只有所有者或管理员可以管理权限。",
								"Only an owner or an admin can manage access.",
							)
						: overview.error.message}
				</AlertDescription>
			</Alert>
		);
	const data = overview.data;
	if (!data) return null;
	if (!data.policy)
		return (
			<Card variant="settings">
				<CardHeader>
					<CardTitle>初始化权限管理</CardTitle>
					<CardDescription>
						保留现有角色与邮箱共享，生成兼容角色。初始化后可预览并启用新的数据范围。
					</CardDescription>
				</CardHeader>
				<CardContent>
					<Button
						disabled={initialize.isPending}
						onClick={() => initialize.mutate()}
					>
						初始化配置
					</Button>
				</CardContent>
			</Card>
		);
	if (mode === "members")
		return (
			<SettingsContent width="full">
				<div className="flex flex-col gap-4">
					{data.members.map((member) => (
						<details
							key={member.userId}
							onToggle={(event) => {
								const open = event.currentTarget.open;
								setExpandedMembers((current) =>
									open
										? [...new Set([...current, member.userId])]
										: current.filter((id) => id !== member.userId),
								);
							}}
						>
							<summary>
								{member.user.name} ·{" "}
								{localizeUiText(
									language,
									"管理账号与分配",
									"Manage account and assignments",
								)}
							</summary>
							{expandedMembers.includes(member.userId) && (
								<MemberEditor
									key={`${member.userId}:${data.assignments.find((row) => row.userId === member.userId)?.version ?? 0}:${member.user.disabledAt}`}
									member={member}
									overview={data}
									refresh={refresh}
								/>
							)}
						</details>
					))}
					<CreateAccountCard overview={data} refresh={refresh} />
					<Card variant="settings">
						<CardHeader>
							<CardTitle>
								{localizeUiText(
									language,
									"登记成员邀请",
									"Register member invitation",
								)}
							</CardTitle>
							<CardDescription>
								{localizeUiText(
									language,
									"七天内有效，保留现有登录白名单；这里不会发送邀请邮件。",
									"Valid for seven days. Existing sign-in restrictions remain; no invitation email is sent.",
								)}
							</CardDescription>
						</CardHeader>
						<CardContent>
							<div className="flex flex-col gap-4">
								<Field>
									<FieldLabel>
										{localizeUiText(language, "邮箱", "Email")}
									</FieldLabel>
									<Input
										aria-label={localizeUiText(
											language,
											"邀请邮箱",
											"Invitation email",
										)}
										type="email"
										value={email}
										onChange={(event) => setEmail(event.target.value)}
									/>
								</Field>
								<fieldset>
									<legend>
										{localizeUiText(
											language,
											"加入后的角色",
											"Roles after joining",
										)}
									</legend>
									<div className="flex flex-wrap gap-4">
										{data.roles
											.filter((role) => !role.hidden)
											.map((role) => (
												<label
													key={role.id}
													htmlFor={`${inviteControlsId}-${role.id}`}
													className="flex items-center gap-2"
												>
													<Checkbox
														id={`${inviteControlsId}-${role.id}`}
														checked={inviteRoleIds.includes(role.id)}
														onCheckedChange={(checked) =>
															setInviteRoleIds((current) =>
																checked
																	? [...new Set([...current, role.id])]
																	: current.filter((id) => id !== role.id),
															)
														}
													/>
													{role.name}
												</label>
											))}
									</div>
								</fieldset>
								<div>
									<Button
										disabled={
											!email || !inviteRoleIds.length || invite.isPending
										}
										onClick={() =>
											invite.mutate({
												email,
												roleIds: inviteRoleIds,
												teamIds: [],
											})
										}
									>
										{localizeUiText(
											language,
											"登记邀请",
											"Register invitation",
										)}
									</Button>
								</div>
								{data.invitations.map((invitation) => (
									<p key={invitation.id}>
										{invitation.email} · 有效至{" "}
										{new Date(invitation.expiresAt).toLocaleDateString("zh-CN")}
									</p>
								))}
							</div>
						</CardContent>
					</Card>
				</div>
			</SettingsContent>
		);
	return (
		<SettingsContent width="full">
			<SettingsNotice>
				{data.policy.enabled
					? "细化权限已启用，修改权限后下一次请求立即生效。"
					: "当前沿用现有权限。配置完成后，请在迁移预览中检查影响并启用。"}
			</SettingsNotice>
			<Tabs defaultValue="roles">
				<SettingsTabs
					aria-label={localizeUiText(language, "权限管理", "Access settings")}
					previousLabel={localizeUiText(
						language,
						"向左滚动标签",
						"Scroll tabs left",
					)}
					nextLabel={localizeUiText(
						language,
						"向右滚动标签",
						"Scroll tabs right",
					)}
				>
					<TabsTrigger value="roles">角色权限</TabsTrigger>
					<TabsTrigger value="mailboxes">邮箱授权</TabsTrigger>
					<TabsTrigger value="sharing">资料共享</TabsTrigger>
					<TabsTrigger value="migration">
						{language === "zh" ? "迁移预览" : "Migration preview"}
					</TabsTrigger>
					<TabsTrigger value="audit">操作记录</TabsTrigger>
				</SettingsTabs>

				<TabsContent value="roles">
					<RoleWorkspace overview={data} refresh={refresh} />
				</TabsContent>
				<TabsContent value="mailboxes">
					{me.data ? (
						<MailboxAdministration
							overview={data}
							viewer={me.data}
							refresh={refresh}
						/>
					) : null}
				</TabsContent>
				<TabsContent value="sharing">
					<RecordSharing overview={data} refresh={refresh} />
				</TabsContent>
				<TabsContent value="migration">
					<MailImpactPreview
						key={previewRevision}
						isOwner={me.data?.systemRole === "owner"}
						policyPending={policy.isPending}
						onSwitch={(input) => policy.mutate(input)}
					/>
				</TabsContent>
				<TabsContent value="audit">
					<Card variant="settings">
						<CardHeader>
							<CardTitle>最近操作</CardTitle>
							<CardDescription>保留操作者、时间与变更内容。</CardDescription>
						</CardHeader>
						<CardContent>
							<div className="flex flex-col gap-3">
								{data.audit.map((entry) => (
									<details key={entry.id}>
										<summary>
											{new Date(entry.createdAt).toLocaleString("zh-CN")} ·{" "}
											{data.members.find(
												(member) => member.userId === entry.actorId,
											)?.user.name ?? entry.actorId}{" "}
											· {auditLabels[entry.action] ?? entry.action}
										</summary>
										<pre className="overflow-x-auto whitespace-pre-wrap break-words">
											{JSON.stringify(
												{
													target: entry.targetId,
													before: entry.before
														? JSON.parse(entry.before)
														: null,
													after: entry.after ? JSON.parse(entry.after) : null,
												},
												null,
												2,
											)}
										</pre>
									</details>
								))}
								{!data.audit.length ? (
									<SettingsEmpty>暂无操作记录</SettingsEmpty>
								) : null}
							</div>
						</CardContent>
					</Card>
				</TabsContent>
			</Tabs>
		</SettingsContent>
	);
}

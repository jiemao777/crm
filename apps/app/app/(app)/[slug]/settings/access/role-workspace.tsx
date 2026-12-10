"use client";

import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Input } from "@crm/ui/components/input";
import {
	SettingsActionBar,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { useMountEffect } from "@crm/ui/hooks/use-mount-effect";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { parseAsString, parseAsStringEnum, useQueryStates } from "nuqs";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useTRPC, useTRPCClient } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { RoleEditor } from "./access-settings";
import { roleMembership } from "./role-permission-model";
import { useRoleText } from "./role-workspace-text";

type Overview = RouterOutputs["access"]["overview"];
type Assignment = Overview["assignments"][number];
type Role = Overview["roles"][number];
type Job = {
	userId: string;
	selected: boolean;
	before?: Assignment;
	status: "pending" | "success" | "failed" | "unknown";
	message?: string;
	current?: Assignment;
	blocked?: boolean;
};

function departmentPath(
	teams: Overview["teams"],
	id: string,
	seen = new Set<string>(),
): string {
	const team = teams.find((row) => row.id === id);
	if (!team || seen.has(id)) return "";
	seen.add(id);
	return [
		team.parentId ? departmentPath(teams, team.parentId, seen) : "",
		team.name,
	]
		.filter(Boolean)
		.join(" / ");
}

export function RoleWorkspace({
	overview,
	refresh,
}: {
	overview: Overview;
	refresh: () => Promise<unknown>;
}) {
	const t = useRoleText();
	const trpc = useTRPC();
	const [deleting, setDeleting] = useState<Role | null>(null);
	const visibility = useMutation(
		trpc.access.setRoleHidden.mutationOptions({
			onSuccess: refresh,
			onError: (error) => toast.error(error.message),
		}),
	);
	const remove = useMutation(
		trpc.access.deleteRole.mutationOptions({
			onSuccess: async () => {
				setDeleting(null);
				await refresh();
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const [{ roleView, roleId }, setView] = useQueryStates(
		{
			roleView: parseAsStringEnum(["list", "edit", "members"]).withDefault(
				"list",
			),
			roleId: parseAsString,
		},
		{ history: "push" },
	);
	const role = overview.roles.find((row) => row.id === roleId);
	const go = (view: "list" | "edit" | "members", id?: string) => {
		void setView({ roleView: view, roleId: id ?? null });
	};
	if (roleView !== "list" && roleId && !role)
		return (
			<div>
				<p>
					{t("角色不存在，请返回列表。", "Role not found. Return to the list.")}
				</p>
				<Button onClick={() => go("list")}>
					{t("返回列表", "Back to list")}
				</Button>
			</div>
		);
	if (roleView === "edit")
		return (
			<RoleEditor
				key={roleId ?? "new"}
				role={role}
				overview={overview}
				refresh={refresh}
				onDone={(id) => go(id ? "members" : "list", id)}
			/>
		);
	if (roleView === "members" && role)
		return (
			<RoleMemberWorkspace
				key={role.id}
				role={role}
				overview={overview}
				refresh={refresh}
				onBack={() => go("list")}
			/>
		);
	return (
		<div className="flex flex-col gap-4">
			<SettingsActionBar
				actions={
					<Button onClick={() => go("edit")}>
						{t("新增角色", "New role")}
					</Button>
				}
			/>
			<Table density="settings" surface>
				<TableHeader>
					<TableRow>
						{[
							t("角色", "Role"),
							t("权限项数", "Permissions"),
							t("成员", "Members"),
							t("操作", "Actions"),
						].map((label) => (
							<TableHead key={label}>{label}</TableHead>
						))}
					</TableRow>
				</TableHeader>
				<TableBody>
					{overview.roles.map((row) => {
						const members = overview.members.filter((member) =>
							overview.assignments.some(
								(item) =>
									item.userId === member.userId &&
									item.roleIds.includes(row.id),
							),
						);
						return (
							<TableRow key={row.id}>
								<TableCell>
									{row.name}
									{row.hidden && "（已隐藏）"}
								</TableCell>
								<TableCell>
									{
										new Set(
											row.grants.map(
												(grant) => `${grant.resource}:${grant.action}`,
											),
										).size
									}
								</TableCell>
								<TableCell>
									{members
										.map(
											(member) =>
												`${member.user.name}${member.user.disabledAt ? t("（已停用）", " (disabled)") : ""}`,
										)
										.join("、") || "—"}
									<p>
										{t("成员人数", "Member count")}: {members.length}
									</p>
								</TableCell>
								<TableCell>
									<SettingsRowActions>
										<Button
											variant="link"
											size="sm"
											onClick={() => go("edit", row.id)}
										>
											{t("编辑权限", "Edit permissions")}
										</Button>
										<Button
											variant="link"
											size="sm"
											onClick={() => go("members", row.id)}
										>
											{t("管理成员", "Manage members")}
										</Button>
										{row.id !== "access-legacy" && (
											<>
												<Button
													variant="link"
													size="sm"
													disabled={visibility.isPending}
													onClick={() =>
														visibility.mutate({
															id: row.id,
															version: row.version,
															hidden: !row.hidden,
														})
													}
												>
													{row.hidden ? "恢复显示" : "隐藏角色"}
												</Button>
												<Button
													variant="link"
													size="sm"
													onClick={() => setDeleting(row)}
												>
													删除角色
												</Button>
											</>
										)}
									</SettingsRowActions>
								</TableCell>
							</TableRow>
						);
					})}
				</TableBody>
			</Table>
			<Dialog
				open={!!deleting}
				onOpenChange={(open) => {
					if (!open && !remove.isPending) setDeleting(null);
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>删除「{deleting?.name}」？</DialogTitle>
					</DialogHeader>
					<p>
						角色和字段权限配置将一并删除。审计记录会保留删除前的完整权限配置。
					</p>
					<Button
						variant="outline"
						disabled={remove.isPending}
						onClick={() => setDeleting(null)}
					>
						取消
					</Button>
					<Button
						variant="destructive"
						disabled={remove.isPending}
						onClick={() =>
							deleting &&
							remove.mutate({ id: deleting.id, version: deleting.version })
						}
					>
						确认删除
					</Button>
				</DialogContent>
			</Dialog>
		</div>
	);
}

function RoleMemberWorkspace({
	role,
	overview,
	refresh,
	onBack,
}: {
	role: Role;
	overview: Overview;
	refresh: () => Promise<unknown>;
	onBack: () => void;
}) {
	const t = useRoleText();
	const trpc = useTRPC();
	const client = useTRPCClient();
	const queryClient = useQueryClient();
	const [search, setSearch] = useState("");
	const [adding, setAdding] = useState(false);
	const [selected, setSelected] = useState<string[]>([]);
	const [jobs, setJobs] = useState<Job[]>([]);
	const [running, setRunning] = useState(false);
	const [checking, setChecking] = useState(false);
	const [review, setReview] = useState(false);
	const [replacement, setReplacement] = useState<{
		ids: string[];
		selected: boolean;
	} | null>(null);
	const controlId = useId();
	const stop = useRef(false);
	const busy = useRef(false);
	const jobsRef = useRef(jobs);
	jobsRef.current = jobs;
	useMountEffect(() => {
		const unload = (event: BeforeUnloadEvent) => {
			if (busy.current) {
				event.preventDefault();
				event.returnValue = "";
			}
		};
		const click = (event: MouseEvent) => {
			if (
				busy.current &&
				event.target instanceof Element &&
				event.target.closest("a[href], [role=tab]")
			) {
				event.preventDefault();
				event.stopPropagation();
			}
		};
		const navigation = (window as unknown as { navigation?: EventTarget })
			.navigation;
		const navigate = (event: Event) => {
			if (
				busy.current &&
				(event as Event & { navigationType?: string }).navigationType ===
					"traverse" &&
				event.cancelable
			)
				event.preventDefault();
		};
		window.addEventListener("beforeunload", unload);
		window.addEventListener("click", click, true);
		navigation?.addEventListener("navigate", navigate);
		return () => {
			stop.current = true;
			window.removeEventListener("beforeunload", unload);
			window.removeEventListener("click", click, true);
			navigation?.removeEventListener("navigate", navigate);
		};
	});
	const assignment = (userId: string) =>
		overview.assignments.find((row) => row.userId === userId);
	const eligible = overview.members.filter(
		(member) =>
			!role.hidden &&
			!member.user.disabledAt &&
			!assignment(member.userId)?.roleIds.includes(role.id),
	);
	const matches = (member: Overview["members"][number]) =>
		`${member.user.name} ${member.user.email}`
			.toLowerCase()
			.includes(search.toLowerCase());
	const update = (userId: string, patch: Partial<Job>) =>
		setJobs((current) =>
			current.map((job) =>
				job.userId === userId ? { ...job, ...patch } : job,
			),
		);
	const getLatest = () =>
		client.access.overview.query(undefined, {
			signal: AbortSignal.timeout(10_000),
		});
	const startBatch = (ids: string[], value: boolean) => {
		setJobs(
			[...new Set(ids)].map((userId) => ({
				userId,
				selected: value,
				before: assignment(userId),
				status: "pending",
			})),
		);
		setAdding(false);
		setSelected([]);
		setSearch("");
		setReview(true);
	};
	const prepare = (ids: string[], value: boolean) => {
		if (jobsRef.current.some((job) => job.status !== "success")) {
			setReplacement({ ids, selected: value });
			return;
		}
		startBatch(ids, value);
	};
	const run = async () => {
		if (busy.current) return;
		busy.current = true;
		stop.current = false;
		setRunning(true);
		setReview(false);
		try {
			for (const job of jobsRef.current) {
				if (stop.current) break;
				if (job.status !== "pending") continue;
				try {
					const latestBefore = await getLatest();
					if (stop.current) break;
					const memberBefore = latestBefore.members.find(
						(row) => row.userId === job.userId,
					);
					const assignmentBefore = latestBefore.assignments.find(
						(row) => row.userId === job.userId,
					);
					if (
						!memberBefore ||
						(memberBefore.user.disabledAt && (job.selected || !role.hidden)) ||
						!latestBefore.roles.some((row) => row.id === role.id)
					)
						throw new Error(
							t("账号已停用或不存在", "Account disabled or missing"),
						);
					if (
						(assignmentBefore?.roleIds.includes(role.id) ?? false) ===
						job.selected
					) {
						update(job.userId, {
							status: "success",
							blocked: false,
							message: undefined,
						});
						continue;
					}
					if ((assignmentBefore?.version ?? 0) !== (job.before?.version ?? 0))
						throw new Error(
							t(
								"成员配置已变化，请核对后重试",
								"Member configuration changed; review before retrying",
							),
						);
					await queryClient
						.getMutationCache()
						.build(queryClient, {
							...trpc.access.assign.mutationOptions(),
							networkMode: "always",
							retry: false,
						})
						.execute({
							userId: job.userId,
							roleIds: roleMembership(
								job.before?.roleIds ?? [],
								role.id,
								job.selected,
							),
							teamIds: job.before?.teamIds ?? [],
							managedTeamIds: job.before?.managedTeamIds ?? [],
							version: job.before?.version ?? 0,
						});
					update(job.userId, { status: "success", message: undefined });
				} catch (error) {
					try {
						const latest = await getLatest();
						const current = latest.assignments.find(
							(row) => row.userId === job.userId,
						);
						const achieved =
							(current?.roleIds.includes(role.id) ?? false) === job.selected;
						update(job.userId, {
							status: achieved ? "success" : "failed",
							blocked: false,
							current,
							message: achieved
								? undefined
								: error instanceof Error
									? error.message
									: String(error),
						});
					} catch {
						update(job.userId, {
							status: "unknown",
							message: t("结果待核对", "Result needs checking"),
						});
						stop.current = true;
					}
				}
			}
		} finally {
			busy.current = false;
			setRunning(false);
			try {
				await refresh();
			} catch {}
		}
	};
	const recheck = async () => {
		if (busy.current) return;
		busy.current = true;
		setChecking(true);
		try {
			const latest = await getLatest();
			setJobs((current) =>
				current.map((job) => {
					if (job.status === "success") return job;
					const member = latest.members.find(
						(row) => row.userId === job.userId,
					);
					const next = latest.assignments.find(
						(row) => row.userId === job.userId,
					);
					if ((next?.roleIds.includes(role.id) ?? false) === job.selected)
						return {
							...job,
							status: "success",
							blocked: false,
							message: undefined,
						};
					if (
						!member ||
						(member.user.disabledAt && (job.selected || !role.hidden))
					)
						return {
							...job,
							status: "failed",
							blocked: true,
							message: t("账号已停用或不存在", "Account disabled or missing"),
						};
					return {
						...job,
						current: next,
						blocked: !latest.roles.some((row) => row.id === role.id),
						status: "failed",
						message: job.message,
					};
				}),
			);
			setReview(true);
		} catch (error) {
			setJobs((current) =>
				current.map((job) =>
					job.status === "success"
						? job
						: { ...job, status: "unknown", message: String(error) },
				),
			);
		} finally {
			busy.current = false;
			setChecking(false);
		}
	};
	const confirmRetry = () => {
		setJobs((current) =>
			current.map((job) =>
				job.status === "success"
					? job
					: {
							...job,
							before: job.current,
							status: "pending",
							message: undefined,
						},
			),
		);
		setReview(false);
	};
	const toggleIds = (ids: string[], checked: boolean) =>
		setSelected((current) =>
			checked
				? [...new Set([...current, ...ids])]
				: current.filter((id) => !ids.includes(id)),
		);
	const below = (id: string, seen = new Set<string>()): string[] => {
		if (seen.has(id)) return [];
		seen.add(id);
		return [
			id,
			...overview.teams
				.filter((team) => team.parentId === id)
				.flatMap((team) => below(team.id, seen)),
		];
	};
	const renderTeam = (
		id: string,
		ancestors = new Set<string>(),
	): React.ReactNode => {
		if (ancestors.has(id)) return null;
		const team = overview.teams.find((row) => row.id === id);
		if (!team) return null;
		const children = new Set(below(id));
		const ids = eligible
			.filter((member) =>
				assignment(member.userId)?.teamIds.some((teamId) =>
					children.has(teamId),
				),
			)
			.map((member) => member.userId);
		const chosen = ids.filter((userId) => selected.includes(userId)).length;
		return (
			<details key={id}>
				<summary>{team.name}</summary>
				<label
					htmlFor={`${controlId}-team-${id}`}
					className="flex items-center gap-2"
				>
					<Checkbox
						id={`${controlId}-team-${id}`}
						disabled={!ids.length}
						checked={
							chosen && chosen === ids.length
								? true
								: chosen
									? "indeterminate"
									: false
						}
						onCheckedChange={(value) => toggleIds(ids, value === true)}
					/>
					{t("选择本部门及下级", "Select department and descendants")} (
					{ids.length})
				</label>
				{overview.teams
					.filter((row) => row.parentId === id)
					.map((child) => renderTeam(child.id, new Set([...ancestors, id])))}
			</details>
		);
	};
	const name = (id: string) =>
		overview.members.find((member) => member.userId === id)?.user.name ?? id;
	const describe = (row?: Assignment) =>
		`${t("角色", "Roles")}: ${(row?.roleIds ?? []).map((id) => overview.roles.find((item) => item.id === id)?.name ?? id).join("、") || "—"}; ${t("部门", "Departments")}: ${(row?.teamIds ?? []).map((id) => departmentPath(overview.teams, id)).join("、") || "—"}; ${t("主管部门", "Managed departments")}: ${(row?.managedTeamIds ?? []).map((id) => departmentPath(overview.teams, id)).join("、") || "—"}; v${row?.version ?? 0}`;
	const retryReview = jobs.some(
		(job) => job.status === "failed" || job.status === "unknown",
	);
	return (
		<div className="flex flex-col gap-4">
			<div className="flex flex-wrap gap-2">
				<Button
					variant="outline"
					disabled={running || checking}
					onClick={onBack}
				>
					{t("返回列表", "Back to list")}
				</Button>
				<h2>
					{role.name}
					{role.hidden && "（已隐藏）"}
				</h2>
				<Button
					disabled={role.hidden || running || checking}
					onClick={() => {
						setSearch("");
						setAdding(true);
					}}
				>
					{t("添加成员", "Add members")}
				</Button>
			</div>
			<Input
				aria-label={t("搜索成员", "Search members")}
				placeholder={t("搜索姓名或邮箱", "Search name or email")}
				value={search}
				onChange={(event) => setSearch(event.target.value)}
			/>
			<Table density="settings" surface>
				<TableHeader>
					<TableRow>
						{[
							t("姓名", "Name"),
							t("邮箱", "Email"),
							t("部门", "Departments"),
							t("其他角色", "Other roles"),
							t("状态", "Status"),
							t("操作", "Actions"),
						].map((label) => (
							<TableHead key={label}>{label}</TableHead>
						))}
					</TableRow>
				</TableHeader>
				<TableBody>
					{overview.members
						.filter(
							(member) =>
								assignment(member.userId)?.roleIds.includes(role.id) &&
								matches(member),
						)
						.map((member) => (
							<TableRow key={member.userId}>
								<TableCell>{member.user.name}</TableCell>
								<TableCell>{member.user.email}</TableCell>
								<TableCell>
									{assignment(member.userId)
										?.teamIds.map((id) => departmentPath(overview.teams, id))
										.join("、") || t("未分部门", "No department")}
								</TableCell>
								<TableCell>
									{overview.roles
										.filter(
											(row) =>
												row.id !== role.id &&
												assignment(member.userId)?.roleIds.includes(row.id),
										)
										.map((row) => row.name)
										.join("、") || "—"}
								</TableCell>
								<TableCell>
									{member.user.disabledAt
										? t("已停用", "Disabled")
										: t("正常", "Active")}
								</TableCell>
								<TableCell>
									<Button
										variant="outline"
										disabled={
											(!!member.user.disabledAt && !role.hidden) ||
											running ||
											checking
										}
										onClick={() => prepare([member.userId], false)}
									>
										{t("移出此角色", "Remove from this role")}
									</Button>
								</TableCell>
							</TableRow>
						))}
				</TableBody>
			</Table>
			{!!jobs.length && (
				<section aria-live="polite">
					<h3>{t("分配结果", "Assignment results")}</h3>
					{jobs.map((job) => (
						<p key={job.userId}>
							{name(job.userId)} ·{" "}
							{job.selected
								? t("添加", "Add")
								: t("移出此角色", "Remove from this role")}{" "}
							·{" "}
							{
								{
									pending: t("未处理", "Pending"),
									success: t("成功", "Success"),
									failed: t("失败", "Failed"),
									unknown: t("结果待核对", "Result needs checking"),
								}[job.status]
							}{" "}
							{job.message}
						</p>
					))}
					<div className="flex flex-wrap gap-2">
						{running ? (
							<Button
								variant="outline"
								onClick={() => {
									stop.current = true;
								}}
							>
								{t("停止后续处理", "Stop remaining requests")}
							</Button>
						) : (
							<>
								<Button disabled={checking} onClick={() => void recheck()}>
									{t("核对并准备重试", "Check and prepare retry")}
								</Button>
								{!retryReview &&
									jobs.some((job) => job.status === "pending") && (
										<Button onClick={() => setReview(true)}>
											{t("确认待处理项", "Review pending requests")}
										</Button>
									)}
							</>
						)}
					</div>
				</section>
			)}
			<Dialog open={adding} onOpenChange={setAdding}>
				<DialogContent size="wide" scrollable>
					<DialogHeader>
						<DialogTitle>
							{t("添加成员", "Add members")} · {role.name}
						</DialogTitle>
					</DialogHeader>
					<Input
						aria-label={t("选择器搜索", "Picker search")}
						placeholder={t("搜索姓名或邮箱", "Search name or email")}
						value={search}
						onChange={(event) => setSearch(event.target.value)}
					/>
					<p>
						{t(
							"部门勾选包含全部下级，姓名搜索仅筛选人员列表。",
							"Department selection includes all descendants. Search filters the people list only.",
						)}
					</p>
					<div className="grid gap-4 sm:grid-cols-2">
						<div>
							{overview.teams
								.filter(
									(team) =>
										!team.parentId ||
										!overview.teams.some((row) => row.id === team.parentId),
								)
								.map((team) => renderTeam(team.id))}
							<label
								htmlFor={`${controlId}-unassigned`}
								className="flex items-center gap-2"
							>
								<Checkbox
									id={`${controlId}-unassigned`}
									checked={(() => {
										const ids = eligible
											.filter(
												(member) => !assignment(member.userId)?.teamIds.length,
											)
											.map((member) => member.userId);
										const count = ids.filter((id) =>
											selected.includes(id),
										).length;
										return count && count === ids.length
											? true
											: count
												? "indeterminate"
												: false;
									})()}
									onCheckedChange={(value) =>
										toggleIds(
											eligible
												.filter(
													(member) =>
														!assignment(member.userId)?.teamIds.length,
												)
												.map((member) => member.userId),
											value === true,
										)
									}
								/>
								{t("未分部门", "No department")}
							</label>
						</div>
						<div>
							{overview.members.filter(matches).map((member) => (
								<label
									htmlFor={`${controlId}-member-${member.userId}`}
									className="flex items-center gap-2"
									key={member.userId}
								>
									<Checkbox
										id={`${controlId}-member-${member.userId}`}
										checked={selected.includes(member.userId)}
										disabled={
											!eligible.some((row) => row.userId === member.userId)
										}
										onCheckedChange={(value) =>
											toggleIds([member.userId], value === true)
										}
									/>
									{member.user.name} · {member.user.email}{" "}
									{member.user.disabledAt ? t("（已停用）", " (disabled)") : ""}
									{assignment(member.userId)?.roleIds.includes(role.id)
										? t("（已加入）", " (already added)")
										: ""}
								</label>
							))}
						</div>
					</div>
					<p>
						{t("已选择", "Selected")}: {selected.length}
					</p>
					<ul>
						{selected.map((userId) => (
							<li key={userId} className="flex flex-wrap items-center gap-2">
								<span>{name(userId)}</span>
								<Button
									variant="ghost"
									onClick={() => toggleIds([userId], false)}
									aria-label={`${t("取消选择", "Deselect")} ${name(userId)}`}
								>
									{t("取消选择", "Deselect")}
								</Button>
							</li>
						))}
					</ul>
					<div className="flex flex-wrap gap-2">
						<Button variant="outline" onClick={() => setSelected([])}>
							{t("清空", "Clear")}
						</Button>
						<Button variant="outline" onClick={() => setAdding(false)}>
							{t("取消", "Cancel")}
						</Button>
						<Button
							disabled={!selected.length}
							onClick={() => prepare(selected, true)}
						>
							{t("下一步", "Next")}
						</Button>
					</div>
				</DialogContent>
			</Dialog>
			<Dialog open={review} onOpenChange={setReview}>
				<DialogContent size="wide" scrollable>
					<DialogHeader>
						<DialogTitle>
							{t("确认成员分配", "Confirm role assignments")} · {role.name}
						</DialogTitle>
					</DialogHeader>
					<p>
						{t(
							"逐人保存，已成功项不会重复提交。只增减当前角色，保留其他角色、部门和主管关系。",
							"Requests save individually. Successful requests are not repeated. Other roles, departments and management remain intact.",
						)}
					</p>
					{jobs
						.filter((job) => job.status !== "success")
						.map((job) => (
							<div key={job.userId}>
								<p>
									{name(job.userId)} ·{" "}
									{job.selected
										? t("添加", "Add")
										: t("移出此角色", "Remove from this role")}
								</p>
								<p>
									{t("原配置", "Original")}: {describe(job.before)}
								</p>
								{retryReview && (
									<p>
										{t("当前配置", "Current")}: {describe(job.current)}
									</p>
								)}
							</div>
						))}
					<div className="flex flex-wrap gap-2">
						<Button variant="outline" onClick={() => setReview(false)}>
							{t("取消", "Cancel")}
						</Button>
						{retryReview ? (
							<Button
								disabled={jobs.some(
									(job) =>
										job.status !== "success" &&
										(job.status === "unknown" || job.blocked),
								)}
								onClick={confirmRetry}
							>
								{t(
									"接受当前配置，准备重试",
									"Accept current configuration for retry",
								)}
							</Button>
						) : (
							<Button
								disabled={
									running || !jobs.some((job) => job.status === "pending")
								}
								onClick={() => void run()}
							>
								{t("确认逐人提交", "Confirm individual requests")}
							</Button>
						)}
					</div>
				</DialogContent>
			</Dialog>
			<Dialog
				open={replacement !== null}
				onOpenChange={(open) => {
					if (!open) setReplacement(null);
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							{t("替换未完成批次", "Replace unfinished batch")}
						</DialogTitle>
					</DialogHeader>
					<p>
						{t(
							"新批次会替换当前未完成的处理记录，已完成的授权会保留。继续？",
							"Replace the unfinished batch record? Completed assignments will remain.",
						)}
					</p>
					<div className="flex flex-wrap gap-2">
						<Button variant="outline" onClick={() => setReplacement(null)}>
							{t("取消", "Cancel")}
						</Button>
						<Button
							onClick={() => {
								if (!replacement) return;
								startBatch(replacement.ids, replacement.selected);
								setReplacement(null);
							}}
						>
							{t("确认替换", "Confirm replacement")}
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</div>
	);
}

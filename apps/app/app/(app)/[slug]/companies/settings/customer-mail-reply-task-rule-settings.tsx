"use client";

import {
	customerMailReplyTaskEffectiveTime,
	customerMailReplyTaskRuleSaveInput,
} from "@crm/db/customer-mail-reply-task-contracts";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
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
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useId, useRef, useState } from "react";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { customerTaskRuleAccess, useAccess } from "@/lib/use-access";
import {
	CustomerFollowTaskTargetEditor,
	type FollowTaskTarget,
} from "./customer-follow-task-target-editor";

type Rule = Omit<
	RouterOutputs["customerSettings"]["mailReplyTaskRules"]["rows"][number],
	"effectiveTime"
> & { effectiveTime: unknown };

export { RuleEditor as CustomerMailReplyTaskRuleEditor };

export function CustomerMailReplyTaskRuleSettings() {
	const access = useAccess();
	const permission = access.permission;
	const { read, manage } = customerTaskRuleAccess(permission);
	if (access.pending) return <p>正在读取权限…</p>;
	if (!read)
		return (
			<Alert>
				<AlertDescription>{access.reason}</AlertDescription>
				<Button variant="outline" onClick={() => void access.retry()}>
					重试
				</Button>
			</Alert>
		);
	return <Rules key={JSON.stringify(permission)} manage={manage} />;
}

function Rules({ manage }: { manage: boolean }) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const [page, setPage] = useState(1);
	const [search, setSearch] = useState("");
	const [q, setQ] = useState("");
	const searchId = useId();
	const [editing, setEditing] = useState<Rule | "new" | null>(null);
	const [removing, setRemoving] = useState<Rule | null>(null);
	const [error, setError] = useState<string | null>(null);
	const lock = useRef(false);
	const [working, setWorking] = useState(false);
	const remove = useMutation(
		trpc.customerSettings.deleteMailReplyTaskRule.mutationOptions(),
	);
	const busy = working || remove.isPending;
	const query = useQuery({
		...trpc.customerSettings.mailReplyTaskRules.queryOptions({
			page,
			pageSize: 50,
			q,
		}),
		retry: false,
	});
	const invalidate = () =>
		client.invalidateQueries({
			queryKey: trpc.customerSettings.mailReplyTaskRules.pathKey(),
		});
	const deleteRule = async () => {
		if (!manage || !removing || lock.current || query.isError) return;
		lock.current = true;
		setWorking(true);
		setError(null);
		try {
			await remove.mutateAsync({ id: removing.id, version: removing.version });
			setRemoving(null);
			if (page > 1 && query.data?.rows.length === 1) setPage(page - 1);
			await invalidate();
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
			if (
				failure instanceof TRPCClientError &&
				["CONFLICT", "FORBIDDEN", "UNAUTHORIZED", "NOT_FOUND"].includes(
					failure.data?.code,
				)
			) {
				setRemoving(null);
				await Promise.allSettled([
					invalidate(),
					client.invalidateQueries({ queryKey: trpc.access.me.pathKey() }),
				]);
			}
		} finally {
			lock.current = false;
			setWorking(false);
		}
	};
	return (
		<Card>
			<CardHeader>
				<CardTitle>邮件回复任务规则</CardTitle>
				<Button
					disabled={!manage || busy || query.isError}
					onClick={() => {
						if (!lock.current) setEditing("new");
					}}
				>
					新建任务规则
				</Button>
			</CardHeader>
			<CardContent>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						if (lock.current || busy) return;
						setEditing(null);
						setRemoving(null);
						setQ(search.trim());
						setPage(1);
					}}
				>
					<Field>
						<FieldLabel htmlFor={searchId}>规则名称或描述</FieldLabel>
						<Input
							id={searchId}
							value={search}
							maxLength={500}
							disabled={busy}
							onChange={(event) => setSearch(event.target.value)}
						/>
						<Button type="submit" disabled={busy}>
							搜索
						</Button>
					</Field>
				</form>
				{error && (
					<Alert>
						<AlertDescription>{error}</AlertDescription>
					</Alert>
				)}
				{query.isPending ? (
					<p>正在读取规则…</p>
				) : query.isError ? (
					<Alert>
						<AlertDescription>{query.error.message}</AlertDescription>
						<Button variant="outline" onClick={() => void query.refetch()}>
							重试
						</Button>
					</Alert>
				) : (
					<>
						<SimpleTable
							columns={[
								{ header: "规则名称" },
								{ header: "描述" },
								{ header: "启用" },
								{ header: "回复期限" },
								{ header: "创建人" },
								{ header: "创建时间" },
								{ header: "最后修改时间" },
								{ header: "操作" },
							]}
						>
							{query.data.rows.map((row: Rule) => (
								<SimpleTableRow key={row.id}>
									<TableCell>
										{row.name}
										{row.targetInvalid && <p>条件配置无效，请修复</p>}
										{!customerMailReplyTaskEffectiveTime.safeParse(
											row.effectiveTime,
										).success && <p>生效时段配置无效，请编辑修复</p>}
									</TableCell>
									<TableCell>{row.description}</TableCell>
									<TableCell>{row.enabled ? "已启用" : "已停用"}</TableCell>
									<TableCell>
										{Math.floor(row.deadlineMinutes / 60)} 小时{" "}
										{row.deadlineMinutes % 60} 分钟
									</TableCell>
									<TableCell>{row.creator?.name ?? "—"}</TableCell>
									<TableCell>
										{new Date(row.createdAt).toLocaleString("zh-CN")}
									</TableCell>
									<TableCell>
										{new Date(row.updatedAt).toLocaleString("zh-CN")}
									</TableCell>
									<TableCell>
										<Button
											variant="ghost"
											disabled={!manage || busy}
											onClick={() => {
												if (!lock.current) setEditing(row);
											}}
										>
											编辑
										</Button>
										<Button
											variant="ghost"
											disabled={!manage || busy}
											onClick={() => {
												setError(null);
												setRemoving(row);
											}}
										>
											删除
										</Button>
									</TableCell>
								</SimpleTableRow>
							))}
						</SimpleTable>
						{!query.data.rows.length && (
							<p>{q ? "暂无符合搜索条件的规则" : "暂无邮件回复任务规则"}</p>
						)}
						<Button
							variant="outline"
							disabled={busy || page === 1 || query.isFetching}
							onClick={() => setPage(page - 1)}
						>
							上一页
						</Button>
						<Button
							variant="outline"
							disabled={
								busy || page * 50 >= query.data.total || query.isFetching
							}
							onClick={() => setPage(page + 1)}
						>
							下一页
						</Button>
					</>
				)}
				{editing && manage && !query.isError && (
					<RuleEditor
						key={editing === "new" ? "new" : `${editing.id}-${editing.version}`}
						row={editing === "new" ? null : editing}
						close={() => setEditing(null)}
						saved={async () => {
							setEditing(null);
							await invalidate();
						}}
					/>
				)}
				<Dialog
					open={!!removing && manage && !query.isError}
					onOpenChange={(open) => {
						if (!open && !busy && !lock.current) setRemoving(null);
					}}
				>
					<DialogContent>
						<DialogHeader>
							<DialogTitle>删除任务规则</DialogTitle>
							<DialogDescription>
								删除「{removing?.name}」后，待执行任务会取消，已完成记录保留。
							</DialogDescription>
						</DialogHeader>
						<DialogFooter>
							<Button
								variant="outline"
								disabled={busy}
								onClick={() => setRemoving(null)}
							>
								取消
							</Button>
							<Button
								variant="destructive"
								disabled={busy}
								onClick={() => void deleteRule()}
							>
								删除
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			</CardContent>
		</Card>
	);
}

function RuleEditor({
	row,
	close,
	saved,
	onCloseAutoFocus,
}: {
	row: Rule | null;
	close: () => void;
	saved: () => Promise<void>;
	onCloseAutoFocus?: (event: Event) => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const options = useQuery({
		...trpc.customerSettings.mailReplyTaskRuleOptions.queryOptions(),
		retry: false,
		refetchInterval: 15000,
	});
	const save = useMutation(
		trpc.customerSettings.saveMailReplyTaskRule.mutationOptions(),
	);
	const id = useId();
	const [name, setName] = useState(row?.name ?? "");
	const [description, setDescription] = useState(row?.description ?? "");
	const [enabled, setEnabled] = useState(row?.enabled ?? false);
	const [filterAutoReplies, setFilterAutoReplies] = useState(
		row?.filterAutoReplies ?? false,
	);
	const [roles, setRoles] = useState(row?.roleIds ?? []);
	const [members, setMembers] = useState(row?.memberIds ?? []);
	const [executorMode, setExecutorMode] = useState<"ROLE" | "MEMBER">(
		row?.executorMode ?? "ROLE",
	);
	const [target, setTarget] = useState<FollowTaskTarget>(
		row?.target ?? { mode: "ALL" },
	);
	const persistedTime: unknown = row?.effectiveTime;
	const storedTime =
		customerMailReplyTaskEffectiveTime.safeParse(persistedTime);
	const [hours, setHours] = useState(
		row ? String(Math.floor(row.deadlineMinutes / 60)) : "",
	);
	const [minutes, setMinutes] = useState(
		row ? String(row.deadlineMinutes % 60) : "0",
	);
	const [reminder, setReminder] = useState(
		row ? String(row.reminderMinutes) : "",
	);
	const [timeZone, setTimeZone] = useState(
		storedTime.success ? storedTime.data.timeZone : "",
	);
	const [weekdays, setWeekdays] = useState<number[]>(
		storedTime.success ? storedTime.data.weekdays : [],
	);
	const [startTime, setStartTime] = useState(
		storedTime.success ? storedTime.data.start : "",
	);
	const [endTime, setEndTime] = useState(
		storedTime.success ? storedTime.data.end : "",
	);
	const [error, setError] = useState<string | null>(null);
	const [stale, setStale] = useState(false);
	const [invalidTarget, setInvalidTarget] = useState(
		row?.targetInvalid ?? false,
	);
	const lock = useRef(false);
	const selectedExecutors = executorMode === "ROLE" ? roles : members;
	const availableExecutors =
		executorMode === "ROLE" ? options.data?.roles : options.data?.members;
	const invalidExecutors = availableExecutors
		? selectedExecutors.filter(
				(selected) =>
					!availableExecutors.some((option) => option.id === selected),
			)
		: [];
	const submit = async () => {
		if (
			lock.current ||
			stale ||
			invalidTarget ||
			!options.data ||
			options.isError ||
			!selectedExecutors.length ||
			invalidExecutors.length
		)
			return;
		lock.current = true;
		setError(null);
		try {
			const values = {
				name,
				description,
				enabled,
				executors:
					executorMode === "ROLE"
						? { mode: "ROLE" as const, roleIds: roles }
						: { mode: "MEMBER" as const, memberIds: members },
				target,
				taskType: "REPLY_EMAIL" as const,
				filterAutoReplies,
				deadline: { hours: Number(hours), minutes: Number(minutes) },
				reminderMinutes: Number(reminder),
				effectiveTime: { timeZone, weekdays, start: startTime, end: endTime },
			};
			const validated = customerMailReplyTaskRuleSaveInput.safeParse(
				row
					? { ...values, mode: "update", id: row.id, version: row.version }
					: { ...values, mode: "create" },
			);
			if (!validated.success) {
				setError(
					validated.error.issues
						.map((issue) => {
							const condition = issue.path.indexOf("conditions");
							const position =
								condition >= 0 ? issue.path[condition + 1] : undefined;
							return typeof position === "number"
								? `条件 ${position + 1}：${issue.message}`
								: issue.message;
						})
						.join("；"),
				);
				return;
			}
			await save.mutateAsync(validated.data);
			await saved();
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
			if (
				failure instanceof TRPCClientError &&
				["CONFLICT", "FORBIDDEN", "UNAUTHORIZED", "NOT_FOUND"].includes(
					failure.data?.code,
				)
			) {
				setStale(true);
				await Promise.allSettled([
					client.invalidateQueries({
						queryKey: trpc.customerSettings.taskRules.pathKey(),
					}),
					client.invalidateQueries({
						queryKey: trpc.customerSettings.mailReplyTaskRules.pathKey(),
					}),
					client.invalidateQueries({ queryKey: trpc.access.me.pathKey() }),
				]);
			}
		} finally {
			lock.current = false;
		}
	};
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !save.isPending) close();
			}}
		>
			<DialogContent scrollable onCloseAutoFocus={onCloseAutoFocus}>
				<DialogHeader>
					<DialogTitle>
						{row ? "编辑任务规则" : "新建邮件回复任务规则"}
					</DialogTitle>
					<DialogDescription>
						收到符合条件的客户邮件后，按指定期限提醒执行人回复。
					</DialogDescription>
				</DialogHeader>
				<form
					onSubmit={(event) => {
						event.preventDefault();
						void submit();
					}}
				>
					<FieldGroup>
						<Field orientation="horizontal">
							<Checkbox
								id={`${id}-auto-filter`}
								checked={filterAutoReplies}
								disabled={save.isPending || stale}
								onCheckedChange={(value) =>
									setFilterAutoReplies(value === true)
								}
							/>
							<FieldLabel htmlFor={`${id}-auto-filter`}>
								过滤自动回复
							</FieldLabel>
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-name`}>规则名称</FieldLabel>
							<Input
								id={`${id}-name`}
								required
								maxLength={500}
								value={name}
								disabled={save.isPending}
								onChange={(event) => setName(event.target.value)}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-description`}>描述</FieldLabel>
							<Textarea
								id={`${id}-description`}
								maxLength={10000}
								value={description}
								disabled={save.isPending}
								onChange={(event) => setDescription(event.target.value)}
							/>
						</Field>
						<Field orientation="horizontal">
							<Checkbox
								id={`${id}-enabled`}
								checked={enabled}
								disabled={save.isPending}
								onCheckedChange={(value) => setEnabled(value === true)}
							/>
							<FieldLabel htmlFor={`${id}-enabled`}>启用规则</FieldLabel>
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-hours`}>回复期限（小时）</FieldLabel>
							<Input
								id={`${id}-hours`}
								type="number"
								required
								min={0}
								max={35791394}
								step={1}
								value={hours}
								disabled={save.isPending || stale}
								onChange={(event) => setHours(event.target.value)}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-minutes`}>
								回复期限（分钟）
							</FieldLabel>
							<Input
								id={`${id}-minutes`}
								type="number"
								required
								min={0}
								max={59}
								step={1}
								value={minutes}
								disabled={save.isPending || stale}
								onChange={(event) => setMinutes(event.target.value)}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-reminder`}>
								截止前提醒（分钟）
							</FieldLabel>
							<Input
								id={`${id}-reminder`}
								type="number"
								required
								min={0}
								max={2147483647}
								step={1}
								value={reminder}
								disabled={save.isPending || stale}
								onChange={(event) => setReminder(event.target.value)}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-timezone`}>
								生效时区（例如 Asia/Shanghai）
							</FieldLabel>
							<Input
								id={`${id}-timezone`}
								type="text"
								required
								maxLength={100}
								value={timeZone}
								disabled={save.isPending || stale}
								onChange={(event) => setTimeZone(event.target.value)}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-start`}>生效开始时间</FieldLabel>
							<Input
								id={`${id}-start`}
								type="time"
								required
								value={startTime}
								disabled={save.isPending || stale}
								onChange={(event) => setStartTime(event.target.value)}
							/>
						</Field>
						<Field>
							<FieldLabel htmlFor={`${id}-end`}>生效结束时间</FieldLabel>
							<Input
								id={`${id}-end`}
								type="time"
								required
								value={endTime}
								disabled={save.isPending || stale}
								onChange={(event) => setEndTime(event.target.value)}
							/>
						</Field>
						<Field>
							<FieldLabel>生效星期</FieldLabel>
							{["周一", "周二", "周三", "周四", "周五", "周六", "周日"].map(
								(label, index) => (
									<Field key={label} orientation="horizontal">
										<Checkbox
											id={`${id}-weekday-${index}`}
											checked={weekdays.includes(index + 1)}
											disabled={save.isPending || stale}
											onCheckedChange={(checked) =>
												setWeekdays((current) =>
													checked === true
														? [...new Set([...current, index + 1])]
														: current.filter((day) => day !== index + 1),
												)
											}
										/>
										<FieldLabel htmlFor={`${id}-weekday-${index}`}>
											{label}
										</FieldLabel>
									</Field>
								),
							)}
						</Field>
						{invalidTarget && (
							<Alert>
								<AlertDescription>
									原条件配置无效，请重新配置后保存。
								</AlertDescription>
								<Button
									type="button"
									variant="outline"
									disabled={save.isPending || stale}
									onClick={() => {
										setTarget({ mode: "ALL" });
										setInvalidTarget(false);
									}}
								>
									重新配置客户条件
								</Button>
							</Alert>
						)}
						{options.data && !options.isError && !invalidTarget && (
							<CustomerFollowTaskTargetEditor
								target={target}
								change={setTarget}
								stages={options.data.stages}
								businessTypes={options.data.businessTypes}
								sources={options.data.sources}
								disabled={save.isPending}
							/>
						)}
						<Field>
							<FieldLabel htmlFor={`${id}-executor-mode`}>
								执行人范围
							</FieldLabel>
							<Select
								value={executorMode}
								disabled={save.isPending || stale}
								onValueChange={(value) => {
									if (value === "ROLE" || value === "MEMBER")
										setExecutorMode(value);
								}}
							>
								<SelectTrigger id={`${id}-executor-mode`}>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectGroup>
										<SelectItem value="ROLE">角色</SelectItem>
										<SelectItem value="MEMBER">同事</SelectItem>
									</SelectGroup>
								</SelectContent>
							</Select>
						</Field>
						{options.isPending ? (
							<p>正在读取执行人…</p>
						) : options.isError ? (
							<Alert>
								<AlertDescription>{options.error.message}</AlertDescription>
								<Button
									type="button"
									variant="outline"
									onClick={() => void options.refetch()}
								>
									重试
								</Button>
							</Alert>
						) : (
							(executorMode === "ROLE"
								? options.data.roles
								: options.data.members
							).map((role) => (
								<Field key={role.id} orientation="horizontal">
									<Checkbox
										id={`${id}-${role.id}`}
										checked={(executorMode === "ROLE"
											? roles
											: members
										).includes(role.id)}
										disabled={save.isPending || stale}
										onCheckedChange={(value) =>
											(executorMode === "ROLE" ? setRoles : setMembers)(
												(current) =>
													value === true
														? [...new Set([...current, role.id])]
														: current.filter((roleId) => roleId !== role.id),
											)
										}
									/>
									<FieldLabel htmlFor={`${id}-${role.id}`}>
										{role.name}
									</FieldLabel>
								</Field>
							))
						)}
						{invalidExecutors.length > 0 && (
							<Alert>
								<AlertDescription>
									已选择的执行人范围中有 {invalidExecutors.length}{" "}
									项已失效，请移除后重新选择。
								</AlertDescription>
								<Button
									type="button"
									variant="outline"
									disabled={save.isPending || stale}
									onClick={() =>
										(executorMode === "ROLE" ? setRoles : setMembers)(
											(current) =>
												current.filter(
													(selected) => !invalidExecutors.includes(selected),
												),
										)
									}
								>
									移除失效选择
								</Button>
							</Alert>
						)}
						{error && (
							<Alert>
								<AlertDescription>{error}</AlertDescription>
							</Alert>
						)}
						{stale && <p>规则或权限已变化，请关闭后重新读取规则再编辑。</p>}
					</FieldGroup>
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={save.isPending}
							onClick={close}
						>
							取消
						</Button>
						<Button
							type="submit"
							disabled={
								save.isPending ||
								stale ||
								!name.trim() ||
								!selectedExecutors.length ||
								invalidTarget ||
								invalidExecutors.length > 0 ||
								!options.data ||
								options.isError
							}
						>
							保存
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

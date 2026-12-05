"use client";

import { customerMailReplyTaskEffectiveTime } from "@crm/db/customer-mail-reply-task-contracts";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import {
	SettingsActionBar,
	SettingsEmpty,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { Switch } from "@crm/ui/components/switch";
import { TableCell } from "@crm/ui/components/table";
import { TablePagination } from "@crm/ui/components/table-pagination";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { Fragment, useId, useRef, useState } from "react";
import { useTablePaginationLabels } from "@/components/data-table/localized-data-table";
import { taskRuleStatusUpdate } from "@/lib/customer-task-rule-status";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { customerTaskRuleAccess, useAccess } from "@/lib/use-access";
import { CustomerFollowTaskRuleEditor } from "./customer-follow-task-rule-settings";
import { CustomerMailReplyTaskRuleEditor } from "./customer-mail-reply-task-rule-settings";

type Entry = RouterOutputs["customerSettings"]["taskRules"]["rows"][number];
type TaskType = Entry["taskType"];
type Editing = Entry | { taskType: TaskType; rule: null };

export function CustomerTaskRuleSettings({
	standalone = false,
}: {
	standalone?: boolean;
} = {}) {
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
	return (
		<Rules
			key={JSON.stringify(permission)}
			manage={manage}
			standalone={standalone}
		/>
	);
}

function Rules({
	manage,
	standalone,
}: {
	manage: boolean;
	standalone: boolean;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(standalone ? 20 : 50);
	const pagination = useTablePaginationLabels();
	const [search, setSearch] = useState("");
	const [q, setQ] = useState("");
	const searchId = useId();
	const taskTypeId = useId();
	const [taskType, setTaskType] = useState<TaskType>("FOLLOW_CUSTOMER");
	const [editing, setEditing] = useState<Editing | null>(null);
	const [removing, setRemoving] = useState<Entry | null>(null);
	const [error, setError] = useState<string | null>(null);
	const lock = useRef(false);
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const [working, setWorking] = useState(false);
	const removeFollow = useMutation(
		trpc.customerSettings.deleteFollowTaskRule.mutationOptions(),
	);
	const removeMail = useMutation(
		trpc.customerSettings.deleteMailReplyTaskRule.mutationOptions(),
	);
	const saveFollow = useMutation(
		trpc.customerSettings.saveFollowTaskRule.mutationOptions(),
	);
	const saveMail = useMutation(
		trpc.customerSettings.saveMailReplyTaskRule.mutationOptions(),
	);
	const query = useQuery({
		...trpc.customerSettings.taskRules.queryOptions({ page, pageSize, q }),
		retry: false,
	});
	const busy = working || removeFollow.isPending || removeMail.isPending;
	const invalidate = () =>
		Promise.all([
			client.invalidateQueries({
				queryKey: trpc.customerSettings.taskRules.pathKey(),
			}),
			client.invalidateQueries({
				queryKey: trpc.customerSettings.followTaskRules.pathKey(),
			}),
			client.invalidateQueries({
				queryKey: trpc.customerSettings.mailReplyTaskRules.pathKey(),
			}),
		]);
	const saved = async () => {
		setEditing(null);
		await invalidate();
	};
	const commit = async (action: () => Promise<void>) => {
		if (!manage || lock.current || query.isError) return;
		lock.current = true;
		setWorking(true);
		setError(null);
		try {
			await action();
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
	const deleteRule = () =>
		commit(async () => {
			if (!removing) return;
			const input = { id: removing.rule.id, version: removing.rule.version };
			if (removing.taskType === "FOLLOW_CUSTOMER")
				await removeFollow.mutateAsync(input);
			else await removeMail.mutateAsync(input);
			setRemoving(null);
			if (page > 1 && query.data?.rows.length === 1) setPage(page - 1);
		});
	const toggleRule = (entry: Entry, enabled: boolean) =>
		commit(async () => {
			const input = taskRuleStatusUpdate(entry, enabled);
			if (input.taskType === "FOLLOW_CUSTOMER")
				await saveFollow.mutateAsync(input);
			else await saveMail.mutateAsync(input);
		});
	const controls = (
		<div className={standalone ? "flex flex-wrap items-end gap-2" : "contents"}>
			<Field
				orientation={standalone ? "horizontal" : "vertical"}
				className={standalone ? "w-auto" : undefined}
			>
				<FieldLabel htmlFor={taskTypeId}>任务类型</FieldLabel>
				<Select
					value={taskType}
					disabled={!manage || busy || query.isError}
					onValueChange={(value) => {
						if (value === "FOLLOW_CUSTOMER" || value === "REPLY_EMAIL")
							setTaskType(value);
					}}
				>
					<SelectTrigger id={taskTypeId}>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="FOLLOW_CUSTOMER">跟进客户</SelectItem>
						<SelectItem value="REPLY_EMAIL">回复邮件</SelectItem>
					</SelectContent>
				</Select>
			</Field>
			<Button
				disabled={!manage || busy || query.isError}
				aria-haspopup="dialog"
				onClick={(event) => {
					if (lock.current) return;
					rememberTrigger(event.currentTarget);
					setEditing({ taskType, rule: null });
				}}
			>
				新建任务规则
			</Button>
		</div>
	);
	const RowActions = standalone ? SettingsRowActions : Fragment;
	const empty = q ? "暂无符合搜索条件的规则" : "暂无任务规则";
	return (
		<Card variant={standalone ? "settings" : "default"}>
			{standalone ? (
				<SettingsActionBar actions={controls}>
					<p className="text-muted-foreground">
						设置跟进客户的频率和回复邮件的时限，停用规则会取消该规则下的待执行任务。
					</p>
				</SettingsActionBar>
			) : (
				<CardHeader>
					<CardTitle>任务规则</CardTitle>
					{controls}
				</CardHeader>
			)}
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
					<Field
						orientation={standalone ? "horizontal" : "vertical"}
						className={standalone ? "w-fit max-w-full flex-wrap" : undefined}
					>
						<FieldLabel htmlFor={searchId}>规则名称或描述</FieldLabel>
						<Input
							id={searchId}
							className={standalone ? "w-52 max-w-full" : undefined}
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
							density={standalone ? "settings" : undefined}
							columns={[
								{ header: "规则名称" },
								{ header: "描述" },
								{ header: standalone ? "任务类型" : "类型" },
								{ header: "创建人" },
								{ header: "创建时间" },
								{ header: "最后修改时间" },
								{ header: "启用状态" },
								{ header: "操作", align: standalone ? "right" : undefined },
							]}
						>
							{query.data.rows.map((entry: Entry) => (
								<SimpleTableRow key={`${entry.taskType}:${entry.rule.id}`}>
									<TableCell>
										{entry.rule.name}
										{entry.rule.targetInvalid && <p>条件配置无效，请修复</p>}
										{entry.taskType === "REPLY_EMAIL" &&
											!customerMailReplyTaskEffectiveTime.safeParse(
												entry.rule.effectiveTime,
											).success && <p>生效时段配置无效，请编辑修复</p>}
									</TableCell>
									<TableCell>{entry.rule.description}</TableCell>
									<TableCell>
										{entry.taskType === "FOLLOW_CUSTOMER"
											? "跟进客户"
											: "回复邮件"}
									</TableCell>
									<TableCell>{entry.rule.creator?.name ?? "—"}</TableCell>
									<TableCell>
										{new Date(entry.rule.createdAt).toLocaleString("zh-CN")}
									</TableCell>
									<TableCell>
										{new Date(entry.rule.updatedAt).toLocaleString("zh-CN")}
									</TableCell>
									<TableCell>
										{standalone ? (
											<Switch
												aria-label={`${entry.rule.name}启用状态`}
												checked={entry.rule.enabled}
												disabled={!manage || busy}
												onCheckedChange={(value) =>
													void toggleRule(entry, value)
												}
											/>
										) : entry.rule.enabled ? (
											"已启用"
										) : (
											"已停用"
										)}
									</TableCell>
									<TableCell className={standalone ? "text-right" : undefined}>
										<RowActions>
											<Button
												variant={standalone ? "link" : "ghost"}
												size={standalone ? "sm" : "default"}
												disabled={!manage || busy}
												onClick={(event) => {
													if (lock.current) return;
													rememberTrigger(event.currentTarget);
													setEditing(entry);
												}}
											>
												编辑
											</Button>
											<Button
												variant={standalone ? "destructive-link" : "ghost"}
												size={standalone ? "sm" : "default"}
												disabled={!manage || busy}
												onClick={(event) => {
													if (!lock.current) {
														rememberTrigger(event.currentTarget);
														setError(null);
														setRemoving(entry);
													}
												}}
											>
												删除
											</Button>
										</RowActions>
									</TableCell>
								</SimpleTableRow>
							))}
							{standalone && !query.data.rows.length && (
								<SimpleTableRow>
									<TableCell colSpan={8}>
										<SettingsEmpty>{empty}</SettingsEmpty>
									</TableCell>
								</SimpleTableRow>
							)}
						</SimpleTable>
						{!standalone && !query.data.rows.length && <p>{empty}</p>}
						{standalone ? (
							<TablePagination
								variant="pages"
								alignment="end"
								labels={pagination}
								total={query.data.total}
								pageSize={pageSize}
								page={page}
								totalPages={Math.max(1, Math.ceil(query.data.total / pageSize))}
								loading={busy || query.isFetching}
								onPageChange={(next) => {
									if (!lock.current) setPage(next);
								}}
								onPageSizeChange={(size) => {
									if (lock.current) return;
									setPageSize(size);
									setPage(1);
								}}
							/>
						) : (
							<>
								<p>
									共 {query.data.total} 条规则，第 {page} 页
								</p>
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
					</>
				)}
				{editing &&
					manage &&
					!query.isError &&
					(editing.taskType === "FOLLOW_CUSTOMER" ? (
						<CustomerFollowTaskRuleEditor
							key={
								editing.rule
									? `${editing.rule.id}-${editing.rule.version}`
									: "new-follow"
							}
							row={editing.rule}
							close={() => setEditing(null)}
							saved={saved}
							onCloseAutoFocus={restoreFocus}
						/>
					) : (
						<CustomerMailReplyTaskRuleEditor
							key={
								editing.rule
									? `${editing.rule.id}-${editing.rule.version}`
									: "new-mail"
							}
							row={
								editing.rule
									? {
											...editing.rule,
											effectiveTime: editing.rule.effectiveTime,
										}
									: null
							}
							close={() => setEditing(null)}
							saved={saved}
							onCloseAutoFocus={restoreFocus}
						/>
					))}
				<Dialog
					open={!!removing && manage && !query.isError}
					onOpenChange={(open) => {
						if (!open && !busy && !lock.current) setRemoving(null);
					}}
				>
					<DialogContent onCloseAutoFocus={restoreFocus}>
						<DialogHeader>
							<DialogTitle>删除任务规则</DialogTitle>
							<DialogDescription>
								删除「{removing?.rule.name}
								」后，待执行任务会取消，已完成记录保留。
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

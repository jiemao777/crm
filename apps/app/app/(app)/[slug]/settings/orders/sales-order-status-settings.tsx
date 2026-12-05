"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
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
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import {
	SettingsActionBar,
	SettingsEmpty,
	SettingsNotice,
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
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
	ORDER_STATUSES,
	orderStatusLabel,
} from "@/components/crm/order-status";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";

type Status = RouterOutputs["salesOrderSettings"]["get"]["statuses"][number];
type Draft = Omit<Status, "id" | "sortOrder"> & {
	id?: string;
	sortOrder: string;
};

export function SalesOrderStatusSettings() {
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const query = useQuery(trpc.salesOrderSettings.get.queryOptions());
	const [draft, setDraft] = useState<Draft | null>(null);
	const [removing, setRemoving] = useState<Status | null>(null);
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const refreshSettings = () =>
		client.invalidateQueries({
			queryKey: trpc.salesOrderSettings.get.pathKey(),
		});
	const refreshOrders = () =>
		Promise.all([
			refreshSettings(),
			client.invalidateQueries({
				queryKey: trpc.deals.orderStatusOptions.pathKey(),
			}),
			client.invalidateQueries({ queryKey: trpc.deals.orderList.pathKey() }),
			client.invalidateQueries({ queryKey: trpc.deals.orders.pathKey() }),
			client.invalidateQueries({ queryKey: trpc.deals.order.pathKey() }),
		]);
	const save = useMutation(
		trpc.salesOrderSettings.saveStatus.mutationOptions({
			onSuccess: async () => {
				setDraft(null);
				await refreshOrders();
			},
			onError: refreshSettings,
		}),
	);
	const remove = useMutation(
		trpc.salesOrderSettings.deleteStatus.mutationOptions({
			onSuccess: async () => {
				setRemoving(null);
				await refreshOrders();
			},
			onError: refreshSettings,
		}),
	);
	const transition = useMutation(
		trpc.salesOrderSettings.setTransition.mutationOptions({
			onSettled: refreshSettings,
		}),
	);

	if (query.isPending) return <p role="status">正在读取销售订单设置…</p>;
	if (query.isError)
		return (
			<Alert>
				<AlertDescription>{query.error.message}</AlertDescription>
				<Button
					variant="outline"
					size="sm"
					onClick={() => void query.refetch()}
				>
					重试
				</Button>
			</Alert>
		);

	const { statuses, blocked, canManage } = query.data;
	const blockedByOrigin = new Map<string, Set<string>>();
	for (const { fromId, toId } of blocked) {
		const destinations = blockedByOrigin.get(fromId);
		if (destinations) destinations.add(toId);
		else blockedByOrigin.set(fromId, new Set([toId]));
	}
	const busy = save.isPending || remove.isPending || transition.isPending;

	return (
		<div className="grid min-w-0 gap-6">
			<section className="grid min-w-0 gap-3" aria-label="状态列表">
				<SettingsNotice>
					状态名称显示在订单上。排序值越小越靠前。同一阶段可以对应多个状态。
				</SettingsNotice>
				{canManage && (
					<SettingsActionBar
						actions={
							<Button
								disabled={busy}
								onClick={(event) => {
									rememberTrigger(event.currentTarget);
									save.reset();
									setDraft({
										version: 0,
										name: "",
										phase: "DRAFT",
										sortOrder: String(
											Math.min(
												2147483647,
												(statuses.at(-1)?.sortOrder ?? -1) + 1,
											),
										),
									});
								}}
							>
								新增状态
							</Button>
						}
					/>
				)}
				<Table density="settings" surface>
					<TableHeader>
						<TableRow>
							<TableHead scope="col">状态名称</TableHead>
							<TableHead scope="col">对应阶段</TableHead>
							<TableHead scope="col">排序值</TableHead>
							{canManage && (
								<TableHead scope="col" className="text-right">
									操作
								</TableHead>
							)}
						</TableRow>
					</TableHeader>
					<TableBody>
						{statuses.length === 0 && (
							<TableRow>
								<TableCell colSpan={canManage ? 4 : 3}>
									<SettingsEmpty>暂无订单状态</SettingsEmpty>
								</TableCell>
							</TableRow>
						)}
						{statuses.map((status) => (
							<TableRow key={status.id}>
								<TableCell className="max-w-48 whitespace-normal wrap-anywhere">
									{status.name}
								</TableCell>
								<TableCell>
									{orderStatusLabel(status.phase, language)}
								</TableCell>
								<TableCell>{status.sortOrder}</TableCell>
								{canManage && (
									<TableCell className="text-right">
										<SettingsRowActions>
											<Button
												variant="link"
												size="sm"
												disabled={busy}
												onClick={(event) => {
													rememberTrigger(event.currentTarget);
													save.reset();
													setDraft({
														...status,
														sortOrder: String(status.sortOrder),
													});
												}}
											>
												编辑
											</Button>
											<Button
												variant="destructive-link"
												size="sm"
												disabled={busy}
												onClick={(event) => {
													rememberTrigger(event.currentTarget);
													remove.reset();
													setRemoving(status);
												}}
											>
												删除
											</Button>
										</SettingsRowActions>
									</TableCell>
								)}
							</TableRow>
						))}
					</TableBody>
				</Table>
			</section>
			<section
				className="grid min-w-0 gap-3"
				aria-labelledby="order-transition-title"
			>
				<SettingsActionBar>
					<h2 id="order-transition-title">状态流转规则</h2>
				</SettingsActionBar>
				<SettingsNotice>
					从左侧状态流转到上方状态，默认允许。取消勾选可禁止该组合，修改立即保存。
				</SettingsNotice>
				{transition.error && (
					<Alert variant="destructive">
						<AlertDescription>{transition.error.message}</AlertDescription>
					</Alert>
				)}
				{statuses.length < 2 ? (
					<SettingsEmpty>至少需要两个状态才能设置流转规则。</SettingsEmpty>
				) : (
					<Table aria-label="订单状态流转矩阵" density="settings" surface>
						<TableHeader>
							<TableRow>
								<TableHead scope="col" className="sticky left-0 z-10 bg-card">
									当前状态 / 目标状态
								</TableHead>
								{statuses.map(({ id, name }) => (
									<TableHead
										key={id}
										scope="col"
										className="min-w-20 max-w-36 whitespace-normal wrap-anywhere text-center"
									>
										{name}
									</TableHead>
								))}
							</TableRow>
						</TableHeader>
						<TableBody>
							{statuses.map((from) => (
								<TableRow key={from.id}>
									<th
										scope="row"
										className="sticky left-0 z-10 max-w-36 bg-card px-2 text-left font-medium wrap-anywhere"
									>
										{from.name}
									</th>
									{statuses.map((to) => {
										const isCurrent = from.id === to.id;
										const allowed = !blockedByOrigin.get(from.id)?.has(to.id);
										return (
											<TableCell className="text-center" key={to.id}>
												{isCurrent ? (
													"—"
												) : (
													<Checkbox
														className="mx-auto"
														aria-label={`从${from.name}到${to.name}`}
														checked={allowed}
														disabled={!canManage || busy}
														onCheckedChange={(checked) =>
															transition.mutate({
																fromId: from.id,
																toId: to.id,
																allowed: checked === true,
																expectedAllowed: allowed,
															})
														}
													/>
												)}
											</TableCell>
										);
									})}
								</TableRow>
							))}
						</TableBody>
					</Table>
				)}
			</section>
			<Dialog
				open={!!draft && canManage}
				onOpenChange={(open) => {
					if (!open && !save.isPending) setDraft(null);
				}}
			>
				{draft && (
					<DialogContent scrollable onCloseAutoFocus={restoreFocus}>
						<DialogHeader>
							<DialogTitle>{draft.id ? "编辑状态" : "新增状态"}</DialogTitle>
							<DialogDescription>
								对应阶段用于订单分类，修改时会同步此状态下的订单阶段。
							</DialogDescription>
						</DialogHeader>
						<form
							className="grid gap-4"
							onSubmit={(event) => {
								event.preventDefault();
								if (
									canManage &&
									!busy &&
									draft.name.trim() &&
									draft.sortOrder.trim()
								)
									save.mutate({ ...draft, sortOrder: Number(draft.sortOrder) });
							}}
						>
							<FieldGroup>
								<Field>
									<FieldLabel htmlFor="order-status-name">状态名称</FieldLabel>
									<Input
										id="order-status-name"
										required
										maxLength={100}
										value={draft.name}
										disabled={busy}
										onChange={(event) =>
											setDraft({ ...draft, name: event.target.value })
										}
									/>
								</Field>
								<Field>
									<FieldLabel htmlFor="order-status-phase">对应阶段</FieldLabel>
									<Select
										value={draft.phase}
										disabled={busy}
										onValueChange={(value) => {
											const phase = ORDER_STATUSES.find(
												(item) => item.value === value,
											)?.value;
											if (phase) setDraft({ ...draft, phase });
										}}
									>
										<SelectTrigger id="order-status-phase">
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											{ORDER_STATUSES.map(({ value }) => (
												<SelectItem key={value} value={value}>
													{orderStatusLabel(value, language)}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</Field>
								<Field>
									<FieldLabel htmlFor="order-status-sort">排序值</FieldLabel>
									<Input
										id="order-status-sort"
										type="number"
										required
										min={0}
										max={2147483647}
										step={1}
										value={draft.sortOrder}
										disabled={busy}
										onChange={(event) =>
											setDraft({ ...draft, sortOrder: event.target.value })
										}
									/>
								</Field>
							</FieldGroup>
							{save.error && (
								<Alert variant="destructive">
									<AlertDescription>{save.error.message}</AlertDescription>
								</Alert>
							)}
							<DialogFooter>
								<Button
									type="button"
									variant="outline"
									disabled={busy}
									onClick={() => setDraft(null)}
								>
									取消
								</Button>
								<Button disabled={busy} type="submit">
									保存
								</Button>
							</DialogFooter>
						</form>
					</DialogContent>
				)}
			</Dialog>
			<Dialog
				open={!!removing && canManage}
				onOpenChange={(open) => {
					if (!open && !remove.isPending) setRemoving(null);
				}}
			>
				{removing && (
					<DialogContent onCloseAutoFocus={restoreFocus}>
						<DialogHeader>
							<DialogTitle>删除状态</DialogTitle>
							<DialogDescription>
								删除「{removing.name}
								」会移除相关流转规则。已有订单保留原阶段，仍可在「全部」中查看。
							</DialogDescription>
						</DialogHeader>
						{remove.error && (
							<Alert variant="destructive">
								<AlertDescription>{remove.error.message}</AlertDescription>
							</Alert>
						)}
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
								onClick={() =>
									remove.mutate({
										id: removing.id,
										version: removing.version,
									})
								}
							>
								确认删除
							</Button>
						</DialogFooter>
					</DialogContent>
				)}
			</Dialog>
		</div>
	);
}

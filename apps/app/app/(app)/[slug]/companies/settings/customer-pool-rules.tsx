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
	SettingsActionBar,
	SettingsEmpty,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import {
	CustomerPoolRuleTargetPicker,
	type PoolRuleTarget,
} from "./customer-pool-rule-target-picker";

type Rule = RouterOutputs["customerSettings"]["poolRules"]["rows"][number];

function localDate(value: string | Date) {
	const date = new Date(value);
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}T${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}:${String(date.getSeconds()).padStart(2, "0")}`;
}

export function CustomerPoolRules({
	read,
	manage,
}: {
	read: boolean;
	manage: boolean;
}) {
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const id = useId();
	const [page, setPage] = useState(1);
	const [editing, setEditing] = useState<Rule | "new" | null>(null);
	const [removing, setRemoving] = useState<Rule | null>(null);
	const [name, setName] = useState("");
	const [days, setDays] = useState("");
	const [start, setStart] = useState("");
	const [target, setTarget] = useState<PoolRuleTarget | null>(null);
	const [enabled, setEnabled] = useState(false);
	const [working, setWorking] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const lock = useRef(false);
	const query = useQuery({
		...trpc.customerSettings.poolRules.queryOptions({
			page,
			pageSize: 20,
			q: "",
		}),
		enabled: read,
	});
	const save = useMutation(
		trpc.customerSettings.savePoolRule.mutationOptions(),
	);
	const toggle = useMutation(
		trpc.customerSettings.togglePoolRule.mutationOptions(),
	);
	const remove = useMutation(
		trpc.customerSettings.deletePoolRule.mutationOptions(),
	);
	const valid =
		name.trim().length > 0 &&
		name.trim().length <= 500 &&
		/^\d+$/.test(days) &&
		Number(days) > 0 &&
		Number(days) <= 2147483647 &&
		Number.isInteger(Number(days)) &&
		target !== null &&
		start !== "" &&
		Number.isFinite(new Date(start).getTime());
	const action = async (mode: "save" | "delete" | "toggle", row?: Rule) => {
		if (
			lock.current ||
			!read ||
			!manage ||
			(mode === "save" && (!editing || !valid)) ||
			(mode === "delete" && !removing) ||
			(mode === "toggle" && !row)
		)
			return;
		lock.current = true;
		setWorking(true);
		setError(null);
		try {
			if (mode === "toggle" && row)
				await toggle.mutateAsync({
					id: row.id,
					version: row.version,
					enabled: !row.enabled,
				});
			if (mode === "delete" && removing)
				await remove.mutateAsync({
					id: removing.id,
					version: removing.version,
				});
			if (mode === "save" && editing && target) {
				const data = {
					name: name.trim(),
					enabled,
					target,
					condition: { kind: "NO_CONTACT" as const, days: Number(days) },
					startsAt: new Date(start).toISOString(),
				};
				await save.mutateAsync(
					editing === "new"
						? { mode: "create", ...data }
						: {
								mode: "update",
								id: editing.id,
								version: editing.version,
								...data,
							},
				);
			}
			await client.invalidateQueries({
				queryKey: trpc.customerSettings.pathKey(),
			});
			if (mode === "delete" && page > 1 && query.data?.rows.length === 1)
				setPage(page - 1);
			setEditing(null);
			setRemoving(null);
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
		} finally {
			lock.current = false;
			setWorking(false);
		}
	};
	const open = (row: Rule | "new") => {
		setName(row === "new" ? "" : row.name);
		setDays(row === "new" ? "" : String(row.days));
		setStart(row === "new" ? "" : localDate(row.startsAt));
		setTarget(row === "new" ? null : row.target);
		setEnabled(row === "new" ? false : row.enabled);
		setError(null);
		setEditing(row);
	};
	const scope = (value: PoolRuleTarget) =>
		value.kind === "GROUP"
			? value.groupId === null
				? zh
					? localizeUiText(language, "未分组")
					: "Ungrouped"
				: zh
					? localizeUiText(language, "分组")
					: "Group"
			: value.kind === "STAGE"
				? value.stageId === null
					? zh
						? localizeUiText(language, "无阶段")
						: "No stage"
					: zh
						? localizeUiText(language, "客户阶段")
						: "Customer stage"
				: zh
					? localizeUiText(language, "私海客群")
					: "Private segment";
	return (
		<section className="grid min-w-0 gap-4">
			<SettingsActionBar
				actions={
					<Button
						type="button"
						disabled={
							!read ||
							!manage ||
							working ||
							editing !== null ||
							removing !== null
						}
						onClick={(event) => {
							rememberTrigger(event.currentTarget);
							open("new");
						}}
					>
						{zh ? localizeUiText(language, "添加规则") : "Add rule"}
					</Button>
				}
			>
				<h2>
					{zh
						? localizeUiText(language, "移入公海规则")
						: "Automatic release rules"}
				</h2>
			</SettingsActionBar>
			{query.isPending && (
				<p>
					{zh ? localizeUiText(language, "正在加载规则…") : "Loading rules…"}
				</p>
			)}
			{query.isError && (
				<Alert>
					<AlertDescription>{query.error.message}</AlertDescription>
					<Button
						type="button"
						variant="outline"
						disabled={working || query.isFetching}
						onClick={() => {
							void query.refetch();
						}}
					>
						{zh ? localizeUiText(language, "重试") : "Retry"}
					</Button>
				</Alert>
			)}
			{read && !query.isError && query.data && (
				<>
					<SimpleTable
						density="settings"
						columns={[
							{
								header: zh ? localizeUiText(language, "启用状态") : "Enabled",
							},
							{
								header: zh ? localizeUiText(language, "规则名称") : "Rule name",
							},
							{
								header: zh ? localizeUiText(language, "移入条件") : "Condition",
							},
							{ header: zh ? localizeUiText(language, "生效客群") : "Scope" },
							{
								header: zh
									? localizeUiText(language, "开始时间")
									: "Start time",
							},
							{
								align: "right",
								header: zh ? localizeUiText(language, "操作") : "Actions",
							},
						]}
					>
						{query.data.rows.map((row) => (
							<SimpleTableRow key={row.id}>
								<TableCell>
									<Checkbox
										checked={row.enabled}
										aria-label={
											zh
												? localizeUiText(language, {
														parts: ["启用 ", ""],
														values: [row.name],
													})
												: `Enable ${row.name}`
										}
										disabled={
											!read ||
											!manage ||
											working ||
											editing !== null ||
											removing !== null
										}
										onCheckedChange={() => {
											void action("toggle", row);
										}}
									/>
								</TableCell>
								<TableCell>{row.name}</TableCell>
								<TableCell>
									{zh
										? localizeUiText(language, {
												parts: ["", "天未联系"],
												values: [row.days],
											})
										: `No contact for ${row.days} days`}
								</TableCell>
								<TableCell>
									{row.targetName ??
										((row.target.kind === "GROUP" &&
											row.target.groupId === null) ||
										(row.target.kind === "STAGE" && row.target.stageId === null)
											? scope(row.target)
											: zh
												? localizeUiText(language, "当前范围不可用")
												: "Scope unavailable")}
								</TableCell>
								<TableCell>
									{new Date(row.startsAt).toLocaleString(language)}
								</TableCell>
								<TableCell className="text-right">
									<SettingsRowActions>
										<Button
											type="button"
											variant="link"
											size="sm"
											disabled={
												!read ||
												!manage ||
												working ||
												editing !== null ||
												removing !== null
											}
											onClick={(event) => {
												rememberTrigger(event.currentTarget);
												open(row);
											}}
										>
											{zh ? localizeUiText(language, "编辑") : "Edit"}
										</Button>
										<Button
											type="button"
											variant="destructive-link"
											size="sm"
											disabled={
												!read ||
												!manage ||
												working ||
												editing !== null ||
												removing !== null
											}
											onClick={(event) => {
												rememberTrigger(event.currentTarget);

												setError(null);
												setRemoving(row);
											}}
										>
											{zh ? localizeUiText(language, "删除") : "Delete"}
										</Button>
									</SettingsRowActions>
								</TableCell>
							</SimpleTableRow>
						))}
						{query.data.rows.length === 0 && (
							<SimpleTableRow>
								<TableCell colSpan={6}>
									<SettingsEmpty>
										{zh ? localizeUiText(language, "暂无数据") : "No rules"}
									</SettingsEmpty>
								</TableCell>
							</SimpleTableRow>
						)}
					</SimpleTable>

					{query.data.total > 20 && (
						<SettingsActionBar
							actions={
								<>
									<Button
										type="button"
										variant="outline"
										disabled={
											working ||
											editing !== null ||
											removing !== null ||
											page <= 1
										}
										onClick={() => setPage(page - 1)}
									>
										{zh ? localizeUiText(language, "上一页") : "Previous"}
									</Button>
									<span>
										{page} / {Math.ceil(query.data.total / 20)}
									</span>
									<Button
										type="button"
										variant="outline"
										disabled={
											working ||
											editing !== null ||
											removing !== null ||
											page * 20 >= query.data.total
										}
										onClick={() => setPage(page + 1)}
									>
										{zh ? localizeUiText(language, "下一页") : "Next"}
									</Button>
								</>
							}
						/>
					)}
				</>
			)}
			{error && editing === null && removing === null && (
				<Alert>
					<AlertDescription>{error}</AlertDescription>
				</Alert>
			)}
			<Dialog
				open={editing !== null}
				onOpenChange={(next) => {
					if (!next && !working) setEditing(null);
				}}
			>
				<DialogContent onCloseAutoFocus={restoreFocus} scrollable>
					<DialogHeader>
						<DialogTitle>
							{zh
								? editing === "new"
									? localizeUiText(language, "添加移入公海规则")
									: localizeUiText(language, "编辑移入公海规则")
								: editing === "new"
									? "Add release rule"
									: "Edit release rule"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(language, "设置移入条件、生效范围和开始时间。")
								: "Set the release condition, scope and start time."}
						</DialogDescription>
					</DialogHeader>
					<form
						id={`${id}-form`}
						onSubmit={(event) => {
							event.preventDefault();
							void action("save");
						}}
					>
						<FieldGroup>
							<Field>
								<FieldLabel htmlFor={`${id}-name`}>
									{zh ? localizeUiText(language, "规则名称") : "Rule name"}
								</FieldLabel>
								<Input
									id={`${id}-name`}
									value={name}
									maxLength={500}
									disabled={!manage || working}
									onChange={(event) => setName(event.target.value)}
								/>
							</Field>
							<CustomerPoolRuleTargetPicker
								key={editing === "new" ? "new" : editing?.id}
								value={target}
								onChange={setTarget}
								disabled={!manage || working}
							/>
							<Field>
								<FieldLabel htmlFor={`${id}-days`}>
									{zh
										? localizeUiText(language, "未联系天数")
										: "Days without contact"}
								</FieldLabel>
								<Input
									id={`${id}-days`}
									inputMode="numeric"
									value={days}
									disabled={!manage || working}
									onChange={(event) => setDays(event.target.value)}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor={`${id}-start`}>
									{zh ? localizeUiText(language, "开始时间") : "Start time"}
								</FieldLabel>
								<Input
									id={`${id}-start`}
									type="datetime-local"
									step={1}
									value={start}
									disabled={!manage || working}
									onChange={(event) => setStart(event.target.value)}
								/>
							</Field>
							<Field orientation="horizontal">
								<Checkbox
									id={`${id}-enabled`}
									checked={enabled}
									disabled={!manage || working}
									onCheckedChange={(next) => setEnabled(next === true)}
								/>
								<FieldLabel htmlFor={`${id}-enabled`}>
									{zh ? localizeUiText(language, "启用规则") : "Enable rule"}
								</FieldLabel>
							</Field>
						</FieldGroup>
					</form>
					{error && (
						<Alert>
							<AlertDescription>{error}</AlertDescription>
						</Alert>
					)}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={working}
							onClick={() => setEditing(null)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							type="submit"
							form={`${id}-form`}
							disabled={!read || !manage || working || !valid}
						>
							{working
								? zh
									? localizeUiText(language, "正在保存…")
									: "Saving…"
								: zh
									? localizeUiText(language, "保存")
									: "Save"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			<Dialog
				open={removing !== null}
				onOpenChange={(next) => {
					if (!next && !working) setRemoving(null);
				}}
			>
				<DialogContent onCloseAutoFocus={restoreFocus}>
					<DialogHeader>
						<DialogTitle>
							{zh
								? localizeUiText(language, "删除移入公海规则")
								: "Delete release rule"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(language, {
										parts: ["确定删除“", "”？"],
										values: [removing?.name ?? ""],
									})
								: `Delete “${removing?.name ?? ""}”?`}
						</DialogDescription>
					</DialogHeader>
					{error && (
						<Alert>
							<AlertDescription>{error}</AlertDescription>
						</Alert>
					)}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={working}
							onClick={() => setRemoving(null)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							type="button"
							disabled={!read || !manage || working}
							onClick={() => {
								void action("delete");
							}}
						>
							{working
								? zh
									? localizeUiText(language, "正在删除…")
									: "Deleting…"
								: zh
									? localizeUiText(language, "删除")
									: "Delete"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</section>
	);
}

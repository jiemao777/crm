"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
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
	CustomerPoolMemberPicker,
	type PoolMemberSelection,
} from "./customer-pool-member-picker";

type Limit =
	RouterOutputs["customerSettings"]["poolClaimLimits"]["rows"][number];
const periods = ["DAY", "WEEK", "MONTH", "YEAR"] as const;

export function CustomerPoolClaimLimits({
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
	const [editing, setEditing] = useState<Limit | "new" | null>(null);
	const [removing, setRemoving] = useState<Limit | null>(null);
	const [members, setMembers] = useState<PoolMemberSelection[]>([]);
	const [quantity, setQuantity] = useState("1");
	const [period, setPeriod] = useState<Limit["period"] | "">("");
	const [working, setWorking] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const lock = useRef(false);
	const query = useQuery({
		...trpc.customerSettings.poolClaimLimits.queryOptions({
			page,
			pageSize: 20,
			q: "",
		}),
		enabled: read,
	});
	const save = useMutation(
		trpc.customerSettings.savePoolClaimLimit.mutationOptions(),
	);
	const remove = useMutation(
		trpc.customerSettings.deletePoolClaimLimit.mutationOptions(),
	);
	const selectedPeriod = periods.find((value) => value === period);
	const valid =
		selectedPeriod !== undefined &&
		/^\d+$/.test(quantity) &&
		Number.isInteger(Number(quantity)) &&
		Number(quantity) > 0 &&
		Number(quantity) <= 2147483647 &&
		(editing !== "new" || members.length > 0);
	const label = (value: Limit["period"]) =>
		(zh
			? {
					DAY: localizeUiText(language, "每日"),
					WEEK: localizeUiText(language, "每周"),
					MONTH: localizeUiText(language, "每月"),
					YEAR: localizeUiText(language, "每年"),
				}
			: { DAY: "Daily", WEEK: "Weekly", MONTH: "Monthly", YEAR: "Yearly" })[
			value
		];
	const submit = async (deleting: boolean) => {
		if (
			lock.current ||
			!read ||
			!manage ||
			(deleting ? !removing : !editing || !valid)
		)
			return;
		lock.current = true;
		setWorking(true);
		setError(null);
		try {
			if (deleting && removing)
				await remove.mutateAsync({
					id: removing.id,
					version: removing.version,
				});
			else if (editing === "new" && selectedPeriod)
				await save.mutateAsync({
					mode: "create",
					userIds: members.map((member) => member.id),
					quantity: Number(quantity),
					period: selectedPeriod,
				});
			else if (editing && editing !== "new" && selectedPeriod)
				await save.mutateAsync({
					mode: "update",
					id: editing.id,
					version: editing.version,
					quantity: Number(quantity),
					period: selectedPeriod,
				});
			await client.invalidateQueries({
				queryKey: trpc.customerSettings.pathKey(),
			});
			if (deleting && page > 1 && query.data?.rows.length === 1)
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

							setMembers([]);
							setQuantity("1");
							setPeriod("");
							setError(null);
							setEditing("new");
						}}
					>
						{zh ? localizeUiText(language, "添加") : "Add"}
					</Button>
				}
			>
				<h2>
					{zh
						? localizeUiText(language, "公海客户领取上限")
						: "Public pool claim limits"}
				</h2>
			</SettingsActionBar>
			<p>
				{zh
					? localizeUiText(language, "未设置领取上限的成员，领取数量不受限制。")
					: "Members without a configured limit can claim an unlimited number of customers."}
			</p>
			{query.isPending && (
				<p>{zh ? localizeUiText(language, "正在加载…") : "Loading…"}</p>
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
								header: zh ? localizeUiText(language, "指定成员") : "Member",
							},
							{
								header: zh
									? localizeUiText(language, "领取上限")
									: "Claim limit",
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
									{row.user.name}
									{row.user.disabledAt
										? zh
											? localizeUiText(language, "（已停用）")
											: " (disabled)"
										: ""}
								</TableCell>
								<TableCell>
									{label(row.period)} {row.quantity}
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
												removing !== null ||
												row.user.disabledAt !== null
											}
											onClick={(event) => {
												rememberTrigger(event.currentTarget);

												setQuantity(String(row.quantity));
												setPeriod(row.period);
												setError(null);
												setEditing(row);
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
								<TableCell colSpan={3}>
									<SettingsEmpty>
										{zh ? localizeUiText(language, "暂无数据") : "No limits"}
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
			<Dialog
				open={editing !== null}
				onOpenChange={(open) => {
					if (!open && !working) setEditing(null);
				}}
			>
				<DialogContent onCloseAutoFocus={restoreFocus} scrollable>
					<DialogHeader>
						<DialogTitle>
							{zh
								? editing === "new"
									? localizeUiText(language, "添加领取上限")
									: localizeUiText(language, "编辑领取上限")
								: editing === "new"
									? "Add claim limit"
									: "Edit claim limit"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(language, "设置指定成员的领取数量和周期。")
								: "Set the claim quantity and period for selected members."}
						</DialogDescription>
					</DialogHeader>
					<form
						id={`${id}-form`}
						onSubmit={(event) => {
							event.preventDefault();
							void submit(false);
						}}
					>
						<FieldGroup>
							{editing === "new" ? (
								<CustomerPoolMemberPicker
									value={members}
									onChange={setMembers}
									read={read}
									disabled={!manage || working}
								/>
							) : (
								<p>{editing?.user.name}</p>
							)}
							<Field>
								<FieldLabel htmlFor={`${id}-quantity`}>
									{zh ? localizeUiText(language, "领取数量") : "Quantity"}
								</FieldLabel>
								<Input
									id={`${id}-quantity`}
									inputMode="numeric"
									value={quantity}
									disabled={!read || !manage || working}
									onChange={(event) => setQuantity(event.target.value)}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor={`${id}-period`}>
									{zh ? localizeUiText(language, "周期") : "Period"}
								</FieldLabel>
								<Select
									value={period}
									disabled={!read || !manage || working}
									onValueChange={(value) => {
										const nextPeriod = periods.find(
											(candidate) => candidate === value,
										);
										if (nextPeriod) setPeriod(nextPeriod);
									}}
								>
									<SelectTrigger id={`${id}-period`}>
										<SelectValue
											placeholder={
												zh
													? localizeUiText(language, "选择周期")
													: "Select period"
											}
										/>
									</SelectTrigger>
									<SelectContent>
										<SelectGroup>
											{periods.map((value) => (
												<SelectItem key={value} value={value}>
													{label(value)}
												</SelectItem>
											))}
										</SelectGroup>
									</SelectContent>
								</Select>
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
				onOpenChange={(open) => {
					if (!open && !working) setRemoving(null);
				}}
			>
				<DialogContent onCloseAutoFocus={restoreFocus}>
					<DialogHeader>
						<DialogTitle>
							{zh
								? localizeUiText(language, "删除领取上限")
								: "Delete claim limit"}
						</DialogTitle>
						<DialogDescription>
							{zh
								? localizeUiText(language, {
										parts: ["删除 ", " 的领取上限？删除后领取数量不受限制。"],
										values: [removing?.user.name ?? ""],
									})
								: `Delete the claim limit for ${removing?.user.name ?? ""}? Claims will be unlimited.`}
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
								void submit(true);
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

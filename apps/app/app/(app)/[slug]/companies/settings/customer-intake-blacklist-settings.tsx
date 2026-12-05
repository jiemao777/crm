"use client";

import { grantScopes } from "@crm/db/access-policy";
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
import { localeFor } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useAccess } from "@/lib/use-access";

type Rule =
	RouterOutputs["customerSettings"]["intakeBlacklistRules"]["rows"][number];

export function CustomerIntakeBlacklistSettings() {
	const access = useAccess();
	const permission = access.permission;
	const privileged =
		!!permission && ["owner", "admin"].includes(permission.systemRole);
	const read =
		!!permission &&
		(privileged ||
			(permission.enabled &&
				grantScopes(permission.grants, "settings", "read").includes("all")));
	const manage =
		!!permission &&
		(privileged ||
			(permission.enabled &&
				grantScopes(permission.grants, "settings", "manage_customer").includes(
					"all",
				)));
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
	return <BlacklistEditor key={JSON.stringify(permission)} manage={manage} />;
}

function BlacklistEditor({ manage }: { manage: boolean }) {
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const trpc = useTRPC();
	const client = useQueryClient();
	const { language } = useLanguage();
	const zh = language !== "en";
	const w = (cn: string, en: string) => (zh ? cn : en);
	const id = useId();
	const [page, setPage] = useState(1);
	const [adding, setAdding] = useState(false);
	const [removing, setRemoving] = useState<Rule | null>(null);
	const [pattern, setPattern] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [working, setWorking] = useState(false);
	const lock = useRef(false);
	const query = useQuery(
		trpc.customerSettings.intakeBlacklistRules.queryOptions({
			q: "",
			page,
			pageSize: 50,
		}),
	);
	const create = useMutation(
		trpc.customerSettings.createIntakeBlacklistRule.mutationOptions(),
	);
	const remove = useMutation(
		trpc.customerSettings.deleteIntakeBlacklistRule.mutationOptions(),
	);
	const submit = async () => {
		if (
			!manage ||
			lock.current ||
			(!removing && (!adding || !pattern.trim() || pattern.trim().length > 320))
		)
			return;
		lock.current = true;
		setWorking(true);
		setError(null);
		try {
			if (removing)
				await remove.mutateAsync({
					id: removing.id,
					version: removing.version,
				});
			else await create.mutateAsync({ pattern: pattern.trim() });
			if (removing && query.data?.rows.length === 1 && page > 1)
				setPage(page - 1);
			if (!removing) setPage(1);
			setAdding(false);
			setRemoving(null);
			await client.invalidateQueries({
				queryKey: trpc.customerSettings.intakeBlacklistRules.pathKey(),
			});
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
						disabled={!manage || working}
						onClick={(event) => {
							rememberTrigger(event.currentTarget);

							setPattern("");
							setError(null);
							setAdding(true);
						}}
					>
						{w("添加到黑名单", "Add to blacklist")}
					</Button>
				}
			>
				<h2>{w("建档黑名单", "Contact creation blacklist")}</h2>
				<p className="text-muted-foreground">
					{w(
						"被加为建档黑名单的邮箱，将无法被公司内同事建档为联系人",
						"Blacklisted email addresses cannot be used by colleagues to create contacts.",
					)}
				</p>
			</SettingsActionBar>
			{query.isPending && (
				<p>{w("正在读取建档黑名单…", "Loading blacklist…")}</p>
			)}
			{query.isError && (
				<Alert>
					<AlertDescription>{query.error.message}</AlertDescription>
					<Button
						variant="outline"
						disabled={query.isFetching || working}
						onClick={() => void query.refetch()}
					>
						{w("重试", "Retry")}
					</Button>
				</Alert>
			)}
			{!query.isError && query.data && (
				<>
					<SimpleTable
						density="settings"
						columns={[
							{ header: w("邮箱", "Email") },
							{ header: w("创建时间", "Created") },
							{ align: "right", header: w("操作", "Actions") },
						]}
					>
						{query.data.rows.map((row) => (
							<SimpleTableRow key={row.id}>
								<TableCell>{row.value}</TableCell>
								<TableCell>
									{new Date(row.createdAt).toLocaleString(localeFor(language))}
								</TableCell>
								<TableCell className="text-right">
									<SettingsRowActions>
										<Button
											variant="destructive-link"
											size="sm"
											disabled={!manage || working}
											onClick={(event) => {
												rememberTrigger(event.currentTarget);

												setError(null);
												setRemoving(row);
											}}
										>
											{w("删除", "Delete")}
										</Button>
									</SettingsRowActions>
								</TableCell>
							</SimpleTableRow>
						))}
						{query.data.rows.length === 0 && (
							<SimpleTableRow>
								<TableCell colSpan={3}>
									<SettingsEmpty>{w("暂无数据", "No entries")}</SettingsEmpty>
								</TableCell>
							</SimpleTableRow>
						)}
					</SimpleTable>

					<p>
						{w(
							`共 ${query.data.total} 条，50 条/页`,
							`${query.data.total} entries, 50 per page`,
						)}
					</p>
					<SettingsActionBar
						actions={
							<>
								<Button
									variant="outline"
									disabled={working || page <= 1}
									onClick={() => setPage(page - 1)}
								>
									{w("上一页", "Previous")}
								</Button>
								<span>
									{page} / {Math.max(1, Math.ceil(query.data.total / 50))}
								</span>
								<Button
									variant="outline"
									disabled={working || page * 50 >= query.data.total}
									onClick={() => setPage(page + 1)}
								>
									{w("下一页", "Next")}
								</Button>
							</>
						}
					/>
				</>
			)}
			<Dialog
				open={adding || removing !== null}
				onOpenChange={(open) => {
					if (!open && !working) {
						setAdding(false);
						setRemoving(null);
						setError(null);
					}
				}}
			>
				<DialogContent onCloseAutoFocus={restoreFocus}>
					<DialogHeader>
						<DialogTitle>
							{removing
								? w("删除建档黑名单", "Delete blacklist entry")
								: w("建档黑名单", "Contact creation blacklist")}
						</DialogTitle>
						<DialogDescription>
							{removing
								? w(
										`确定删除“${removing.value}”？`,
										`Delete “${removing.value}”?`,
									)
								: w("设置建档黑名单", "Set a contact creation blacklist entry")}
						</DialogDescription>
					</DialogHeader>
					<form
						id={`${id}-form`}
						onSubmit={(event) => {
							event.preventDefault();
							void submit();
						}}
					>
						{!removing && (
							<FieldGroup>
								<Field>
									<FieldLabel htmlFor={`${id}-pattern`}>
										{w("设置建档黑名单", "Blacklist entry")}
									</FieldLabel>
									<Input
										id={`${id}-pattern`}
										value={pattern}
										placeholder={w("邮箱/邮箱后缀", "Email/email suffix")}
										disabled={!manage || working}
										onChange={(event) => setPattern(event.target.value)}
									/>
								</Field>
							</FieldGroup>
						)}
					</form>
					{error && (
						<Alert>
							<AlertDescription>{error}</AlertDescription>
						</Alert>
					)}
					<DialogFooter>
						<Button
							variant="outline"
							disabled={working}
							onClick={() => {
								setAdding(false);
								setRemoving(null);
								setError(null);
							}}
						>
							{w("取消", "Cancel")}
						</Button>
						<Button
							type="submit"
							form={`${id}-form`}
							disabled={
								!manage ||
								working ||
								(!removing && (!pattern.trim() || pattern.trim().length > 320))
							}
						>
							{working
								? w("正在处理…", "Working…")
								: removing
									? w("删除", "Delete")
									: w("保存", "Save")}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</section>
	);
}

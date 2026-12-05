"use client";

import { grantScopes } from "@crm/db/access-policy";
import { customerMatchingValueLimit } from "@crm/db/customer-matching-policy";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	CustomerMatchingEditorLayout,
	type CustomerMatchingOption,
	CustomerMatchingSelectionList,
	CustomerMatchingSelectionPanel,
	CustomerMatchingTreePicker,
} from "@crm/ui/components/customer-matching-tree-picker";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { SettingsActionBar } from "@crm/ui/components/settings-page";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useAccess } from "@/lib/use-access";

type MatchingRow = RouterOutputs["customerMatching"]["settings"][number];
const labels: Record<string, string> = {
	COUNTRY: "国家地区",
	CUSTOMER_TYPE: "客户类型",
	PRODUCT: "主营产品",
	COMPANY_SIZE: "客户规模",
};

export function CustomerMatchingSettings() {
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
				grantScopes(permission.grants, "settings", "manage_duplicate").includes(
					"all",
				)));
	if (access.pending) return <p>正在读取权限…</p>;
	if (!read)
		return (
			<Alert>
				<AlertDescription>
					{access.reason || "没有客户匹配度设置读取权限"}
				</AlertDescription>
				<Button variant="outline" onClick={() => void access.retry()}>
					重试
				</Button>
			</Alert>
		);
	return <MatchingSettings key={JSON.stringify(permission)} manage={manage} />;
}

function MatchingSettings({ manage }: { manage: boolean }) {
	const trpc = useTRPC();
	const settings = useQuery(trpc.customerMatching.settings.queryOptions());
	const catalog = useQuery(trpc.customerMatching.catalog.queryOptions());
	const [editing, setEditing] = useState<MatchingRow | null>(null);
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	if (settings.isPending || catalog.isPending)
		return <p>正在读取匹配度设置…</p>;
	if (settings.isError || catalog.isError)
		return (
			<Alert>
				<AlertDescription>
					{settings.error?.message || catalog.error?.message}
				</AlertDescription>
				<Button
					variant="outline"
					disabled={settings.isFetching || catalog.isFetching}
					onClick={() =>
						void Promise.all([settings.refetch(), catalog.refetch()])
					}
				>
					重新加载
				</Button>
			</Alert>
		);
	const catalogs: Record<string, CustomerMatchingOption[]> = catalog.data;
	const options = (section: string) => catalogs[section];
	return (
		<>
			{!manage && (
				<Alert>
					<AlertDescription>
						当前仅可查看匹配度设置，不能修改。
					</AlertDescription>
				</Alert>
			)}
			{settings.data.map((row) => {
				const available = options(row.section);
				const byId = new Map(
					(available ?? []).map((option) => [option.value, option.label]),
				);
				return (
					<SettingsActionBar
						key={row.section}
						actions={
							<Button
								variant="outline"
								disabled={!manage || !available}
								onClick={(event) => {
									rememberTrigger(event.currentTarget);
									setEditing(row);
								}}
							>
								调整匹配值
							</Button>
						}
					>
						<h2>{labels[row.section] ?? row.section}</h2>
						<p>
							{row.values.length
								? row.values.map((key) => byId.get(key) ?? key).join("、")
								: "暂无数据"}
						</p>
					</SettingsActionBar>
				);
			})}
			{editing && options(editing.section) && (
				<MatchingEditor
					key={`${editing.section}-${editing.version}`}
					row={editing}
					options={options(editing.section) ?? []}
					onClose={() => setEditing(null)}
					onCloseAutoFocus={restoreFocus}
				/>
			)}
		</>
	);
}

function MatchingEditor({
	row,
	options,
	onClose,
	onCloseAutoFocus,
}: {
	row: MatchingRow;
	options: CustomerMatchingOption[];
	onClose: () => void;
	onCloseAutoFocus: (event: Event) => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const [values, setValues] = useState(row.values);
	const [error, setError] = useState<string | null>(null);
	const byId = new Map(options.map((option) => [option.value, option.label]));
	const save = useMutation(
		trpc.customerMatching.save.mutationOptions({
			onSuccess: async () => {
				onClose();
				await client.invalidateQueries({
					queryKey: trpc.customerMatching.pathKey(),
				});
			},
			onError: async (failure) => {
				setError(failure.message);
				await Promise.all([
					client.invalidateQueries({
						queryKey: trpc.customerMatching.pathKey(),
					}),
					...(["UNAUTHORIZED", "FORBIDDEN", "NOT_FOUND"].includes(
						failure.data?.code ?? "",
					)
						? [client.invalidateQueries({ queryKey: trpc.access.me.pathKey() })]
						: []),
				]);
			},
		}),
	);
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !save.isPending) onClose();
			}}
		>
			<DialogContent
				size="matching"
				scrollable
				onCloseAutoFocus={onCloseAutoFocus}
			>
				<DialogHeader>
					<DialogTitle>{labels[row.section]}</DialogTitle>
					<DialogDescription>选择匹配值，确定后保存。</DialogDescription>
				</DialogHeader>
				{error && (
					<Alert>
						<AlertDescription>{error}</AlertDescription>
						<Button
							variant="outline"
							disabled={save.isPending}
							onClick={async () => {
								await client.invalidateQueries({
									queryKey: trpc.customerMatching.pathKey(),
								});
								onClose();
							}}
						>
							重新加载
						</Button>
					</Alert>
				)}
				<CustomerMatchingEditorLayout>
					<CustomerMatchingTreePicker
						options={options}
						value={values}
						onValueChange={setValues}
						disabled={save.isPending}
						searchLabel="中文/英文/拼音/简称"
						searchLeavesOnly={row.section === "PRODUCT"}
						emptyLabel="没有匹配选项"
						expandLabel="展开"
						collapseLabel="收起"
						showAllOnNoMatch
						selectDescendants
						hideSelected
					/>
					<CustomerMatchingSelectionPanel>
						<p>已选：{values.length}</p>
						<Button
							variant="outline"
							disabled={save.isPending || values.length === 0}
							onClick={() => setValues([])}
						>
							清空
						</Button>
						<CustomerMatchingSelectionList>
							{values.map((key) => (
								<li key={key}>
									<Button
										variant="ghost"
										disabled={save.isPending}
										aria-label={`移除 ${byId.get(key) ?? key}`}
										onClick={() =>
											setValues((previous) =>
												previous.filter((value) => value !== key),
											)
										}
									>
										{byId.get(key) ?? key} ×
									</Button>
								</li>
							))}
						</CustomerMatchingSelectionList>
						{values.length === 0 && <p>暂无数据</p>}
					</CustomerMatchingSelectionPanel>
				</CustomerMatchingEditorLayout>
				<DialogFooter>
					<Button variant="outline" disabled={save.isPending} onClick={onClose}>
						取消
					</Button>
					<Button
						disabled={
							save.isPending || values.length > customerMatchingValueLimit
						}
						onClick={() => {
							setError(null);
							save.mutate({
								section: row.section as
									| "COUNTRY"
									| "CUSTOMER_TYPE"
									| "PRODUCT"
									| "COMPANY_SIZE",
								version: row.version,
								values,
							});
						}}
					>
						{save.isPending ? "正在保存…" : "确定"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

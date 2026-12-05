"use client";

import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@crm/ui/components/alert-dialog";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	CustomerRecycleList,
	CustomerRecycleListRow,
	CustomerRecyclePagination,
	CustomerRecycleSearch,
	CustomerRecycleToolbar,
	CustomerRecycleWorkspace,
} from "@crm/ui/components/customer-recycle-list";
import { Input } from "@crm/ui/components/input";
import {
	SettingsActionBar,
	SettingsEmpty,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useAccess } from "@/lib/use-access";
import { CustomerDeletionImpactDialog } from "./customer-deletion-impact-dialog";

type Entry = RouterOutputs["customerRecycle"]["list"]["items"][number];

export function CustomerRecycleSettings() {
	const trpc = useTRPC();
	const client = useQueryClient();
	const access = useAccess();
	const [search, setSearch] = useState("");
	const [draftSearch, setDraftSearch] = useState("");
	const [page, setPage] = useState(1);
	const [selected, setSelected] = useState<Entry[] | null>(null);
	const [checked, setChecked] = useState<string[]>([]);
	const [error, setError] = useState<string | null>(null);
	const [impact, setImpact] = useState<Entry | null>(null);
	const requests = useRef(new Map<string, string>());
	const submitting = useRef(false);
	const restoreDialog = useDialogReturnFocus();
	const impactDialog = useDialogReturnFocus();
	const allowed = access.can("settings", "manage_recycle_bin");
	const canRestore = allowed && access.can("company", "update");
	const canInspect =
		allowed && access.can("company", "read") && access.can("company", "delete");
	const query = useQuery({
		...trpc.customerRecycle.list.queryOptions({ page, pageSize: 25, search }),
		enabled: allowed,
	});
	const restore = useMutation(
		trpc.customerRecycle.restoreMany.mutationOptions(),
	);
	const selectedEntries =
		query.data?.items.filter((item) =>
			checked.includes(`${item.companyId}:${item.version}`),
		) ?? [];
	async function confirmRestore() {
		if (!selected?.length || submitting.current || !canRestore) return;
		submitting.current = true;
		const items = selected.map((item) => {
			const key = `${item.companyId}:${item.version}`;
			const requestId = requests.current.get(key) ?? crypto.randomUUID();
			requests.current.set(key, requestId);
			return {
				companyId: item.companyId,
				expectedVersion: item.version,
				requestId,
			};
		});
		setError(null);
		try {
			await restore.mutateAsync({ items });
			for (const item of items)
				requests.current.delete(`${item.companyId}:${item.expectedVersion}`);
			setChecked([]);
			setSelected(null);
			if (page > 1 && query.data && items.length >= query.data.items.length)
				setPage(page - 1);
			await client.invalidateQueries();
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : "恢复失败，请重试");
		} finally {
			submitting.current = false;
		}
	}
	if (!allowed) return <p role="status">{access.reason}</p>;
	return (
		<CustomerRecycleWorkspace>
			<SettingsActionBar>
				<CustomerRecycleSearch
					onSubmit={(event) => {
						event.preventDefault();
						setSearch(draftSearch.trim());
						setPage(1);
						setChecked([]);
					}}
				>
					<Input
						aria-label="搜索回收客户"
						placeholder="搜索客户名称"
						value={draftSearch}
						onChange={(event) => setDraftSearch(event.target.value)}
					/>
					<Button type="submit">搜索</Button>
				</CustomerRecycleSearch>
			</SettingsActionBar>
			{!canRestore && (
				<p role="status">当前角色可查看回收箱，恢复客户需要客户编辑权限。</p>
			)}
			{query.isPending ? (
				<p role="status">正在加载客户回收箱…</p>
			) : query.isError ? (
				<>
					<p role="alert">{query.error.message}</p>
					<Button variant="outline" onClick={() => void query.refetch()}>
						重试
					</Button>
				</>
			) : (
				<>
					<CustomerRecycleList density="settings">
						<CustomerRecycleToolbar>
							<Checkbox
								aria-label="选择当前页所有客户"
								checked={
									selectedEntries.length > 0 &&
									selectedEntries.length < query.data.items.length
										? "indeterminate"
										: !!query.data.items.length &&
											selectedEntries.length === query.data.items.length
								}
								disabled={
									!canRestore || restore.isPending || !query.data.items.length
								}
								onCheckedChange={(value) =>
									setChecked(
										value === true
											? query.data.items.map(
													(item) => `${item.companyId}:${item.version}`,
												)
											: [],
									)
								}
							/>
							<Button
								variant="outline"
								disabled={
									!canRestore || !selectedEntries.length || restore.isPending
								}
								onClick={(event) => {
									restoreDialog.rememberTrigger(event.currentTarget);
									setError(null);
									setSelected(selectedEntries);
								}}
							>
								恢复所选（{selectedEntries.length}）
							</Button>
						</CustomerRecycleToolbar>
						{query.data.items.map((item, index) => (
							<CustomerRecycleListRow
								key={item.companyId}
								selection={
									<Checkbox
										aria-label={`选择客户 ${item.company.name}`}
										checked={checked.includes(
											`${item.companyId}:${item.version}`,
										)}
										disabled={!canRestore || restore.isPending}
										onCheckedChange={(value) => {
											const key = `${item.companyId}:${item.version}`;
											setChecked((previous) =>
												value === true
													? [...new Set([...previous, key])]
													: previous.filter((id) => id !== key),
											);
										}}
									/>
								}
								index={(page - 1) * 25 + index + 1}
								name={item.company.name}
								country={item.company.countryCode}
								source={item.company.leadSource}
								rating={item.company.customerStarRating}
								deletedAt={new Date(item.deletedAt).toISOString()}
								actions={
									<SettingsRowActions>
										<Button
											variant="link"
											size="sm"
											disabled={!canRestore || restore.isPending}
											onClick={(event) => {
												restoreDialog.rememberTrigger(event.currentTarget);
												setError(null);
												setSelected([item]);
											}}
										>
											恢复
										</Button>
										{canInspect && (
											<Button
												variant="link"
												size="sm"
												disabled={restore.isPending}
												onClick={(event) => {
													impactDialog.rememberTrigger(event.currentTarget);
													setImpact(item);
												}}
											>
												关联情况
											</Button>
										)}
									</SettingsRowActions>
								}
							/>
						))}
						{!query.data.items.length && (
							<li>
								<SettingsEmpty>
									<span role="status">暂无回收客户</span>
								</SettingsEmpty>
							</li>
						)}
					</CustomerRecycleList>
					<CustomerRecyclePagination
						alignment="end"
						summary={
							<>
								共 {query.data.total} 条 · 第 {page} 页
							</>
						}
					>
						<Button
							variant="outline"
							disabled={restore.isPending || page <= 1}
							onClick={() => {
								setChecked([]);
								setPage(page - 1);
							}}
						>
							上一页
						</Button>
						<Button
							variant="outline"
							disabled={restore.isPending || page * 25 >= query.data.total}
							onClick={() => {
								setChecked([]);
								setPage(page + 1);
							}}
						>
							下一页
						</Button>
					</CustomerRecyclePagination>
				</>
			)}
			{impact && canInspect && (
				<CustomerDeletionImpactDialog
					key={`${impact.companyId}:${impact.version}`}
					companyId={impact.companyId}
					name={impact.company.name}
					version={impact.version}
					onClose={() => setImpact(null)}
					onCloseAutoFocus={impactDialog.restoreFocus}
				/>
			)}
			<AlertDialog
				open={selected !== null}
				onOpenChange={(open) => {
					if (!open && !restore.isPending) setSelected(null);
				}}
			>
				<AlertDialogContent onCloseAutoFocus={restoreDialog.restoreFocus}>
					<AlertDialogHeader>
						<AlertDialogTitle>恢复客户</AlertDialogTitle>
						<AlertDialogDescription>
							确定恢复所选 {selected?.length ?? 0}{" "}
							个客户？客户将返回原归属位置；若任一客户不能恢复，本批次不会提交。
						</AlertDialogDescription>
					</AlertDialogHeader>
					{error && <p role="alert">{error}</p>}
					<AlertDialogFooter>
						<AlertDialogCancel disabled={restore.isPending}>
							取消
						</AlertDialogCancel>
						<AlertDialogAction
							disabled={!canRestore || restore.isPending}
							onClick={(event) => {
								event.preventDefault();
								void confirmRestore();
							}}
						>
							{restore.isPending ? "正在恢复…" : "确认恢复"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</CustomerRecycleWorkspace>
	);
}

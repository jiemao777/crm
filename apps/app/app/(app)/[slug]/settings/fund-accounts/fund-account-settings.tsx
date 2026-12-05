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
import { TablePagination } from "@crm/ui/components/table-pagination";
import { Textarea } from "@crm/ui/components/textarea";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";

type Account = RouterOutputs["fundAccounts"]["list"]["rows"][number];
type Draft = Omit<RouterInputs["fundAccounts"]["save"], "number"> & {
	number: string;
};

const labels = {
	previous: "上一页",
	next: "下一页",
	page: "页码",
	jump: "跳到",
	total: (total: string) => `共 ${total} 条`,
};
const initial: Draft = {
	version: 0,
	name: "",
	holder: "",
	bank: "",
	number: "",
	address: "",
	moreInformation: "",
	active: true,
};
const fields = [
	["name", "账户名称", 100],
	["holder", "开户名", 300],
	["bank", "开户行", 300],
	["number", "银行账号", 200],
] as const;

export function FundAccountSettings() {
	const trpc = useTRPC();
	const cache = useQueryClient();
	const [page, setPage] = useState(1);
	const [draft, setDraft] = useState<Draft | null>(null);
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const [masked, setMasked] = useState("");
	const query = useQuery(trpc.fundAccounts.list.queryOptions({ page }));
	const save = useMutation(
		trpc.fundAccounts.save.mutationOptions({
			onSuccess: () => {
				setDraft(null);
				toast.success("资金账户已保存");
			},
			onSettled: () =>
				cache.invalidateQueries({ queryKey: trpc.fundAccounts.pathKey() }),
		}),
	);

	const edit = (account?: Account) => {
		save.reset();
		setMasked(account?.number ?? "");
		setDraft(
			account
				? {
						...account,
						number: "",
						address: account.address ?? "",
						moreInformation: account.moreInformation ?? "",
					}
				: initial,
		);
	};
	if (query.isPending) return <p role="status">正在读取资金账户…</p>;
	if (query.isError)
		return (
			<Alert>
				<AlertDescription>{query.error.message}</AlertDescription>
				<Button
					size="sm"
					variant="outline"
					onClick={() => void query.refetch()}
				>
					重试
				</Button>
			</Alert>
		);
	const { rows, total, pageSize, canManage } = query.data;

	return (
		<div className="grid min-w-0 gap-4">
			<SettingsNotice>
				订单可选用启用的收款账户。维护或停用账户后，已保存订单仍沿用原快照。
			</SettingsNotice>
			{canManage && (
				<SettingsActionBar
					actions={
						<Button
							onClick={(event) => {
								rememberTrigger(event.currentTarget);
								edit();
							}}
						>
							新建账户
						</Button>
					}
				/>
			)}
			<Table density="settings" surface>
				<TableHeader>
					<TableRow>
						{[
							"账户名称",
							"开户名",
							"开户行",
							"银行账号",
							"开户行地址",
							"更多信息",
							"状态",
						].map((label) => (
							<TableHead scope="col" key={label}>
								{label}
							</TableHead>
						))}
						{canManage && (
							<TableHead scope="col" className="text-right">
								操作
							</TableHead>
						)}
					</TableRow>
				</TableHeader>
				<TableBody>
					{rows.length === 0 && (
						<TableRow>
							<TableCell colSpan={canManage ? 8 : 7}>
								<SettingsEmpty>暂无资金账户</SettingsEmpty>
							</TableCell>
						</TableRow>
					)}
					{rows.map((row) => (
						<TableRow key={row.id}>
							<TableCell>{row.name}</TableCell>
							<TableCell>{row.holder}</TableCell>
							<TableCell>{row.bank}</TableCell>
							<TableCell>{row.number}</TableCell>
							<TableCell className="max-w-48 whitespace-normal wrap-anywhere">
								{row.address || "—"}
							</TableCell>
							<TableCell className="max-w-56 whitespace-normal wrap-anywhere">
								{row.moreInformation || "—"}
							</TableCell>
							<TableCell>{row.active ? "已启用" : "已停用"}</TableCell>
							{canManage && (
								<TableCell className="text-right">
									<SettingsRowActions>
										<Button
											variant="link"
											size="sm"
											onClick={(event) => {
												rememberTrigger(event.currentTarget);
												edit(row);
											}}
										>
											编辑
										</Button>
									</SettingsRowActions>
								</TableCell>
							)}
						</TableRow>
					))}
				</TableBody>
			</Table>
			{total > pageSize && (
				<TablePagination
					variant="pages"
					page={page}
					total={total}
					pageSize={pageSize}
					totalPages={Math.ceil(total / pageSize)}
					onPageChange={setPage}
					labels={labels}
				/>
			)}
			<Dialog
				open={!!draft && canManage}
				onOpenChange={(open) => {
					if (!open && !save.isPending) setDraft(null);
				}}
			>
				{draft && (
					<DialogContent scrollable onCloseAutoFocus={restoreFocus}>
						<DialogHeader>
							<DialogTitle>
								{draft.id ? "编辑资金账户" : "新建资金账户"}
							</DialogTitle>
							<DialogDescription>
								请核对收款信息。停用后，该账户从新订单的可选项移除。
							</DialogDescription>
						</DialogHeader>
						<form
							className="grid gap-4"
							onSubmit={(event) => {
								event.preventDefault();
								if (!save.isPending && canManage)
									save.mutate({
										...draft,
										number: draft.number.trim() || undefined,
									});
							}}
						>
							<FieldGroup>
								{fields.map(([key, label, max]) => (
									<Field key={key}>
										<FieldLabel htmlFor={`fund-${key}`}>{label}</FieldLabel>
										<Input
											id={`fund-${key}`}
											required={key !== "number" || !draft.id}
											maxLength={max}
											autoComplete={key === "number" ? "off" : undefined}
											value={draft[key]}
											placeholder={
												key === "number" && draft.id
													? `留空保留现有账号 ${masked}`
													: undefined
											}
											onChange={(event) =>
												setDraft({ ...draft, [key]: event.target.value })
											}
										/>
									</Field>
								))}
								<Field>
									<FieldLabel htmlFor="fund-address">开户行地址</FieldLabel>
									<Textarea
										id="fund-address"
										maxLength={2000}
										value={draft.address}
										onChange={(event) =>
											setDraft({ ...draft, address: event.target.value })
										}
									/>
								</Field>
								<Field>
									<FieldLabel htmlFor="fund-information">更多信息</FieldLabel>
									<Textarea
										id="fund-information"
										maxLength={10000}
										value={draft.moreInformation}
										onChange={(event) =>
											setDraft({
												...draft,
												moreInformation: event.target.value,
											})
										}
									/>
								</Field>
								<Field orientation="horizontal">
									<Checkbox
										id="fund-active"
										checked={draft.active}
										onCheckedChange={(active) =>
											setDraft({ ...draft, active: active === true })
										}
									/>
									<FieldLabel htmlFor="fund-active">启用账户</FieldLabel>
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
									disabled={save.isPending}
									onClick={() => setDraft(null)}
								>
									取消
								</Button>
								<Button type="submit" disabled={save.isPending}>
									保存
								</Button>
							</DialogFooter>
						</form>
					</DialogContent>
				)}
			</Dialog>
		</div>
	);
}

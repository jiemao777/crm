"use client";

import { Button } from "@crm/ui/components/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { Field, FieldLabel } from "@crm/ui/components/field";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";

export type FundAccountChoice =
	RouterOutputs["fundAccounts"]["options"][number];
type Account = RouterOutputs["deals"]["orders"][number]["fundAccount"];

export function FundAccountSelect({
	value,
	onChange,
}: {
	value: FundAccountChoice | null;
	onChange: (choice: FundAccountChoice | null) => void;
}) {
	const id = useId();
	const trpc = useTRPC();
	const options = useQuery(trpc.fundAccounts.options.queryOptions());
	const accounts = options.data ?? [];
	const selected = accounts.find((account) => account.id === value?.id);
	const stale = value !== null && selected?.version !== value.version;
	return (
		<Field>
			<FieldLabel htmlFor={id}>收款账户</FieldLabel>
			<Select
				value={stale ? "none" : (value?.id ?? "none")}
				onValueChange={(id) =>
					onChange(accounts.find((account) => account.id === id) ?? null)
				}
				disabled={options.isPending || options.isError}
			>
				<SelectTrigger className="w-full" id={id}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value="none">不选择</SelectItem>
					{accounts.map((account) => (
						<SelectItem key={account.id} value={account.id}>
							{account.name}
						</SelectItem>
					))}
				</SelectContent>
			</Select>
			{stale && (
				<div className="flex flex-wrap items-center gap-2 text-sm">
					<p role="status">所选账户已变更，请重新选择。</p>
					<Button
						size="xs"
						variant="outline"
						type="button"
						onClick={() => onChange(null)}
					>
						取消选择
					</Button>
				</div>
			)}
			{options.isError && (
				<div className="flex flex-wrap items-center gap-2 text-sm">
					<p role="alert">读取收款账户失败。</p>
					<Button
						size="xs"
						variant="outline"
						type="button"
						onClick={() => void options.refetch()}
					>
						重试
					</Button>
				</div>
			)}
		</Field>
	);
}

export function OrderFundAccountEditor({
	orderId,
	account,
	canEdit,
}: {
	orderId: string;
	account: Account;
	canEdit: boolean;
}) {
	const [open, setOpen] = useState(false);
	const [choice, setChoice] = useState<FundAccountChoice | null>(null);
	const trpc = useTRPC();
	const cache = useQueryClient();
	const optionsKey = trpc.fundAccounts.options.queryKey();
	const save = useMutation(
		trpc.deals.updateOrder.mutationOptions({
			onSuccess: async () => {
				await Promise.all([
					cache.invalidateQueries({ queryKey: trpc.deals.order.pathKey() }),
					cache.invalidateQueries({ queryKey: trpc.deals.orders.pathKey() }),
				]);
				setOpen(false);
			},
			onError: () => void cache.invalidateQueries({ queryKey: optionsKey }),
		}),
	);
	const fields = account
		? [
				["账户名称", account.name],
				["开户名", account.holder],
				["开户行", account.bank],
				["银行账号", account.number],
				["开户行地址", account.address],
				["更多信息", account.moreInformation],
			].filter((entry) => entry[1])
		: [];
	return (
		<div className="grid gap-3">
			{account ? (
				<dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
					{fields.map(([label, value]) => (
						<div key={label} className="min-w-0">
							<dt className="text-xs text-muted-foreground">{label}</dt>
							<dd className="wrap-anywhere text-sm">{value}</dd>
						</div>
					))}
				</dl>
			) : (
				<p className="text-sm text-muted-foreground">未选择资金账户</p>
			)}
			{canEdit && (
				<Button
					className="justify-self-start"
					variant="outline"
					size="sm"
					onClick={() => {
						setChoice(null);
						save.reset();
						setOpen(true);
					}}
				>
					{account ? "更换资金账户" : "选择资金账户"}
				</Button>
			)}
			<Dialog
				open={open && canEdit}
				onOpenChange={(open) => {
					if (!open && !save.isPending) setOpen(false);
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>
							{account ? "更换资金账户" : "选择资金账户"}
						</DialogTitle>
						<DialogDescription>
							保存后，新生成的 PI 单据会使用该订单的收款信息。
						</DialogDescription>
					</DialogHeader>
					<FundAccountSelect value={choice} onChange={setChoice} />
					{save.error && (
						<p role="alert" className="text-sm text-destructive">
							{save.error.message}
						</p>
					)}
					<DialogFooter>
						{account && (
							<Button
								variant="outline"
								disabled={save.isPending}
								onClick={() =>
									save.mutate({ id: orderId, data: { fundAccountId: null } })
								}
							>
								清除账户
							</Button>
						)}
						<Button
							disabled={!choice || save.isPending}
							onClick={() => {
								if (choice)
									save.mutate({
										id: orderId,
										data: {
											fundAccountId: choice.id,
											expectedFundAccountVersion: choice.version,
										},
									});
							}}
						>
							保存账户
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}

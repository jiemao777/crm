"use client";

import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Card, CardHeader, CardTitle } from "@crm/ui/components/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import { ListEmpty } from "@crm/ui/components/list-workspace";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { type ReactNode, useId, useState } from "react";
import { toast } from "sonner";
import {
	FinanceAccessNotice,
	FinanceError,
	money,
	useFinanceAccess,
} from "@/components/finance/finance-ui";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { PurchaseInput, PurchaseSelect } from "../purchase-orders/purchase-ui";
import {
	type AllocationDraft,
	allocationRows,
	ReceiptAllocationTable,
} from "./receipt-allocations";

type Detail = RouterOutputs["receipts"]["detail"];

function useRefresh() {
	const trpc = useTRPC();
	const client = useQueryClient();
	return () =>
		Promise.all([
			client.invalidateQueries(trpc.receipts.pathFilter()),
			client.invalidateQueries(trpc.finance.pathFilter()),
			client.invalidateQueries(trpc.deals.pathFilter()),
			client.invalidateQueries(trpc.dashboard.pathFilter()),
		]);
}

export function ReceiptDetail({ id }: { id: string }) {
	const trpc = useTRPC();
	const access = useFinanceAccess();
	const url = useWorkspaceUrl();
	const detail = useQuery({
		...trpc.receipts.detail.queryOptions({ id }),
		enabled: access.receiptRead && access.customerRead,
	});
	const [dialog, setDialog] = useState<"allocate" | "void" | "link-sample">();
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	if (!access.receiptRead || !access.customerRead)
		return (
			<FinanceAccessNotice
				access={access}
				needsCustomers={access.receiptRead}
			/>
		);
	if (detail.isError)
		return (
			<FinanceError message={detail.error.message} retry={detail.refetch} />
		);
	if (detail.isPending) return <p role="status">正在读取收款单</p>;
	const receipt = detail.data;
	return (
		<div className="flex min-w-0 flex-col gap-4">
			<Card variant="workspace">
				<div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
					<div className="flex min-w-0 flex-wrap items-center gap-2">
						<h2 className="break-all font-semibold text-base">
							{receipt.receiptNumber}
						</h2>
						{receipt.voidedAt ? (
							<Badge variant="outline">已作废</Badge>
						) : (
							<Badge variant="secondary">有效</Badge>
						)}
					</div>
					<div className="flex flex-wrap gap-2">
						{receipt.canLinkSample ? (
							<Button
								variant="outline"
								onClick={(event) => {
									rememberTrigger(event.currentTarget);
									setDialog("link-sample");
								}}
							>
								关联样品费
							</Button>
						) : null}
						{receipt.canAllocate ? (
							<Button
								onClick={(event) => {
									rememberTrigger(event.currentTarget);
									setDialog("allocate");
								}}
							>
								继续核销
							</Button>
						) : null}
						{receipt.canVoid ? (
							<Button
								variant="outline"
								onClick={(event) => {
									rememberTrigger(event.currentTarget);
									setDialog("void");
								}}
							>
								作废收款单
							</Button>
						) : null}
					</div>
				</div>
				<dl className="grid min-w-0 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
					<Info label="客户">
						<Link
							className="text-primary underline-offset-4 hover:underline"
							href={url(`/companies/${encodeURIComponent(receipt.company.id)}`)}
						>
							{receipt.company.name}
						</Link>
					</Info>
					<Info label="到账日期">{receipt.receiptDate ?? "—"}</Info>
					<Info label="实收金额">
						{money(receipt.amount, receipt.currency)}
					</Info>
					<Info label="入账账户">{receipt.fundAccount.name}</Info>
					{receipt.sample && (
						<Info label="样品">
							<Link
								className="text-primary underline-offset-4 hover:underline"
								href={url(`/samples/${encodeURIComponent(receipt.sample.id)}`)}
							>
								{receipt.sample.product}
							</Link>
						</Info>
					)}
					<Info label="已核销">
						{money(receipt.allocatedAmount, receipt.currency)}
					</Info>
					<Info label="未核销">
						{money(receipt.unallocatedAmount, receipt.currency)}
					</Info>
					<Info label="收款方式">{receipt.method ?? "—"}</Info>
					<Info label="银行流水号">{receipt.bankReference ?? "—"}</Info>
					<Info label="登记人">
						{receipt.createdBy?.name ?? "—"} · {receipt.createdAt.slice(0, 10)}
					</Info>
					{receipt.voidedAt ? (
						<Info label="作废">
							{receipt.voidedBy?.name ?? "—"} · {receipt.voidedAt.slice(0, 10)}
							：{receipt.voidReason}
						</Info>
					) : null}
					<Info label="备注" wide>
						{receipt.notes ?? "—"}
					</Info>
				</dl>
			</Card>
			<Card variant="workspace">
				<CardHeader>
					<CardTitle>核销明细</CardTitle>
				</CardHeader>
				{receipt.allocations.length ? (
					<SimpleTable
						variant="list"
						columns={[
							{ header: "订单号" },
							{ header: "核销金额（订单币种）" },
							{ header: `分摊实收（${receipt.currency}）` },
							{ header: "核销人" },
							{ header: "时间" },
							{ header: "状态" },
						]}
					>
						{receipt.allocations.map((row) => (
							<SimpleTableRow key={row.id}>
								<TableCell>
									<Link
										className="text-primary underline-offset-4 hover:underline"
										href={url(
											`/orders/${encodeURIComponent(row.salesOrder.id)}`,
										)}
									>
										{row.salesOrder.orderNumber}
									</Link>
								</TableCell>
								<TableCell>
									{money(row.orderAmount, row.salesOrder.currency)}
								</TableCell>
								<TableCell>{money(row.receiptAmount)}</TableCell>
								<TableCell>{row.createdBy?.name ?? "—"}</TableCell>
								<TableCell>{row.createdAt.slice(0, 10)}</TableCell>
								<TableCell>
									{row.active ? (
										<Badge variant="secondary">已计入回款</Badge>
									) : (
										<Badge
											variant="outline"
											title={row.reverseReason ?? undefined}
										>
											{row.reverseReason ? "已撤销" : "已作废"}
										</Badge>
									)}
								</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
				) : (
					<ListEmpty title="尚未核销到订单" />
				)}
			</Card>
			{dialog === "allocate" ? (
				<AllocateDialog
					receipt={receipt}
					close={() => setDialog(undefined)}
					restoreFocus={restoreFocus}
				/>
			) : null}
			{dialog === "void" ? (
				<VoidDialog
					receipt={receipt}
					close={() => setDialog(undefined)}
					restoreFocus={restoreFocus}
				/>
			) : null}
			{dialog === "link-sample" ? (
				<LinkSampleDialog
					receipt={receipt}
					close={() => setDialog(undefined)}
					restoreFocus={restoreFocus}
				/>
			) : null}
		</div>
	);
}

function LinkSampleDialog({
	receipt,
	close,
	restoreFocus,
}: {
	receipt: Detail;
	close: () => void;
	restoreFocus: (event: Event) => void;
}) {
	const trpc = useTRPC();
	const refresh = useRefresh();
	const [sampleId, setSampleId] = useState("");
	const [message, setMessage] = useState("");
	const options = useQuery(
		trpc.receipts.options.queryOptions({
			companyId: receipt.company.id,
			sampleCurrency: receipt.currency,
		}),
	);
	const mutation = useMutation(
		trpc.receipts.linkSampleReceipt.mutationOptions(),
	);
	async function link() {
		try {
			await mutation.mutateAsync({
				id: receipt.id,
				version: receipt.version,
				sampleId,
			});
			await refresh();
			toast.success("样品费收款已关联");
			close();
		} catch (error) {
			setMessage(error instanceof Error ? error.message : "关联失败，请重试");
		}
	}
	return (
		<Dialog
			open
			onOpenChange={(open) => {
				if (!open && !mutation.isPending) close();
			}}
		>
			<DialogContent onCloseAutoFocus={restoreFocus}>
				<DialogHeader>
					<DialogTitle>关联样品费</DialogTitle>
					<DialogDescription>
						整笔实收将关联到同一客户、同币种的一张样品单。
					</DialogDescription>
				</DialogHeader>
				{options.isError ? (
					<FinanceError
						message={options.error.message}
						retry={options.refetch}
					/>
				) : (
					<PurchaseSelect<string>
						label="样品单"
						field
						placeholder={options.isPending ? "正在读取样品" : "请选择样品单"}
						value={sampleId}
						onChange={setSampleId}
						choices={(options.data?.sampleTargets ?? []).map((sample) => ({
							value: sample.id,
							label: sample.product,
						}))}
					/>
				)}
				{options.isSuccess && !options.data.sampleTargets.length && (
					<p className="text-sm text-muted-foreground">
						该客户暂无同币种且已设置样品费的有效样品
					</p>
				)}
				{message && <FinanceError message={message} />}
				<DialogFooter>
					<Button
						variant="outline"
						disabled={mutation.isPending}
						onClick={close}
					>
						取消
					</Button>
					<Button
						disabled={!sampleId || mutation.isPending}
						onClick={() => void link()}
					>
						确认关联
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function Info({
	label,
	children,
	wide,
}: {
	label: string;
	children: ReactNode;
	wide?: boolean;
}) {
	return (
		<div className={wide ? "min-w-0 sm:col-span-2 lg:col-span-4" : "min-w-0"}>
			<dt className="text-muted-foreground">{label}</dt>
			<dd className="whitespace-pre-wrap break-words">{children}</dd>
		</div>
	);
}

function AllocateDialog({
	receipt,
	close,
	restoreFocus,
}: {
	receipt: Detail;
	close: () => void;
	restoreFocus: (event: Event) => void;
}) {
	const trpc = useTRPC();
	const refresh = useRefresh();
	const mutation = useMutation(trpc.receipts.allocate.mutationOptions());
	const [draft, setDraft] = useState<AllocationDraft>({});
	const [message, setMessage] = useState("");
	const rows = allocationRows(draft, receipt.currency);
	return (
		<Dialog
			open
			onOpenChange={(open) => !open && !mutation.isPending && close()}
		>
			<DialogContent scrollable size="wide" onCloseAutoFocus={restoreFocus}>
				<DialogHeader>
					<DialogTitle>继续核销</DialogTitle>
					<DialogDescription>
						{receipt.receiptNumber} · 未核销{" "}
						{money(receipt.unallocatedAmount, receipt.currency)}
					</DialogDescription>
				</DialogHeader>
				<ReceiptAllocationTable
					companyId={receipt.company.id}
					currency={receipt.currency}
					draft={draft}
					onChange={setDraft}
					disabled={mutation.isPending}
				/>
				{message ? <FinanceError message={message} /> : null}
				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						disabled={mutation.isPending}
						onClick={close}
					>
						取消
					</Button>
					<Button
						type="button"
						disabled={mutation.isPending || rows.length === 0}
						onClick={async () => {
							setMessage("");
							try {
								await mutation.mutateAsync({
									id: receipt.id,
									version: receipt.version,
									allocations: rows,
								});
								await refresh();
								toast.success("核销已保存");
								close();
							} catch (error) {
								setMessage(
									error instanceof Error ? error.message : "核销失败，请重试",
								);
							}
						}}
					>
						确认核销
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function VoidDialog({
	receipt,
	close,
	restoreFocus,
}: {
	receipt: Detail;
	close: () => void;
	restoreFocus: (event: Event) => void;
}) {
	const trpc = useTRPC();
	const refresh = useRefresh();
	const formId = useId();
	const mutation = useMutation(trpc.receipts.void.mutationOptions());
	const [message, setMessage] = useState("");
	return (
		<Dialog
			open
			onOpenChange={(open) => !open && !mutation.isPending && close()}
		>
			<DialogContent onCloseAutoFocus={restoreFocus}>
				<DialogHeader>
					<DialogTitle>作废收款单</DialogTitle>
					<DialogDescription>
						作废后，这张收款单的全部核销从订单回款中撤回，订单恢复待收。收款单与核销明细保留可查，不能恢复。
					</DialogDescription>
				</DialogHeader>
				<form
					id={formId}
					onSubmit={async (event) => {
						event.preventDefault();
						setMessage("");
						try {
							await mutation.mutateAsync({
								id: receipt.id,
								version: receipt.version,
								reason: String(
									new FormData(event.currentTarget).get("reason") ?? "",
								).trim(),
							});
							await refresh();
							toast.success("收款单已作废");
							close();
						} catch (error) {
							setMessage(
								error instanceof Error ? error.message : "作废失败，请重试",
							);
						}
					}}
				>
					<PurchaseInput
						name="reason"
						label="作废原因"
						multiline
						required
						maxLength={2000}
					/>
				</form>
				{message ? <FinanceError message={message} /> : null}
				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						disabled={mutation.isPending}
						onClick={close}
					>
						取消
					</Button>
					<Button
						type="submit"
						form={formId}
						variant="destructive"
						disabled={mutation.isPending}
					>
						确认作废
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

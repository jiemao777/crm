"use client";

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
import { Input } from "@crm/ui/components/input";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import {
	FinanceError,
	money,
	useFinanceAccess,
} from "@/components/finance/finance-ui";
import { useTRPC } from "@/lib/trpc/client";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

type CreditAction = {
	id: string;
	version: number;
	amount: string;
	currency: string;
} & (
	| { kind: "fulfill" | "reject" }
	| { kind: "reverse"; allocationId: string }
);

const titles = {
	fulfill: "确认样品费抵扣",
	reject: "驳回抵扣申请",
	reverse: "撤销样品费抵扣",
};
const pageSize = 10;

export function SampleFeeQueue() {
	const trpc = useTRPC();
	const client = useQueryClient();
	const access = useFinanceAccess();
	const url = useWorkspaceUrl();
	const [page, setPage] = useState(1);
	const [action, setAction] = useState<CreditAction>();
	const [message, setMessage] = useState("");
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const queue = useQuery({
		...trpc.receipts.sampleFeeQueue.queryOptions({ page, pageSize }),
		enabled: access.receiptRead && access.customerRead,
	});
	const fulfill = useMutation(
		trpc.receipts.fulfillSampleFeeCredit.mutationOptions(),
	);
	const reject = useMutation(
		trpc.receipts.rejectSampleFeeCredit.mutationOptions(),
	);
	const reverse = useMutation(
		trpc.receipts.reverseSampleFeeCredit.mutationOptions(),
	);
	const busy = fulfill.isPending || reject.isPending || reverse.isPending;
	if (!access.receiptRead || !access.customerRead) return null;

	async function submit(form: FormData) {
		if (!action) return;
		setMessage("");
		const { id, version, kind } = action;
		const reason = String(form.get("reason") ?? "").trim();
		try {
			if (kind === "fulfill") await fulfill.mutateAsync({ id, version });
			else if (kind === "reject")
				await reject.mutateAsync({ id, version, reason });
			else if ("allocationId" in action)
				await reverse.mutateAsync({
					id,
					version,
					reason,
					allocationId: action.allocationId,
				});
			setAction(undefined);
			if ((queue.data?.rows.length ?? 0) === 1 && page > 1) setPage(page - 1);
			toast.success("样品费抵扣已更新");
			await Promise.all([
				client.invalidateQueries(trpc.receipts.pathFilter()),
				client.invalidateQueries(trpc.finance.pathFilter()),
				client.invalidateQueries(trpc.deals.pathFilter()),
				client.invalidateQueries(trpc.dashboard.pathFilter()),
			]);
		} catch (error) {
			setMessage(error instanceof Error ? error.message : "操作失败，请重试");
		}
	}

	return (
		<Card variant="workspace" className="mb-4">
			<CardHeader>
				<CardTitle>样品费抵扣</CardTitle>
			</CardHeader>
			{queue.isError ? (
				<FinanceError message={queue.error.message} retry={queue.refetch} />
			) : queue.isPending ? (
				<p role="status">正在读取抵扣记录</p>
			) : !queue.data.rows.length ? (
				<p className="text-muted-foreground text-sm">
					暂无待核销或已生效的样品费抵扣
				</p>
			) : (
				<ul className="divide-y">
					{queue.data.rows.map((row) => (
						<li key={row.id} className="grid gap-2 py-2 text-sm sm:grid-cols-2">
							<div>
								<Link
									className="text-primary underline-offset-4 hover:underline"
									href={url(`/orders/${encodeURIComponent(row.salesOrder.id)}`)}
								>
									{row.salesOrder.orderNumber}
								</Link>
								<span>
									{" "}
									· {row.salesOrder.company.name} · {row.sample.product}
								</span>
								<div>
									{money(row.amount, row.currency)} ·{" "}
									{row.status === "APPLIED"
										? "已核销"
										: row.canFulfill
											? "待核销"
											: "待处理"}
								</div>
								{row.status === "PENDING" &&
									!row.canFulfill &&
									row.canReject && (
										<p className="text-muted-foreground">
											订单进入可核销阶段且样品费符合抵扣条件后可确认
										</p>
									)}
							</div>
							<div className="flex flex-wrap items-center gap-2 sm:justify-end">
								{row.canFulfill && (
									<Button
										size="sm"
										onClick={(event) => {
											rememberTrigger(event.currentTarget);
											setMessage("");
											setAction({ ...row, kind: "fulfill" });
										}}
									>
										确认抵扣
									</Button>
								)}
								{row.canReject && (
									<Button
										size="sm"
										variant="outline"
										onClick={(event) => {
											rememberTrigger(event.currentTarget);
											setMessage("");
											setAction({ ...row, kind: "reject" });
										}}
									>
										驳回
									</Button>
								)}
								{row.allocations.map((allocation) => (
									<div key={allocation.id} className="flex items-center gap-2">
										<span>
											{allocation.receipt.receiptNumber} ·{" "}
											{money(allocation.amount, row.currency)}
										</span>
										{queue.data.canReverse && (
											<Button
												size="sm"
												variant="outline"
												onClick={(event) => {
													rememberTrigger(event.currentTarget);
													setMessage("");
													setAction({
														...row,
														amount: allocation.amount,
														kind: "reverse",
														allocationId: allocation.id,
													});
												}}
											>
												撤销
											</Button>
										)}
									</div>
								))}
							</div>
						</li>
					))}
				</ul>
			)}
			{(queue.data?.total ?? 0) > pageSize && (
				<div className="flex items-center justify-end gap-2 text-sm">
					<Button
						size="sm"
						variant="outline"
						disabled={page === 1}
						onClick={() => setPage(page - 1)}
					>
						上一页
					</Button>
					<span>第 {page} 页</span>
					<Button
						size="sm"
						variant="outline"
						disabled={page * pageSize >= (queue.data?.total ?? 0)}
						onClick={() => setPage(page + 1)}
					>
						下一页
					</Button>
				</div>
			)}
			<Dialog
				open={Boolean(action)}
				onOpenChange={(open) => {
					if (!open && !busy) setAction(undefined);
				}}
			>
				{action && (
					<DialogContent onCloseAutoFocus={restoreFocus}>
						<DialogHeader>
							<DialogTitle>{titles[action.kind]}</DialogTitle>
							<DialogDescription>
								{money(action.amount, action.currency)}
								{action.kind === "fulfill"
									? " 将计入订单回款。"
									: action.kind === "reverse"
										? " 将恢复为样品费可用余额。"
										: " 的抵扣申请将关闭。"}
							</DialogDescription>
						</DialogHeader>
						<form
							className="space-y-4"
							onSubmit={(event) => {
								event.preventDefault();
								if (!busy) void submit(new FormData(event.currentTarget));
							}}
						>
							{action.kind !== "fulfill" && (
								<label className="grid gap-2 text-sm">
									原因
									<Input name="reason" required maxLength={2000} />
								</label>
							)}
							{message && <FinanceError message={message} />}
							<DialogFooter>
								<Button
									type="button"
									variant="outline"
									disabled={busy}
									onClick={() => setAction(undefined)}
								>
									取消
								</Button>
								<Button type="submit" disabled={busy}>
									确认
								</Button>
							</DialogFooter>
						</form>
					</DialogContent>
				)}
			</Dialog>
		</Card>
	);
}

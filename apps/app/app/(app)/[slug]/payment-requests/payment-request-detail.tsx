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
import { type ReactNode, useDeferredValue, useId, useState } from "react";
import { toast } from "sonner";
import {
	AttachmentPreview,
	type AttachmentPreviewItem,
} from "@/components/attachment-preview";
import {
	paymentRequestActionLabels,
	paymentRequestKindLabels,
	purchaseStatusLabels,
} from "@/components/finance/finance-labels";
import {
	FinanceAccessNotice,
	FinanceError,
	FinanceLookup,
	type LookupOption,
	money,
	RequestStatusBadge,
	today,
	useFinanceAccess,
} from "@/components/finance/finance-ui";
import {
	PaymentPrintSheet,
	usePaymentPrint,
} from "@/components/finance/payment-request-print";
import { shanghaiDate } from "@/lib/business-date";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { PurchaseInput, PurchaseSelect } from "../purchase-orders/purchase-ui";
import {
	PaymentRequestEditor,
	uploadPaymentRequestDocument,
} from "./payment-request-editor";

type Detail = RouterOutputs["paymentRequests"]["detail"];
type Action = keyof typeof paymentRequestActionLabels;
type Dialogs =
	| { kind: "action"; action: Action }
	| { kind: "void"; paymentId: string };

export function PaymentRequestDetail({ id }: { id: string }) {
	const trpc = useTRPC();
	const access = useFinanceAccess();
	const url = useWorkspaceUrl();
	const detail = useQuery({
		...trpc.paymentRequests.detail.queryOptions({ id }),
		enabled: access.requestRead,
	});
	const [editing, setEditing] = useState(false);
	const [dialog, setDialog] = useState<Dialogs>();
	const { rememberTrigger, restoreFocus } = useDialogReturnFocus();
	const printing = usePaymentPrint();
	if (!access.requestRead) return <FinanceAccessNotice access={access} />;
	if (detail.isError)
		return (
			<FinanceError message={detail.error.message} retry={detail.refetch} />
		);
	if (detail.isPending) return <p role="status">正在读取请款单</p>;
	const request = detail.data;
	const history = Boolean(request.legacySource);
	if (editing && request.actions.includes("edit"))
		return (
			<PaymentRequestEditor
				defaultApplyDate={shanghaiDate()}
				request={request}
				onCancel={() => setEditing(false)}
				onSaved={() => setEditing(false)}
			/>
		);
	const workflow = request.actions.filter((value): value is Action =>
		Object.hasOwn(paymentRequestActionLabels, value),
	);
	const contractReference =
		request.contractReference ||
		request.orders.map((order) => order.contractNumber).join(" ") ||
		null;
	return (
		<div className="flex min-w-0 flex-col gap-4">
			<Card variant="workspace">
				<div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
					<div className="flex min-w-0 flex-wrap items-center gap-2">
						<h2 className="break-all font-semibold text-base">
							{request.legacyNumber ?? request.requestNumber}
						</h2>
						{history ? (
							<Badge variant="outline">孚盟历史 · 只读</Badge>
						) : (
							<RequestStatusBadge status={request.status} />
						)}
					</div>
					<div className="flex flex-wrap items-center gap-2">
						<Button
							variant="outline"
							onClick={() =>
								printing.print({
									companyName: request.companyName,
									requestNumber: request.legacyNumber ?? request.requestNumber,
									applyDate: request.applyDate,
									dueDate: request.dueDate,
									applicantName: request.owner?.name ?? null,
									payee: request.payee ?? request.supplier?.name ?? null,
									contractReference,
									purchaserName: request.purchaserName,
									currency: request.currency,
									amount: request.amount,
									reason: request.reason,
									notes: request.notes,
									approverName: request.approver?.name ?? null,
								})
							}
						>
							打印
						</Button>
						{request.actions.includes("edit") ? (
							<Button variant="outline" onClick={() => setEditing(true)}>
								编辑
							</Button>
						) : null}
						{workflow.map((value) => (
							<Button
								key={value}
								variant={
									["submit", "approve", "pay"].includes(value)
										? "default"
										: "outline"
								}
								onClick={(event) => {
									rememberTrigger(event.currentTarget);
									setDialog({ kind: "action", action: value });
								}}
							>
								{paymentRequestActionLabels[value]}
							</Button>
						))}
					</div>
				</div>
				{request.payBlockedReason ? (
					<p className="text-muted-foreground text-sm">
						{request.payBlockedReason}
					</p>
				) : null}
				<dl className="grid min-w-0 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
					<Info label="收款单位">
						{request.payee ?? request.supplier?.name ?? "—"}
					</Info>
					<Info label="关联合同号">{contractReference ?? "—"}</Info>
					<Info label="采购人">{request.purchaserName ?? "—"}</Info>
					<Info label="请款类型">{paymentRequestKindLabels[request.kind]}</Info>
					<Info label="关联采购单">
						{request.purchaseOrder ? (
							<Link
								className="text-primary underline-offset-4 hover:underline"
								href={url(
									`/purchase-orders/${encodeURIComponent(request.purchaseOrder.id)}`,
								)}
							>
								{request.purchaseOrder.legacyNumber ??
									request.purchaseOrder.poNumber}
								{purchaseStatusLabels[request.purchaseOrder.status]
									? `（${purchaseStatusLabels[request.purchaseOrder.status]}）`
									: ""}
							</Link>
						) : (
							"—"
						)}
					</Info>
					<Info label="付款金额">
						{money(request.amount, request.currency)}
					</Info>
					<Info label="已付">
						{money(request.paidAmount, request.currency)}
					</Info>
					<Info label="剩余可付">
						{money(request.remainingAmount, request.currency)}
					</Info>
					<Info label="申请日期">{request.applyDate ?? "—"}</Info>
					<Info label="要求付款日期">{request.dueDate ?? "—"}</Info>
					<Info label="申请人">{request.owner?.name ?? "—"}</Info>
					<Info label="审核人">
						{[request.approver?.name, request.backupApprover?.name]
							.filter(Boolean)
							.join(" / ") || "—"}
					</Info>
					<Info label="批准">
						{request.approvedBy
							? `${request.approvedBy.name} · ${request.approvedAt?.slice(0, 10) ?? ""}`
							: "—"}
					</Info>
					<Info label="付款原因" wide>
						{request.reason ?? "—"}
					</Info>
					<Info label="备注" wide>
						{request.notes ?? "—"}
					</Info>
				</dl>
			</Card>
			<Card variant="workspace">
				<CardHeader>
					<CardTitle>关联销售订单</CardTitle>
				</CardHeader>
				{request.orders.length ? (
					<SimpleTable
						variant="list"
						columns={[
							{ header: "订单号" },
							{ header: "客户" },
							{ header: "订单金额" },
						]}
					>
						{request.orders.map((order) => (
							<SimpleTableRow key={order.id}>
								<TableCell>
									<Link
										className="text-primary underline-offset-4 hover:underline"
										href={url(`/orders/${encodeURIComponent(order.id)}`)}
									>
										{order.contractNumber}
									</Link>
								</TableCell>
								<TableCell>{order.company.name}</TableCell>
								<TableCell>
									{money(order.totalAmount, order.currency)}
								</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
				) : (
					<ListEmpty title="没有关联销售订单" />
				)}
			</Card>
			<DocumentsCard request={request} />
			<Card variant="workspace">
				<CardHeader>
					<CardTitle>付款记录</CardTitle>
				</CardHeader>
				{request.payments.length ? (
					<SimpleTable
						variant="list"
						columns={[
							{ header: "付款日期" },
							{ header: "金额" },
							{ header: "人民币" },
							{ header: "付款账户" },
							{ header: "方式／流水号" },
							{ header: "登记人" },
							{ header: "状态" },
							{ header: "操作" },
						]}
					>
						{request.payments.map((payment) => (
							<SimpleTableRow key={payment.id}>
								<TableCell>{payment.paymentDate ?? "—"}</TableCell>
								<TableCell>{money(payment.amount, payment.currency)}</TableCell>
								<TableCell>{money(payment.baseAmount, "CNY")}</TableCell>
								<TableCell>{payment.fundAccount?.name ?? "—"}</TableCell>
								<TableCell>
									{[payment.method, payment.reference]
										.filter(Boolean)
										.join(" · ") || "—"}
								</TableCell>
								<TableCell>{payment.paidBy?.name ?? "—"}</TableCell>
								<TableCell>
									{payment.voidedAt ? (
										<Badge
											variant="outline"
											title={payment.voidReason ?? undefined}
										>
											已作废
										</Badge>
									) : (
										<Badge variant="secondary">有效</Badge>
									)}
								</TableCell>
								<TableCell>
									{payment.canVoid ? (
										<Button
											variant="link"
											size="sm"
											onClick={(event) => {
												rememberTrigger(event.currentTarget);
												setDialog({ kind: "void", paymentId: payment.id });
											}}
										>
											作废
										</Button>
									) : null}
								</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
				) : (
					<ListEmpty title="尚未登记付款" />
				)}
			</Card>
			<Card variant="workspace">
				<CardHeader>
					<CardTitle>处理记录</CardTitle>
				</CardHeader>
				{request.history.length ? (
					<ol className="grid gap-2 text-sm">
						{request.history.map((event) => (
							<li key={event.id} className="flex flex-wrap gap-2">
								<span className="text-muted-foreground">
									{event.changedAt.slice(0, 16).replace("T", " ")}
								</span>
								<span>{event.changedByName ?? "—"}</span>
								<span>{historyLabel(event.action)}</span>
								{event.note ? (
									<span className="text-muted-foreground">{event.note}</span>
								) : null}
							</li>
						))}
					</ol>
				) : (
					<ListEmpty title="没有处理记录" />
				)}
			</Card>
			{dialog?.kind === "action" && request.actions.includes(dialog.action) ? (
				<RequestDialog
					request={request}
					action={dialog.action}
					restoreFocus={restoreFocus}
					close={() => setDialog(undefined)}
				/>
			) : null}
			{dialog?.kind === "void" ? (
				<VoidPaymentDialog
					request={request}
					paymentId={dialog.paymentId}
					restoreFocus={restoreFocus}
					close={() => setDialog(undefined)}
				/>
			) : null}
			<PaymentPrintSheet data={printing.data} />
		</div>
	);
}

function fileSize(bytes: number) {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function DocumentsCard({ request }: { request: Detail }) {
	const trpc = useTRPC();
	const refresh = useRefresh(request.id);
	const inputId = useId();
	const remove = useMutation(
		trpc.paymentRequests.deleteDocument.mutationOptions(),
	);
	const [uploading, setUploading] = useState(false);
	const [confirm, setConfirm] = useState<string | null>(null);
	const target = request.documents.find((row) => row.id === confirm);
	return (
		<Card variant="workspace">
			<CardHeader>
				<CardTitle>附件</CardTitle>
			</CardHeader>
			{request.documents.length ? (
				<SimpleTable
					variant="list"
					columns={[
						{ header: "文件名" },
						{ header: "大小" },
						{ header: "上传人" },
						{ header: "上传时间" },
						{ header: "操作" },
					]}
				>
					{(() => {
						const previewItems: AttachmentPreviewItem[] = request.documents.map(
							(item) => ({
								pdfSource: { kind: "paymentRequestDocument", documentId: item.id },
								filename: item.name,
								mimeType: item.mimeType,
								url: `/api/payment-request-documents/${encodeURIComponent(request.id)}/${encodeURIComponent(item.id)}`,
							}),
						);
						return request.documents.map((document, index) => (
							<SimpleTableRow key={document.id}>
								<TableCell>
									<AttachmentPreview
										filename={document.name}
										mimeType={document.mimeType}
										url={`/api/payment-request-documents/${encodeURIComponent(request.id)}/${encodeURIComponent(document.id)}`}
										items={previewItems}
										initialIndex={index}
									/>
								</TableCell>
								<TableCell>{fileSize(document.byteSize)}</TableCell>
								<TableCell>{document.createdBy?.name ?? "—"}</TableCell>
								<TableCell>
									{document.createdAt.slice(0, 16).replace("T", " ")}
								</TableCell>
								<TableCell>
									{request.canManageDocuments ? (
										<Button
											variant="link"
											size="sm"
											onClick={() => setConfirm(document.id)}
										>
											删除
										</Button>
									) : null}
								</TableCell>
							</SimpleTableRow>
						));
					})()}
				</SimpleTable>
			) : (
				<ListEmpty title="还没有附件" />
			)}
			{request.canManageDocuments && request.documentStorage ? (
				<div className="flex flex-wrap items-center gap-2">
					<label htmlFor={inputId} className="text-sm">
						上传附件
					</label>
					<input
						id={inputId}
						type="file"
						disabled={uploading}
						className="max-w-full text-sm"
						onChange={async (event) => {
							const input = event.currentTarget;
							const file = input.files?.[0];
							if (!file) return;
							setUploading(true);
							try {
								await uploadPaymentRequestDocument(request.id, file);
								await refresh();
								toast.success(`已上传 ${file.name}`);
							} catch (error) {
								toast.error(
									error instanceof Error ? error.message : "附件上传失败",
								);
							} finally {
								input.value = "";
								setUploading(false);
							}
						}}
					/>
					{uploading ? (
						<span role="status" className="text-muted-foreground text-sm">
							正在上传
						</span>
					) : null}
				</div>
			) : request.canManageDocuments ? (
				<p className="text-muted-foreground text-sm">附件存储尚未配置</p>
			) : null}
			<Dialog
				open={!!target}
				onOpenChange={(open) => !open && !remove.isPending && setConfirm(null)}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>删除附件</DialogTitle>
						<DialogDescription>
							{target?.name}。删除后文件无法恢复。
						</DialogDescription>
					</DialogHeader>
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							disabled={remove.isPending}
							onClick={() => setConfirm(null)}
						>
							取消
						</Button>
						<Button
							type="button"
							variant="destructive"
							disabled={remove.isPending}
							onClick={async () => {
								if (!target) return;
								try {
									await remove.mutateAsync({
										id: request.id,
										documentId: target.id,
									});
									await refresh();
									toast.success("附件已删除");
									setConfirm(null);
								} catch (error) {
									toast.error(
										error instanceof Error ? error.message : "删除失败，请重试",
									);
								}
							}}
						>
							确认删除
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</Card>
	);
}

const HISTORY: Record<string, string> = {
	create: "新建",
	edit: "编辑",
	submit: "提交审批",
	approve: "批准",
	reject: "驳回",
	reopen: "退回草稿",
	cancel: "取消",
	pay: "登记付款",
	voidPayment: "作废付款",
};
const historyLabel = (action: string) => HISTORY[action] ?? action;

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

function useRefresh(id: string) {
	const trpc = useTRPC();
	const client = useQueryClient();
	return () =>
		Promise.all([
			client.invalidateQueries(trpc.paymentRequests.pathFilter()),
			client.invalidateQueries(trpc.finance.pathFilter()),
			client.invalidateQueries(trpc.paymentRequests.detail.queryFilter({ id })),
		]);
}

function RequestDialog({
	request,
	action,
	close,
	restoreFocus,
}: {
	request: Detail;
	action: Action;
	close: () => void;
	restoreFocus: (event: Event) => void;
}) {
	const trpc = useTRPC();
	const refresh = useRefresh(request.id);
	const formId = useId();
	const submit = useMutation(trpc.paymentRequests.submit.mutationOptions());
	const transition = useMutation(
		trpc.paymentRequests.transition.mutationOptions(),
	);
	const pay = useMutation(trpc.paymentRequests.pay.mutationOptions());
	const [approver, setApprover] = useState<LookupOption | null>(
		request.approver
			? { id: request.approver.id, label: request.approver.name }
			: null,
	);
	const [backup, setBackup] = useState<LookupOption | null>(null);
	const [approverQuery, setApproverQuery] = useState("");
	const [account, setAccount] = useState<string>("none");
	const [message, setMessage] = useState("");
	const options = useQuery({
		...trpc.paymentRequests.options.queryOptions({
			approverQuery: useDeferredValue(approverQuery.trim()).slice(0, 100),
		}),
		enabled: action === "submit" || action === "pay",
	});
	const approvers = (options.data?.approvers ?? []).map((row) => ({
		id: row.id,
		label: row.name,
	}));
	const pending = submit.isPending || transition.isPending || pay.isPending;

	async function run(form: FormData) {
		setMessage("");
		const field = (name: string) => String(form.get(name) ?? "").trim();
		const record = { id: request.id, version: request.version };
		try {
			if (action === "submit") {
				if (!approver) return;
				await submit.mutateAsync({
					...record,
					approverId: approver.id,
					backupApproverId: backup?.id ?? null,
				});
			} else if (action === "pay") {
				await pay.mutateAsync({
					...record,
					amount: field("amount"),
					paymentDate: field("paymentDate"),
					exchangeRate: field("exchangeRate") || null,
					method: field("method") || null,
					reference: field("reference") || null,
					fundAccountId: account === "none" ? null : account,
					notes: field("notes") || null,
				});
			} else {
				await transition.mutateAsync({
					...record,
					action,
					note: field("note") || null,
				});
			}
			await refresh();
			toast.success(`${paymentRequestActionLabels[action]}已完成`);
			close();
		} catch (error) {
			setMessage(error instanceof Error ? error.message : "操作失败，请重试");
		}
	}

	return (
		<Dialog open onOpenChange={(open) => !open && !pending && close()}>
			<DialogContent scrollable onCloseAutoFocus={restoreFocus}>
				<DialogHeader>
					<DialogTitle>{paymentRequestActionLabels[action]}</DialogTitle>
					<DialogDescription>
						{request.requestNumber} · {money(request.amount, request.currency)}
						{action === "submit"
							? " · 申请人和提交人不能审批自己的请款单"
							: action === "pay"
								? " · 申请人、提交人和审批人不能登记本单付款"
								: ""}
					</DialogDescription>
				</DialogHeader>
				<form
					id={formId}
					onSubmit={(event) => {
						event.preventDefault();
						if (!pending) void run(new FormData(event.currentTarget));
					}}
				>
					<fieldset disabled={pending} className="grid min-w-0 gap-3">
						{action === "submit" ? (
							<>
								<FinanceLookup
									label="审批人"
									value={approver}
									options={approvers.filter((row) => row.id !== backup?.id)}
									onSearch={setApproverQuery}
									loading={options.isPending}
									error={options.isError}
									onChange={setApprover}
								/>
								<FinanceLookup
									label="备用审批人"
									value={backup}
									options={approvers.filter((row) => row.id !== approver?.id)}
									onSearch={setApproverQuery}
									loading={options.isPending}
									error={options.isError}
									clearable
									placeholder="不指定备用审批人"
									onChange={setBackup}
								/>
							</>
						) : action === "pay" ? (
							<>
								<PurchaseInput
									name="amount"
									label={`付款金额（${request.currency}）`}
									inputMode="decimal"
									defaultValue={request.remainingAmount}
									required
									pattern="^\d{1,14}(\.\d{1,4})?$"
									hint={`剩余可付 ${money(request.remainingAmount, request.currency)}`}
								/>
								<PurchaseInput
									name="paymentDate"
									type="date"
									label="付款日期"
									defaultValue={today()}
									required
								/>
								{request.currency === "CNY" ? null : (
									<PurchaseInput
										name="exchangeRate"
										label={`汇率（每 100 ${request.currency} 折人民币）`}
										inputMode="decimal"
										required
										pattern="^\d{1,10}(\.\d{1,8})?$"
									/>
								)}
								<PurchaseSelect<string>
									label="付款账户"
									field
									value={account}
									choices={[
										{ value: "none", label: "不指定" },
										...(options.data?.fundAccounts ?? []).map((row) => ({
											value: row.id,
											label: row.name,
										})),
									]}
									onChange={setAccount}
								/>
								<PurchaseInput name="method" label="付款方式" maxLength={100} />
								<PurchaseInput
									name="reference"
									label="银行流水号"
									maxLength={200}
								/>
								<PurchaseInput
									name="notes"
									label="备注"
									multiline
									maxLength={2000}
								/>
							</>
						) : (
							<PurchaseInput
								name="note"
								label={action === "reject" ? "驳回原因" : "说明"}
								multiline
								required={action === "reject"}
								maxLength={2000}
							/>
						)}
					</fieldset>
				</form>
				{message ? <FinanceError message={message} /> : null}
				<DialogFooter>
					<Button
						type="button"
						variant="outline"
						disabled={pending}
						onClick={close}
					>
						取消
					</Button>
					<Button
						type="submit"
						form={formId}
						disabled={pending || (action === "submit" && !approver)}
						variant={
							action === "reject" || action === "cancel"
								? "destructive"
								: "default"
						}
					>
						确认
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function VoidPaymentDialog({
	request,
	paymentId,
	close,
	restoreFocus,
}: {
	request: Detail;
	paymentId: string;
	close: () => void;
	restoreFocus: (event: Event) => void;
}) {
	const trpc = useTRPC();
	const refresh = useRefresh(request.id);
	const formId = useId();
	const mutation = useMutation(
		trpc.paymentRequests.voidPayment.mutationOptions(),
	);
	const [message, setMessage] = useState("");
	const payment = request.payments.find((row) => row.id === paymentId);
	return (
		<Dialog
			open
			onOpenChange={(open) => !open && !mutation.isPending && close()}
		>
			<DialogContent onCloseAutoFocus={restoreFocus}>
				<DialogHeader>
					<DialogTitle>作废付款记录</DialogTitle>
					<DialogDescription>
						{payment
							? `${payment.paymentDate} · ${money(payment.amount, payment.currency)}`
							: ""}
						。作废后这笔付款不再计入已付，记录保留可查。
					</DialogDescription>
				</DialogHeader>
				<form
					id={formId}
					onSubmit={async (event) => {
						event.preventDefault();
						setMessage("");
						try {
							await mutation.mutateAsync({
								paymentId,
								reason: String(
									new FormData(event.currentTarget).get("reason") ?? "",
								).trim(),
							});
							await refresh();
							toast.success("付款记录已作废");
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

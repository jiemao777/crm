"use client";

import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Card, CardHeader, CardTitle } from "@crm/ui/components/card";
import { ListEmpty } from "@crm/ui/components/list-workspace";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { type PurchaseCopyKey, purchaseActions } from "./purchase-copy";
import { PurchaseOrderEditor } from "./purchase-order-editor";
import {
	type PurchaseAction,
	PurchaseWorkflowDialog,
} from "./purchase-order-workflow";
import {
	dateKey,
	displayAmount,
	PurchaseError,
	PurchasePermissionsNotice,
	PurchaseStatus,
	usePurchaseCopy,
	usePurchasePermissions,
} from "./purchase-ui";

type PurchaseOrder = RouterOutputs["purchaseOrders"]["detail"];

export function PurchaseOrderDetail({ id }: { id: string }) {
	const copy = usePurchaseCopy();
	const trpc = useTRPC();
	const permissions = usePurchasePermissions();
	const detail = useQuery({
		...trpc.purchaseOrders.detail.queryOptions({ id }),
		enabled: permissions.read,
	});
	const [editing, setEditing] = useState(false);
	const [action, setAction] = useState<PurchaseAction>();

	if (!permissions.read)
		return <PurchasePermissionsNotice access={permissions} />;
	if (detail.isError)
		return (
			<PurchaseError message={detail.error.message} retry={detail.refetch} />
		);
	if (detail.isPending) return <p role="status">{copy("loading")}</p>;

	const order = detail.data;
	const isHistory = Boolean(order.legacySource);
	const actions = isHistory ? [] : order.actions;
	const workflow = actions.filter((value): value is PurchaseAction =>
		Object.hasOwn(purchaseActions, value),
	);
	if (editing && actions.includes("edit")) {
		return (
			<PurchaseOrderEditor
				order={order}
				onCancel={() => setEditing(false)}
				onSaved={() => setEditing(false)}
			/>
		);
	}
	return (
		<div className="flex min-w-0 flex-col gap-4">
			<Card variant="workspace">
				<div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
					<div className="flex min-w-0 flex-wrap items-center gap-2">
						<h2 className="break-all font-semibold text-base">
							{order.legacyNumber ?? order.poNumber}
						</h2>
						{isHistory ? (
							<Badge variant="outline">{copy("historicalReadOnly")}</Badge>
						) : (
							<PurchaseStatus status={order.status} />
						)}
					</div>
					<div className="flex flex-wrap items-center gap-2">
						{order.actions.includes("export") ? (
							<Button variant="outline" asChild>
								<a
									href={`/api/purchase-orders/${encodeURIComponent(order.id)}/pdf`}
								>
									{copy("pdf")}
								</a>
							</Button>
						) : null}
						{actions.includes("edit") ? (
							<Button variant="outline" onClick={() => setEditing(true)}>
								{copy("edit")}
							</Button>
						) : null}
						{workflow.map((value) => (
							<Button
								key={value}
								variant={
									value === "submit" || value === "approve"
										? "default"
										: "outline"
								}
								onClick={() => setAction(value)}
							>
								{copy(purchaseActions[value])}
							</Button>
						))}
					</div>
				</div>
				<PurchaseHeader order={order} />
			</Card>
			<PurchaseItems order={order} />
			<PurchaseHistory order={order} />
			{action && actions.includes(action) ? (
				<PurchaseWorkflowDialog
					key={action}
					order={order}
					action={action}
					close={() => setAction(undefined)}
				/>
			) : null}
		</div>
	);
}

function PurchaseHeader({ order }: { order: PurchaseOrder }) {
	const copy = usePurchaseCopy();
	const fields: [PurchaseCopyKey, ReactNode][] = [
		["supplier", order.supplier?.name],
		["supplierOrderNumber", order.supplierOrderNumber],
		["orderDate", dateKey(order.orderDate)],
		["plannedDelivery", dateKey(order.expectedDeliveryDate)],
		["actualDelivery", dateKey(order.actualDeliveryDate)],
		["etd", dateKey(order.etd)],
		["eta", dateKey(order.eta)],
		["trackingNo", order.trackingNo],
		["carrier", order.carrier],
		["owner", order.owner?.name],
		["orderCurrency", order.currency],
		["rate", order.exchangeRate],
		["amount", displayAmount(order.totalAmount, order.currency)],
		["shippingCost", displayAmount(order.shippingCost, order.currency)],
		["taxAmount", displayAmount(order.taxAmount, order.currency)],
		["baseTotal", displayAmount(order.baseTotalAmount, order.baseCurrency)],
		["paymentTerms", order.paymentTerms],
		["paymentNetDays", order.paymentNetDays],
		["incoterm", order.incoterm],
		["submittedBy", order.submittedBy?.name],
		["approver", order.approver?.name],
		["backupApprover", order.backupApprover?.name],
		["approvedBy", order.approvedBy?.name],
		["originalStatus", order.legacyStatus],
		["originalApproval", order.legacyApprovalStatus],
		["originalStep", order.legacyWorkflowStep],
		["notes", order.notes],
	];
	return (
		<dl className="grid min-w-0 grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
			{fields
				.filter(([, value]) => value != null && value !== "" && value !== "—")
				.map(([label, value]) => (
					<div key={label} className="min-w-0">
						<dt className="text-muted-foreground text-xs">{copy(label)}</dt>
						<dd className="break-words whitespace-pre-line text-sm">{value}</dd>
					</div>
				))}
		</dl>
	);
}

function PurchaseItems({ order }: { order: PurchaseOrder }) {
	const copy = usePurchaseCopy();
	const url = useWorkspaceUrl();
	return (
		<Card variant="workspace">
			<CardHeader>
				<CardTitle>
					<h2>{copy("items")}</h2>
				</CardTitle>
			</CardHeader>
			{order.items.length ? (
				<>
					<SimpleTable
						variant="list"
						columns={[
							{ header: copy("productName") },
							{ header: copy("sourceLine") },
							{ header: copy("specification") },
							{ header: copy("supplierSku") },
							{ header: copy("hsCode") },
							{ header: copy("quantity") },
							{ header: copy("unitPrice") },
							{ header: copy("amount") },
							{ header: copy("rate") },
							{ header: copy("baseTotal") },
							{ header: copy("notes") },
						]}
					>
						{order.items.map((item) => (
							<SimpleTableRow key={item.id}>
								<TableCell>{item.productName}</TableCell>
								<TableCell>
									{item.salesOrderItem ? (
										<Button variant="link" asChild>
											<Link
												href={url(
													`/orders/${encodeURIComponent(item.salesOrderItem.order.id)}`,
												)}
											>
												{item.salesOrderItem.order.orderNumber} ·{" "}
												{item.salesOrderItem.productName ||
													item.salesOrderItem.description}
											</Link>
										</Button>
									) : (
										"—"
									)}
								</TableCell>
								<TableCell>{item.specification ?? "—"}</TableCell>
								<TableCell>{item.supplierSku ?? "—"}</TableCell>
								<TableCell>{item.hsCode ?? "—"}</TableCell>
								<TableCell>
									{[item.quantity, item.unit].filter(Boolean).join(" ")}
								</TableCell>
								<TableCell>
									{displayAmount(item.unitPrice, item.currency)}
								</TableCell>
								<TableCell>
									{displayAmount(item.amount, item.currency)}
								</TableCell>
								<TableCell>{item.exchangeRate ?? "—"}</TableCell>
								<TableCell>
									{displayAmount(item.baseAmount, order.baseCurrency)}
								</TableCell>
								<TableCell>{item.notes ?? "—"}</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
					{order.currencyTotals.length > 0 ? (
						<div className="flex flex-wrap items-center gap-2">
							<span className="text-muted-foreground text-sm">
								{copy("amountByCurrency")}
							</span>
							{order.currencyTotals.map(({ currency, amount }) => (
								<Badge key={currency} variant="secondary">
									{displayAmount(amount, currency)}
								</Badge>
							))}
						</div>
					) : null}
				</>
			) : (
				<ListEmpty title={copy("noLines")} />
			)}
		</Card>
	);
}

function PurchaseHistory({ order }: { order: PurchaseOrder }) {
	const copy = usePurchaseCopy();
	const { locale } = useLanguage();
	const time = new Intl.DateTimeFormat(locale, {
		dateStyle: "short",
		timeStyle: "short",
		timeZone: "UTC",
	});
	return (
		<Card variant="workspace">
			<CardHeader>
				<CardTitle>
					<h2>{copy("history")}</h2>
				</CardTitle>
			</CardHeader>
			{order.history.length ? (
				<SimpleTable
					variant="list"
					columns={[
						{ header: copy("historyTime") },
						{ header: copy("historyAction") },
						{ header: copy("historyChange") },
						{ header: copy("historyActor") },
						{ header: copy("notes") },
					]}
				>
					{order.history.map((record) => {
						const action =
							record.action === "autoApprove"
								? "autoApprove"
								: purchaseActions[record.action as PurchaseAction];
						return (
							<SimpleTableRow key={record.id}>
								<TableCell>
									<time dateTime={String(record.changedAt)}>
										{time.format(new Date(record.changedAt))} UTC
									</time>
								</TableCell>
								<TableCell>{action ? copy(action) : record.action}</TableCell>
								<TableCell>
									<div className="flex items-center gap-2">
										{record.fromStatus ? (
											<>
												<PurchaseStatus status={record.fromStatus} />
												<span aria-hidden="true">→</span>
											</>
										) : null}
										<PurchaseStatus status={record.toStatus} />
									</div>
								</TableCell>
								<TableCell>{record.changedByName ?? "—"}</TableCell>
								<TableCell>{record.note ?? "—"}</TableCell>
							</SimpleTableRow>
						);
					})}
				</SimpleTable>
			) : (
				<ListEmpty title={copy("noHistory")} />
			)}
		</Card>
	);
}

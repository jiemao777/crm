"use client";

import Add from "@carbon/icons-react/es/Add";
import ChevronRight from "@carbon/icons-react/es/ChevronRight";
import OverflowMenuVertical from "@carbon/icons-react/es/OverflowMenuVertical";
import TrashCan from "@carbon/icons-react/es/TrashCan";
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
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@crm/ui/components/dropdown-menu";
import { FormLayout, FormSection } from "@crm/ui/components/form-layout";
import { Icon } from "@crm/ui/components/icon";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { Spinner } from "@crm/ui/components/spinner";
import { TableCell, TableRow } from "@crm/ui/components/table";
import { formatMoney } from "@crm/ui/lib/format";
import { cn } from "@crm/ui/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { Fragment, useState } from "react";
import { toast } from "sonner";
import { DetailSheetPanel } from "@/components/detail-sheet";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { CreateOrderForm } from "../create-order-form";
import { OrderFacts, OrderItems, OrderPayments } from "../order-detail-parts";
import { OrderDocumentGenerate } from "../order-document-generate";
import { OrderFees } from "../order-fees";
import { OrderFundAccountEditor } from "../order-fund-account";
import { OrderName } from "../order-name";
import { OrderStatusBadge, OrderStatusSelect } from "../order-status";
import { canOperateSalesOrder } from "../sales-order-workflow";

type Order = RouterOutputs["deals"]["orders"][number];
type Payment = Order["payments"][number];

function isOverdue(payment: Payment): boolean {
	if (payment.receivedAt !== null || payment.expectedAt === null) return false;
	return new Date(payment.expectedAt).getTime() < Date.now();
}

export function OrdersPanel({
	dealId,
	companyId,
	dealName,
	initialOrderId = null,
	readOnly = false,
}: {
	dealId: string;
	companyId: string;
	dealName?: string | null;
	initialOrderId?: string | null;
	readOnly?: boolean;
}) {
	const { t } = useLanguage();
	const url = useWorkspaceUrl();
	const orderColumns = [
		{ header: "", width: "w-8", srLabel: t("common.detail") },
		{ header: t("order.order") },
		{ header: t("common.status"), width: "9rem" },
		{ header: t("order.total"), align: "right" as const, width: "9rem" },
		{ header: t("order.payments"), width: "16rem" },
		{ header: "", width: "14rem" },
	];
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const [adding, setAdding] = useState(false);
	const [expandedOrderId, setExpandedOrderId] = useState<
		string | null | undefined
	>(initialOrderId ?? undefined);
	const [removing, setRemoving] = useState<Order | null>(null);
	const orders = useQuery(trpc.deals.orders.queryOptions({ id: dealId }));
	const invalidate = () => {
		void queryClient.invalidateQueries({
			queryKey: trpc.deals.orders.pathKey(),
		});
		void queryClient.invalidateQueries({
			queryKey: trpc.deals.orderList.pathKey(),
		});
	};

	const update = useMutation(
		trpc.deals.updateOrder.mutationOptions({
			onSuccess: () => {
				toast.success(t("order.updated"));
				void invalidate();
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	const remove = useMutation(
		trpc.deals.deleteOrder.mutationOptions({
			onSuccess: () => {
				toast.success(t("order.removed"));
				setRemoving(null);
				void invalidate();
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	const rows = orders.data ?? [];
	const fallbackExpandedId = rows.length === 1 ? (rows[0]?.id ?? null) : null;
	const openOrderId =
		expandedOrderId === undefined ? fallbackExpandedId : expandedOrderId;
	const toggleOrder = (id: string) =>
		setExpandedOrderId((current) => {
			const currentId = current === undefined ? fallbackExpandedId : current;
			return currentId === id ? null : id;
		});

	return (
		<DetailSheetPanel>
			<div className="flex items-center justify-between">
				<h3 className="font-medium text-sm">{t("order.title")}</h3>
				{readOnly ? null : (
					<Button
						type="button"
						size="sm"
						variant="outline"
						onClick={() => setAdding((value) => !value)}
					>
						<Icon icon={Add} data-icon="inline-start" />
						{t("order.new")}
					</Button>
				)}
			</div>

			{readOnly ? null : (
				<CreateOrderForm
					dealId={dealId}
					open={adding}
					onCancel={() => setAdding(false)}
					onCreated={() => setAdding(false)}
				/>
			)}

			{orders.isPending ? (
				<p className="text-muted-foreground text-sm">{t("order.loading")}</p>
			) : rows.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					{t(readOnly ? "order.readOnlyEmpty" : "order.empty")}
				</p>
			) : (
				<SimpleTable columns={orderColumns}>
					{rows.map((order) => {
						const open = openOrderId === order.id;
						const overdueCount = order.payments.filter(isOverdue).length;
						const outstanding = Math.max(
							order.totalCents - order.receivedCents,
							0,
						);
						const panelId = `order-detail-${order.id}`;
						return (
							<Fragment key={order.id}>
								<SimpleTableRow
									clickable
									expandable
									aria-expanded={open}
									onClick={() => toggleOrder(order.id)}
								>
									<TableCell className="w-8 pr-0">
										<ChevronRight
											size={12}
											aria-hidden="true"
											className={cn(
												"inline-block text-muted-foreground transition-transform",
												open && "rotate-90",
											)}
										/>
									</TableCell>
									<TableCell>
										<button
											type="button"
											aria-expanded={open}
											aria-controls={panelId}
											onClick={(event) => {
												event.stopPropagation();
												toggleOrder(order.id);
											}}
											className="block max-w-full text-left font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
										>
											{order.orderNumber}
										</button>
										<span className="mt-0.5 block font-normal text-xs">
											<OrderName
												orderName={order.orderName}
												dealName={dealName}
												className="flex items-center"
												muted
											/>
										</span>
									</TableCell>
									<TableCell>
										<OrderStatusBadge
											status={order.status}
											option={order.statusOption}
										/>
									</TableCell>
									<TableCell className="text-right font-medium tabular-nums">
										{formatMoney(order.totalCents, order.currency)}
									</TableCell>
									<TableCell>
										<span className="block text-xs">
											{t("order.receivedSummary", {
												received: formatMoney(
													order.receivedCents,
													order.currency,
												),
												outstanding: formatMoney(outstanding, order.currency),
											})}
										</span>
										{overdueCount > 0 ? (
											<span className="block text-destructive text-xs">
												{t("order.overdueCount", { count: overdueCount })}
											</span>
										) : null}
									</TableCell>
									<TableCell onClick={(event) => event.stopPropagation()}>
										<div className="flex items-center justify-end gap-1">
											<Button asChild type="button" variant="outline" size="sm">
												<Link
													href={url(`/orders/${encodeURIComponent(order.id)}`)}
												>
													查看订单
												</Link>
											</Button>
											{readOnly ? null : (
												<>
													{canOperateSalesOrder(order) && (
														<OrderDocumentGenerate
															companyId={companyId}
															orderId={order.id}
														/>
													)}
													{order.approvalState !== "SUBMITTED" &&
														order.approvalState !== "APPROVED" && (
															<DropdownMenu>
																<DropdownMenuTrigger asChild>
																	<Button
																		type="button"
																		variant="ghost"
																		size="icon-sm"
																		aria-label={t("common.moreActions")}
																	>
																		<Icon icon={OverflowMenuVertical} />
																	</Button>
																</DropdownMenuTrigger>
																<DropdownMenuContent
																	align="end"
																	className="min-w-44"
																>
																	<DropdownMenuItem
																		variant="destructive"
																		onSelect={() => setRemoving(order)}
																	>
																		<Icon icon={TrashCan} />
																		{t("order.remove")}
																	</DropdownMenuItem>
																</DropdownMenuContent>
															</DropdownMenu>
														)}
												</>
											)}
										</div>
									</TableCell>
								</SimpleTableRow>
								{open ? (
									<TableRow className="hover:bg-transparent">
										<TableCell
											id={panelId}
											colSpan={orderColumns.length}
											className="p-0"
										>
											<OrderDetail
												order={order}
												dealName={dealName}
												readOnly={readOnly}
												statusPending={update.isPending}
												onStatusChange={(statusOptionId) =>
													update.mutate({
														id: order.id,
														data: { statusOptionId },
													})
												}
												onChanged={() => void invalidate()}
											/>
										</TableCell>
									</TableRow>
								) : null}
							</Fragment>
						);
					})}
				</SimpleTable>
			)}

			<AlertDialog
				open={removing !== null}
				onOpenChange={(open) => {
					if (!open) setRemoving(null);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{t("order.removeTitle", { number: removing?.orderNumber ?? "" })}
						</AlertDialogTitle>
						<AlertDialogDescription>
							<span className="block">
								{removing
									? t("order.removeSummary", {
											name: removing.orderName?.trim() || "—",
											total: formatMoney(
												removing.totalCents,
												removing.currency,
											),
										})
									: null}
							</span>
							<span className="block">{t("order.removeConsequence")}</span>
							{removing?.receivedCents ? (
								<span className="block">
									{t("order.removeReceived", {
										received: formatMoney(
											removing.receivedCents,
											removing.currency,
										),
									})}
								</span>
							) : null}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							disabled={remove.isPending}
							onClick={() => {
								if (removing) remove.mutate({ id: removing.id });
							}}
						>
							{t("common.delete")}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</DetailSheetPanel>
	);
}

function OrderDetail({
	order,
	dealName,
	readOnly,
	statusPending,
	onStatusChange,
	onChanged,
}: {
	order: Order;
	dealName?: string | null;
	readOnly: boolean;
	statusPending: boolean;
	onStatusChange: (status: string) => void;
	onChanged: () => void;
}) {
	const { t } = useLanguage();
	const operational = canOperateSalesOrder(order);
	const editableTerms =
		!readOnly &&
		order.approvalState !== "SUBMITTED" &&
		order.approvalState !== "APPROVED";
	return (
		<div className="flex flex-col gap-5 border-t bg-muted/20">
			<FormLayout className="max-w-none gap-4 p-4">
				<FormSection title="订单状态">
					<div className="flex flex-wrap items-center gap-3">
						{readOnly || !operational ? (
							<OrderStatusBadge
								status={order.status}
								option={order.statusOption}
							/>
						) : (
							<>
								<OrderStatusSelect
									value={order.statusOptionId}
									disabled={statusPending}
									onChange={onStatusChange}
								/>
								<span className="text-muted-foreground text-xs">
									{t("order.changeStatusHint")}
								</span>
							</>
						)}
					</div>
				</FormSection>

				<FormSection title="基本信息">
					<OrderFacts order={order} ownerName={null} dealName={dealName} />
				</FormSection>

				<FormSection title="订单条目">
					<OrderItems order={order} />
				</FormSection>
				<FormSection title="资金账户">
					<OrderFundAccountEditor
						orderId={order.id}
						account={order.fundAccount}
						canEdit={editableTerms}
					/>
				</FormSection>
				<FormSection title={t("orderFee.detail")}>
					<OrderFees order={order} canEdit={editableTerms} />
				</FormSection>

				<FormSection title="回款记录">
					<OrderPayments
						order={order}
						readOnly={readOnly || !operational}
						onChanged={onChanged}
					/>
				</FormSection>
			</FormLayout>
		</div>
	);
}

"use client";

import ArrowLeft from "@carbon/icons-react/es/ArrowLeft";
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
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@crm/ui/components/dropdown-menu";
import { EmptyCellValue } from "@crm/ui/components/empty-cell";
import { Icon } from "@crm/ui/components/icon";
import { Spinner } from "@crm/ui/components/spinner";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@crm/ui/components/tabs";
import { formatMoney } from "@crm/ui/lib/format";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { StartShipmentButton } from "@/app/(app)/[slug]/shipments/start-shipment-button";
import { FumengTradeAttachments } from "@/components/crm/fumeng-trade-attachments";
import { savingField } from "@/components/crm/inline-field";
import { OrderAttachments } from "@/components/crm/order-attachments";
import {
	formatOrderDate,
	OrderFacts,
	OrderItems,
	OrderPayments,
} from "@/components/crm/order-detail-parts";
import { OrderDocumentGenerate } from "@/components/crm/order-document-generate";
import { OrderDocuments } from "@/components/crm/order-documents";
import { OrderFees } from "@/components/crm/order-fees";
import { OrderFundAccountEditor } from "@/components/crm/order-fund-account";
import { formatCny } from "@/components/crm/order-money";
import { OrderName } from "@/components/crm/order-name";
import { OrderSamplesPanel } from "@/components/crm/order-sample-choices";
import {
	OrderStatusBadge,
	OrderStatusSelect,
} from "@/components/crm/order-status";
import {
	canOperateSalesOrder,
	SalesApproval,
	SalesMilestones,
} from "@/components/crm/sales-order-workflow";
import {
	SalesTradeFields,
	salesTradeDraft,
	salesTradePayload,
} from "@/components/crm/sales-trade-fields";
import { Timeline } from "@/components/crm/timeline/timeline";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

function SummaryField({
	label,
	children,
}: {
	label: string;
	children: React.ReactNode;
}) {
	return (
		<div className="flex min-w-0 flex-col gap-1">
			<dt className="text-muted-foreground text-xs">{label}</dt>
			<dd className="min-w-0 truncate font-medium text-sm">
				{children === null || children === undefined || children === "" ? (
					<EmptyCellValue />
				) : (
					children
				)}
			</dd>
		</div>
	);
}

function Panel({
	title,
	action,
	children,
}: {
	title: string;
	action?: React.ReactNode;
	children: React.ReactNode;
}) {
	return (
		<section className="flex flex-col gap-3 rounded-lg border bg-card p-4">
			<div className="flex items-center justify-between gap-3">
				<h2 className="font-semibold text-base">{title}</h2>
				{action}
			</div>
			{children}
		</section>
	);
}

export function OrderDetailPage({ orderId }: { orderId: string }) {
	const { t } = useLanguage();
	const trpc = useTRPC();
	const { permission, can } = useAccess();
	const canReadOrderAttachments =
		permission?.systemRole === "owner" ||
		permission?.systemRole === "admin" ||
		(permission?.enabled && can("sales_order", "read"));
	const workspaceUrl = useWorkspaceUrl();
	const queryClient = useQueryClient();
	const [confirming, setConfirming] = useState<"cancel" | "delete" | null>(
		null,
	);

	const query = useQuery(trpc.deals.order.queryOptions({ id: orderId }));
	const users = useQuery(trpc.users.list.queryOptions());
	const order = query.data;
	const readOnly = order?.company.poolState === "PUBLIC";

	const invalidate = () => {
		void queryClient.invalidateQueries({
			queryKey: trpc.deals.order.pathKey(),
		});
		void queryClient.invalidateQueries({
			queryKey: trpc.deals.orders.pathKey(),
		});
		void queryClient.invalidateQueries({
			queryKey: trpc.deals.orderList.pathKey(),
		});
		void queryClient.invalidateQueries({
			queryKey: trpc.deals.orderSampleChoices.queryKey({ id: orderId }),
		});
	};

	const update = useMutation(
		trpc.deals.updateOrder.mutationOptions({
			onSuccess: () => {
				toast.success(t("order.updated"));
				invalidate();
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	const remove = useMutation(
		trpc.deals.deleteOrder.mutationOptions({
			onSuccess: () => {
				toast.success(t("order.removed"));
				invalidate();
				window.location.assign(workspaceUrl("/orders"));
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	if (query.isPending)
		return (
			<div className="flex flex-1 items-center justify-center">
				<Spinner />
			</div>
		);

	if (!order)
		return (
			<div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
				<p className="font-medium text-sm">无法加载该订单</p>
				<p className="text-muted-foreground text-xs">
					订单不存在，或当前账号没有读取权限。
				</p>
				<Button asChild variant="outline" size="sm">
					<Link href={workspaceUrl("/orders")}>返回订单列表</Link>
				</Button>
			</div>
		);

	const history = Boolean(order.legacySource);
	const operational = canOperateSalesOrder(order);
	const editableTerms = order.canEdit && order.approvalState !== "APPROVED";

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4">
			<header className="flex flex-wrap items-start justify-between gap-3">
				<div className="flex min-w-0 items-start gap-2">
					<Button asChild variant="ghost" size="icon-sm">
						<Link
							href={workspaceUrl("/orders")}
							aria-label="返回订单列表"
							title="返回订单列表"
						>
							<Icon icon={ArrowLeft} />
						</Link>
					</Button>
					<div className="flex min-w-0 flex-col gap-1">
						<div className="flex flex-wrap items-center gap-2">
							<h1 className="font-semibold text-lg">销售订单详情</h1>
							<span className="font-medium text-sm">{order.orderNumber}</span>
							<OrderStatusBadge
								status={order.status}
								option={order.statusOption}
							/>
							{history && <Badge variant="outline">孚盟历史 · 只读</Badge>}
						</div>
						<p className="text-muted-foreground text-sm">
							{order.deal?.name ?? order.company.name}
						</p>
					</div>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					{!history && order.approvalState === "APPROVED" ? (
						<StartShipmentButton orderId={order.id} />
					) : null}
					{!order.canEdit ? null : (
						<>
							{operational && (
								<OrderStatusSelect
									value={order.statusOptionId}
									disabled={update.isPending}
									onChange={(statusOptionId) =>
										update.mutate({ id: order.id, data: { statusOptionId } })
									}
								/>
							)}
							{operational && (
								<OrderDocumentGenerate
									companyId={order.company.id}
									orderId={order.id}
								/>
							)}
							{order.approvalState !== "APPROVED" &&
								order.status !== "CANCELLED" && (
									<DropdownMenu>
										<DropdownMenuTrigger asChild>
											<Button
												variant="ghost"
												size="icon-sm"
												aria-label={t("common.moreActions")}
											>
												<Icon icon={OverflowMenuVertical} />
											</Button>
										</DropdownMenuTrigger>
										<DropdownMenuContent align="end" className="min-w-44">
											{!order.sourceQuotation && (
												<DropdownMenuItem
													variant="destructive"
													onSelect={() => setConfirming("delete")}
												>
													<Icon icon={TrashCan} />
													{t("order.remove")}
												</DropdownMenuItem>
											)}
											<DropdownMenuItem
												variant="destructive"
												onSelect={() => setConfirming("cancel")}
											>
												取消订单
											</DropdownMenuItem>
										</DropdownMenuContent>
									</DropdownMenu>
								)}
						</>
					)}
				</div>
			</header>

			<section className="rounded-lg border bg-card p-4">
				<dl className="grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-4">
					<SummaryField label="订单名称">
						<OrderName
							orderName={order.orderName}
							dealName={order.deal?.name}
							className="flex items-center"
						/>
					</SummaryField>
					<SummaryField label="客户">{order.company.name}</SummaryField>
					<SummaryField label="订单金额">
						{formatMoney(order.totalCents, order.currency)}
					</SummaryField>
					<SummaryField label="订单金额(主币种)">
						{order.cny ? formatCny(order.cny.totalCents) : null}
					</SummaryField>
					<SummaryField label="已回款金额">
						{order.cny ? formatCny(order.cny.receivedCents) : null}
					</SummaryField>
					<SummaryField label="待回款金额">
						{order.cny ? formatCny(order.cny.outstandingCents) : null}
					</SummaryField>
					<SummaryField label="订单日期">
						{formatOrderDate(order.orderDate)}
					</SummaryField>
					<SummaryField label="业绩归属人">
						{order.performanceOwner?.name ?? null}
					</SummaryField>
					<SummaryField label="跟单员">
						{order.merchandiser?.name ?? null}
					</SummaryField>
					<SummaryField label="负责人">{order.owner?.name}</SummaryField>
					{order.sourceQuotation && (
						<SummaryField label="来源报价">
							{order.sourceQuotation.id ? (
								<Link
									className="text-primary hover:underline"
									href={workspaceUrl(
										`/quotations?id=${encodeURIComponent(order.sourceQuotation.id)}`,
									)}
								>
									{order.sourceQuotation.quoteNumber} · V
									{order.sourceQuotation.version}
								</Link>
							) : (
								`${order.sourceQuotation.quoteNumber} · V${order.sourceQuotation.version}`
							)}
						</SummaryField>
					)}
					{order.fumengContract && (
						<SummaryField label="对应孚盟合同">
							<Link
								href={workspaceUrl(`/orders/${order.fumengContract.id}`)}
								className="text-primary hover:underline"
							>
								{order.fumengContract.number}
							</Link>
						</SummaryField>
					)}
				</dl>
			</section>

			<Tabs
				defaultValue="detail"
				className="flex min-h-0 flex-1 flex-col gap-3"
			>
				<TabsList variant="line" className="w-full justify-start border-b">
					<TabsTrigger value="detail">订单详情</TabsTrigger>
					{order.deal ? <TabsTrigger value="activity">动态</TabsTrigger> : null}
					{!history && operational && (
						<TabsTrigger value="related">相关</TabsTrigger>
					)}
				</TabsList>

				<TabsContent value="detail" className="flex flex-col gap-4">
					<Panel title="基本信息">
						<OrderFacts
							order={order}
							ownerName={order.owner?.name ?? null}
							dealName={order.deal?.name}
							editable={editableTerms}
							assignable={order.canEdit}
							owners={(users.data ?? []).map((user) => ({
								value: user.id,
								label: user.name,
							}))}
							onSave={(data) =>
								update.mutate({ id: order.id, data: data as never })
							}
							saving={savingField(update)}
						/>
					</Panel>
					<Panel title="订单产品">
						<OrderItems order={order} />
					</Panel>
					{!history && !readOnly && (
						<Panel title="确认样品与样品费">
							<OrderSamplesPanel
								orderId={order.id}
								companyId={order.company.id}
								currency={order.currency}
								editable={editableTerms && order.status === "DRAFT"}
							/>
						</Panel>
					)}
					<Panel title="交付与装箱">
						<OrderTradeDetails
							key={order.updatedAt}
							order={order}
							editable={editableTerms}
							saving={update.isPending}
							onSave={(data) => update.mutate({ id: order.id, data })}
						/>
					</Panel>
					{(!history || order.approvalEvents.length > 0) && (
						<Panel title="销售审核">
							<SalesApproval
								key={`${order.id}-${order.approvalState}-${order.approvalRound}`}
								order={order}
								onChanged={invalidate}
							/>
						</Panel>
					)}
					<Panel title="跟单节点">
						<SalesMilestones
							order={order}
							users={users.data ?? []}
							viewerId={permission?.userId}
							onChanged={invalidate}
						/>
					</Panel>
					{history && order.legacyFields.length > 0 && (
						<Panel title="历史原始资料">
							<details>
								<summary className="cursor-pointer text-sm">
									查看源记录字段
								</summary>
								<dl className="mt-3 grid gap-x-4 gap-y-2 sm:grid-cols-2">
									{order.legacyFields.map((item) => (
										<div key={item.field} className="min-w-0 break-words">
											<dt className="text-muted-foreground text-xs">
												{item.field}
											</dt>
											<dd className="whitespace-pre-wrap text-sm">
												{item.value}
											</dd>
										</div>
									))}
								</dl>
							</details>
						</Panel>
					)}
					{!history && (
						<Panel title="资金账户">
							<OrderFundAccountEditor
								orderId={order.id}
								account={order.fundAccount}
								canEdit={editableTerms}
							/>
						</Panel>
					)}
					{!history && (
						<Panel title={t("orderFee.detail")}>
							<OrderFees order={order} canEdit={editableTerms} />
						</Panel>
					)}
					{!history && (
						<Panel title="回款记录">
							<OrderPayments
								order={order}
								readOnly={!order.canEdit || !operational}
								onChanged={invalidate}
							/>
						</Panel>
					)}
					{history && (
						<div className="rounded-lg border bg-card p-4">
							<FumengTradeAttachments parent="orders" id={order.id} />
						</div>
					)}
					<Panel title="系统信息">
						<dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
							<SummaryField label="创建日期">
								{new Date(order.createdAt).toLocaleString("zh-CN")}
							</SummaryField>
							<SummaryField label="更新日期">
								{new Date(order.updatedAt).toLocaleString("zh-CN")}
							</SummaryField>
						</dl>
					</Panel>
				</TabsContent>

				{order.deal ? (
					<TabsContent value="activity">
						<Timeline anchor={{ dealId: order.deal.id }} />
					</TabsContent>
				) : null}

				{!history && operational && (
					<TabsContent value="related" className="space-y-4">
						{canReadOrderAttachments && !readOnly && (
							<Panel title="订单附件">
								<OrderAttachments orderId={order.id} />
							</Panel>
						)}
						<Panel title="单据文件">
							<OrderDocuments
								orderId={order.id}
								companyId={order.company.id}
								publicPool={Boolean(readOnly)}
							/>
						</Panel>
					</TabsContent>
				)}
			</Tabs>

			<AlertDialog
				open={confirming !== null}
				onOpenChange={(open) => {
					if (!open) setConfirming(null);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{confirming === "cancel"
								? `取消订单 ${order.orderNumber}`
								: t("order.removeTitle", { number: order.orderNumber })}
						</AlertDialogTitle>
						<AlertDialogDescription>
							<span className="block">
								{t("order.removeSummary", {
									name: order.orderName?.trim() || "—",
									total: formatMoney(order.totalCents, order.currency),
								})}
							</span>
							<span className="block">
								{confirming === "cancel"
									? "取消后订单保留供查阅。"
									: t("order.removeConsequence")}
							</span>
							{order.receivedCents ? (
								<span className="block">
									{t("order.removeReceived", {
										received: formatMoney(order.receivedCents, order.currency),
									})}
								</span>
							) : null}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							disabled={remove.isPending || update.isPending}
							onClick={() =>
								confirming === "cancel"
									? update.mutate({
											id: order.id,
											data: { status: "CANCELLED" },
										})
									: remove.mutate({ id: order.id })
							}
						>
							{confirming === "cancel" ? "确认取消订单" : t("common.delete")}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}

function OrderTradeDetails({
	order,
	editable,
	saving,
	onSave,
}: {
	order: Parameters<typeof salesTradeDraft>[0];
	editable: boolean;
	saving: boolean;
	onSave: (value: ReturnType<typeof salesTradePayload>) => void;
}) {
	const [draft, setDraft] = useState(() => salesTradeDraft(order));
	return (
		<div className="space-y-3">
			<SalesTradeFields
				value={draft}
				onChange={editable ? setDraft : undefined}
			/>
			{editable && (
				<Button
					type="button"
					size="sm"
					variant="outline"
					disabled={saving}
					onClick={() => onSave(salesTradePayload(draft))}
				>
					保存交付资料
				</Button>
			)}
		</div>
	);
}

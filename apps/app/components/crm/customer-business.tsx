"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { formatMoney } from "@crm/ui/lib/format";
import { useQueries } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { OrderStatusBadge } from "./order-status";

export function CustomerBusiness({
	companyId,
	deals,
}: {
	companyId: string;
	deals: { id: string; name: string }[];
}) {
	const access = useAccess();
	const trpc = useTRPC();
	const { language } = useLanguage();
	const url = useWorkspaceUrl();
	const [page, setPage] = useState(1);
	const read = !access.pending && access.can("company", "read");
	const queries = useQueries({
		queries: [...deals.map(({ id }) => ({ id })), { companyId }].map(
			(input) => {
				const options = trpc.deals.orders.queryOptions(input);
				return {
					...options,
					queryKey: [
						[...options.queryKey[0], JSON.stringify(access.permission)],
						options.queryKey[1],
					] as typeof options.queryKey,
					queryFn: (
						context: Parameters<
							Exclude<typeof options.queryFn, symbol | undefined>
						>[0],
					) => {
						if (typeof options.queryFn !== "function")
							throw new Error("Order query is unavailable");
						return options.queryFn({ ...context, queryKey: options.queryKey });
					},
					enabled: read,
				};
			},
		),
	});
	const pending =
		access.pending || (read && queries.some((query) => query.isPending));
	const failed = queries.some((query) => query.isError);
	const orders = read
		? queries
				.flatMap((query) => (query.isError ? [] : (query.data ?? [])))
				.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
		: [];
	const pages = Math.max(1, Math.ceil(orders.length / 10));
	const current = Math.min(page, pages);
	const orderLink = ({ id }: { id: string }) =>
		url(`/orders/${encodeURIComponent(id)}`);
	return (
		<>
			<section data-slot="customer-business-section" data-kind="orders">
				<h3>
					{localizeUiText(language, "销售订单", "Sales orders")}
					{!pending && !failed && read ? ` (${orders.length})` : ""}
				</h3>
				<p data-slot="customer-panel-note">
					{localizeUiText(
						language,
						"显示该客户下可查看的销售订单。",
						"Sales orders you can view for this customer.",
					)}
				</p>
				{!access.pending && !read ? (
					<Alert>
						<AlertDescription>
							{localizeUiText(
								language,
								"需要客户读取权限才能查看关联订单。",
								"Customer read access is required to view linked orders.",
							)}
						</AlertDescription>
					</Alert>
				) : null}
				{pending ? (
					<p role="status">
						{localizeUiText(language, "正在读取订单…", "Loading orders…")}
					</p>
				) : null}
				{read && failed ? (
					<Alert>
						<AlertDescription>
							{localizeUiText(
								language,
								"部分订单读取失败或权限已变更。",
								"Some orders could not be read or access changed.",
							)}
							<Button
								variant="outline"
								onClick={() => {
									for (const query of queries)
										if (query.isError) void query.refetch();
								}}
							>
								{localizeUiText(language, "重试", "Retry")}
							</Button>
						</AlertDescription>
					</Alert>
				) : null}
				{read ? (
					<SimpleTable
						columns={["订单编号", "当前阶段", "订单金额"].map((label, i) => ({
							header: localizeUiText(
								language,
								label,
								["Order number", "Status", "Amount"][i] ?? label,
							),
						}))}
					>
						{orders.slice((current - 1) * 10, current * 10).map((order) => (
							<SimpleTableRow key={order.id}>
								<TableCell>
									<Link href={orderLink(order)}>{order.orderNumber}</Link>
								</TableCell>
								<TableCell>
									<OrderStatusBadge
										status={order.status}
										option={order.statusOption}
									/>
								</TableCell>
								<TableCell>
									{formatMoney(order.totalCents, order.currency)}
								</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
				) : null}
				{read && !pending && !failed && !orders.length ? (
					<p>{localizeUiText(language, "暂无销售订单", "No sales orders")}</p>
				) : null}
				{read && orders.length > 10 ? (
					<div data-slot="record-pagination">
						<span>
							{current} / {pages}
						</span>
						<Button
							size="sm"
							variant="outline"
							disabled={current === 1}
							onClick={() => setPage(current - 1)}
						>
							{localizeUiText(language, "上一页", "Previous")}
						</Button>
						<Button
							size="sm"
							variant="outline"
							disabled={current === pages}
							onClick={() => setPage(current + 1)}
						>
							{localizeUiText(language, "下一页", "Next")}
						</Button>
					</div>
				) : null}
			</section>
			{read && !pending && !failed ? (
				<section data-slot="customer-business-section" data-kind="products">
					<h3>{localizeUiText(language, "订单产品", "Order products")}</h3>
					<SimpleTable
						columns={[
							{ header: localizeUiText(language, "产品", "Product") },
							{ header: localizeUiText(language, "数量", "Quantity") },
							{ header: localizeUiText(language, "销售订单", "Sales order") },
						]}
					>
						{orders.slice((current - 1) * 10, current * 10).flatMap((order) =>
							order.items.map((item) => (
								<SimpleTableRow key={`${order.id}:${item.id}`}>
									<TableCell>
										<span
											data-slot="customer-table-text"
											title={item.description}
										>
											{item.description}
										</span>
									</TableCell>
									<TableCell>{String(item.quantity)}</TableCell>
									<TableCell>
										<Link href={orderLink(order)}>{order.orderNumber}</Link>
									</TableCell>
								</SimpleTableRow>
							)),
						)}
					</SimpleTable>
					{!orders
						.slice((current - 1) * 10, current * 10)
						.some((order) => order.items.length) ? (
						<p>
							{localizeUiText(
								language,
								"本页订单暂无产品记录",
								"No product lines on this page of orders",
							)}
						</p>
					) : null}
				</section>
			) : null}
		</>
	);
}

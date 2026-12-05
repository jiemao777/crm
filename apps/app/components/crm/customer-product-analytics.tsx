"use client";

import type { SalesOrderStatus } from "@crm/db/enums";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { CustomerAnalyticsMetrics } from "@crm/ui/components/customer-analytics-metrics";
import { CustomerProductTrend } from "@crm/ui/components/customer-product-trend";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { ToggleGroup, ToggleGroupItem } from "@crm/ui/components/toggle-group";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { customerSalesPeriods } from "@/lib/customer-sales-periods";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import type { useAccess } from "@/lib/use-access";

export type CustomerProductSelection = {
	sku: string | null;
	description: string;
	currency: string;
};
export const customerProductSelectionKey = (item: CustomerProductSelection) =>
	JSON.stringify([item.sku, item.description, item.currency]);

export function CustomerProductAnalytics({
	companyId,
	products,
	range,
	permission,
	onRemove,
}: {
	companyId: string;
	products: CustomerProductSelection[];
	range: {
		from: string;
		until: string;
		period: "WEEK" | "MONTH" | "QUARTER" | "YEAR";
		timezone: string;
		weekStartsOn: number;
		statuses: SalesOrderStatus[];
	};
	permission: NonNullable<ReturnType<typeof useAccess>["permission"]>;
	onRemove: (product: CustomerProductSelection) => void;
}) {
	const trpc = useTRPC();
	const zh = useLanguage().language === "zh";
	const [view, setView] = useState<
		"table" | "line" | "vertical-bar" | "horizontal-bar"
	>("line");
	const options = trpc.companies.productTrends.queryOptions({
		companyId,
		...range,
		products,
		page: 1,
		pageSize: 20,
	});
	const { queryKey, queryFn } = options;
	const query = useQuery({
		queryKey: [...queryKey, permission],
		queryFn: (context) => {
			if (typeof queryFn !== "function")
				throw new Error("Product query is unavailable");
			return queryFn({ ...context, queryKey });
		},
		enabled: products.length > 0,
		staleTime: 0,
	});
	const data = query.error ? undefined : query.data;
	const periods = data
		? customerSalesPeriods(
				data.from,
				data.until,
				data.timezone,
				data.period,
				data.weekStartsOn,
			)
		: null;
	const currencies = [...new Set(products.map((item) => item.currency))];
	return (
		<Card>
			<CardHeader>
				<CardTitle>
					{zh ? "产品销售趋势对比" : "Product sales comparison"}
				</CardTitle>
			</CardHeader>
			<CardContent>
				<p data-slot="customer-analytics-note">
					{zh
						? "在产品销售排行中选择需要对比的产品，可跨页选择。"
						: "Select products from the sales ranking, including across pages."}
				</p>
				{products.map((product) => (
					<Button
						data-slot="customer-analytics-selection"
						key={customerProductSelectionKey(product)}
						type="button"
						variant="outline"
						onClick={() => onRemove(product)}
						aria-label={`${zh ? "移除对比" : "Remove comparison"} ${product.description} ${product.sku ?? ""} ${product.currency}`}
					>
						{product.description} · {product.sku ?? "—"} · {product.currency} ×
					</Button>
				))}
				{products.length === 0 ? (
					<p>{zh ? "尚未选择对比产品" : "No products selected"}</p>
				) : (
					<>
						<ToggleGroup
							type="single"
							variant="outline"
							value={view}
							aria-label={zh ? "产品趋势展示方式" : "Product chart view"}
							onValueChange={(value) => {
								if (
									value === "table" ||
									value === "line" ||
									value === "vertical-bar" ||
									value === "horizontal-bar"
								)
									setView(value);
							}}
						>
							<ToggleGroupItem value="table">
								{zh ? "表格" : "Table"}
							</ToggleGroupItem>
							<ToggleGroupItem value="vertical-bar">
								{zh ? "柱状图" : "Columns"}
							</ToggleGroupItem>
							<ToggleGroupItem value="horizontal-bar">
								{zh ? "条形图" : "Bars"}
							</ToggleGroupItem>
							<ToggleGroupItem value="line">
								{zh ? "折线图" : "Lines"}
							</ToggleGroupItem>
						</ToggleGroup>
						{query.isPending ? (
							<p>{zh ? "加载产品趋势…" : "Loading product trends…"}</p>
						) : null}
						{query.error ? (
							<Alert>
								<AlertDescription>
									{zh ? "产品趋势加载失败" : "Product trends failed to load"}：
									{query.error.message}
								</AlertDescription>
								<Button
									type="button"
									variant="outline"
									onClick={() => void query.refetch()}
								>
									{zh ? "重试" : "Retry"}
								</Button>
							</Alert>
						) : null}
						{data
							? currencies.map((currency) => {
									const selections = products.filter(
										(product) => product.currency === currency,
									);
									const series = selections.map((product, index) => ({
										key: `product${index}`,
										label: `${product.description} · ${product.sku ?? "—"}`,
									}));
									const rawRows = data.rows.filter(
										(row) => row.currency === currency,
									);
									const total = data.totals.find(
										(row) => row.currency === currency,
									);
									const labels =
										periods ??
										[...new Set(rawRows.map((row) => row.period))].sort();
									const rows = labels.map((period) => ({
										period,
										values: Object.fromEntries(
											selections.map((product, index) => [
												`product${index}`,
												rawRows.find(
													(row) =>
														row.period === period &&
														customerProductSelectionKey(row) ===
															customerProductSelectionKey(product),
												)?.amount ?? "0.00",
											]),
										),
									}));
									return (
										<Card key={currency}>
											<CardHeader>
												<CardTitle>{currency}</CardTitle>
											</CardHeader>
											<CardContent>
												{rawRows.length === 0 ? (
													<p>
														{zh
															? "所选产品在当前期间无销售数据"
															: "No sales for the selected products in this range"}
													</p>
												) : null}
												{view !== "table" && periods ? (
													<CustomerProductTrend
														rows={rows}
														series={series}
														view={view}
													/>
												) : (
													<>
														{view !== "table" && !periods ? (
															<p>
																{zh
																	? "日期范围较长，请增大时间粒度；表格保留实际销售期间。"
																	: "Choose a larger period for the chart. The table retains actual sales periods."}
															</p>
														) : null}
														<SimpleTable
															columns={[
																{ header: zh ? "期间" : "Period" },
																...series.map((item) => ({
																	header: item.label,
																})),
															]}
														>
															{rows.map((row) => (
																<SimpleTableRow key={row.period}>
																	<TableCell>{row.period}</TableCell>
																	{series.map((item) => (
																		<TableCell key={item.key}>
																			{row.values[item.key]}
																		</TableCell>
																	))}
																</SimpleTableRow>
															))}
														</SimpleTable>
													</>
												)}
												<SimpleTable
													columns={[
														{ header: zh ? "产品" : "Product" },
														{ header: "SKU" },
														{ header: zh ? "期间" : "Period" },
														{ header: zh ? "数量" : "Quantity" },
														{ header: zh ? "金额" : "Amount" },
														{ header: zh ? "关联订单数" : "Orders" },
													]}
												>
													{rawRows.map((row) => (
														<SimpleTableRow
															key={JSON.stringify([
																row.period,
																row.sku,
																row.description,
															])}
														>
															<TableCell>{row.description}</TableCell>
															<TableCell>{row.sku ?? "—"}</TableCell>
															<TableCell>{row.period}</TableCell>
															<TableCell>{row.quantity}</TableCell>
															<TableCell>{row.amount}</TableCell>
															<TableCell>{row.orderCount}</TableCell>
														</SimpleTableRow>
													))}
												</SimpleTable>

												<CustomerAnalyticsMetrics
													items={[
														{
															label: zh ? "产品数量" : "Product quantity",
															value: total?.quantity ?? "0.000",
														},
														{
															label: zh ? "产品金额" : "Product amount",
															value: `${currency} ${total?.amount ?? "0.00"}`,
														},
														{
															label: zh ? "关联订单数" : "Related orders",
															value: total?.orderCount ?? "0",
														},
													]}
												/>
											</CardContent>
										</Card>
									);
								})
							: null}
					</>
				)}
			</CardContent>
		</Card>
	);
}

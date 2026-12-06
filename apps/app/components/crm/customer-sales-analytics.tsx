"use client";

import { SalesOrderStatus } from "@crm/db/enums";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { CustomerAnalyticsMetrics } from "@crm/ui/components/customer-analytics-metrics";
import { CustomerSalesTrend } from "@crm/ui/components/customer-sales-trend";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { ToggleGroup, ToggleGroupItem } from "@crm/ui/components/toggle-group";
import { useQuery } from "@tanstack/react-query";
import { useId, useState, useSyncExternalStore } from "react";
import {
	customerSalesPeriods,
	customerSalesZeroPeriods,
} from "@/lib/customer-sales-periods";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";
import { CustomerCommunicationAnalytics } from "./customer-communication-analytics";
import {
	CustomerProductAnalytics,
	type CustomerProductSelection,
	customerProductSelectionKey,
} from "./customer-product-analytics";

type Period = "WEEK" | "MONTH" | "QUARTER" | "YEAR";
type SalesView = "table" | "line" | "vertical-bar" | "horizontal-bar";
type Range = {
	start: string;
	end: string;
	period: Period;
	status: SalesOrderStatus | "all";
	weekStartsOn: number;
};
type Permission = NonNullable<ReturnType<typeof useAccess>["permission"]>;
const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

function dateInput(date: Date) {
	return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function initialRange(): Range {
	const end = new Date();
	const start = new Date(end);
	start.setDate(1);
	start.setFullYear(end.getFullYear() - 1);
	const lastDay = new Date(
		start.getFullYear(),
		start.getMonth() + 1,
		0,
	).getDate();
	start.setDate(Math.min(end.getDate(), lastDay));
	return {
		start: dateInput(start),
		end: dateInput(end),
		period: "MONTH",
		status: "all",
		weekStartsOn: 1,
	};
}

function rangeQuery(range: Range) {
	const parse = (value: string) => {
		if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
		const [year, month, day] = value.split("-").map(Number);
		if (year === undefined || month === undefined || day === undefined)
			return null;
		const date = new Date(0);
		date.setHours(0, 0, 0, 0);
		date.setFullYear(year, month - 1, day);
		return dateInput(date) === value ? date : null;
	};
	const start = parse(range.start),
		end = parse(range.end);
	if (!start || !end || start > end) return null;
	end.setDate(end.getDate() + 1);
	return {
		from: start.toISOString(),
		until: end.toISOString(),
		period: range.period,
		timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
		weekStartsOn: range.weekStartsOn,
		statuses:
			range.status === "all" ? Object.values(SalesOrderStatus) : [range.status],
	};
}

export function CustomerSalesAnalytics({
	companyId,
	reportPath,
}: {
	companyId: string;
	reportPath?: string;
}) {
	const access = useAccess();
	const { language } = useLanguage();
	const ready = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
	if (!ready) return null;
	if (access.pending)
		return (
			<p>
				{language === "zh"
					? "正在读取客户分析权限"
					: "Loading customer analytics permissions"}
			</p>
		);
	if (!access.permission)
		return (
			<Alert variant="destructive">
				<AlertDescription>
					{language === "zh"
						? "客户分析权限读取失败，请重试"
						: "Customer analytics permissions failed to load"}
					<Button
						type="button"
						variant="outline"
						onClick={() => void access.retry()}
					>
						{language === "zh" ? "重试权限" : "Retry permissions"}
					</Button>
				</AlertDescription>
			</Alert>
		);
	if (!access.can("company", "read"))
		return (
			<Alert>
				<AlertDescription>
					{language === "zh"
						? "暂无读取客户销售数据的权限"
						: "You cannot read customer sales data"}
				</AlertDescription>
			</Alert>
		);
	return (
		<SalesAnalytics
			key={JSON.stringify([companyId, access.permission])}
			companyId={companyId}
			reportPath={reportPath}
			permission={access.permission}
		/>
	);
}

function SalesAnalytics({
	companyId,
	permission,
	reportPath,
}: {
	companyId: string;
	permission: Permission;
	reportPath?: string;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language === "zh";
	const id = useId();
	const [category, setCategory] = useState<"all" | "sales" | "communication">(
		"all",
	);
	const [range, setRange] = useState(initialRange);
	const [applied, setApplied] = useState(() => {
		const initial = rangeQuery(range);
		if (!initial) throw new Error("Invalid initial range");
		return initial;
	});
	const [page, setPage] = useState(1);
	const [salesViews, setSalesViews] = useState<Record<string, SalesView>>({});
	const [products, setProducts] = useState<CustomerProductSelection[]>([]);
	const draft = rangeQuery(range);
	const options = trpc.companies.salesAnalytics.queryOptions({
		companyId,
		...applied,
		page,
		pageSize: 20,
	});
	const { queryKey, queryFn } = options;
	const query = useQuery({
		queryKey: [...queryKey, permission],
		queryFn: (context) => {
			if (typeof queryFn !== "function")
				throw new Error("Sales query is unavailable");
			return queryFn({ ...context, queryKey });
		},
		staleTime: 0,
		enabled: category !== "communication",
	});
	const data = !query.error ? query.data : undefined;
	const chartPeriods = data
		? customerSalesPeriods(
				data.from,
				data.until,
				data.timezone,
				data.period,
				data.weekStartsOn,
			)
		: null;
	const periods: { value: Period; label: string }[] = [
		{ value: "WEEK", label: zh ? "按周" : "Weekly" },
		{ value: "MONTH", label: zh ? "按月" : "Monthly" },
		{ value: "QUARTER", label: zh ? "按季度" : "Quarterly" },
		{ value: "YEAR", label: zh ? "按年" : "Yearly" },
	];
	const statuses = {
		DRAFT: zh ? "草稿" : "Draft",
		CONFIRMED: zh ? "已确认" : "Confirmed",
		IN_PRODUCTION: zh ? "生产中" : "In production",
		READY_TO_SHIP: zh ? "待发货" : "Ready to ship",
		SHIPPED: zh ? "已发货" : "Shipped",
		DELIVERED: zh ? "已送达" : "Delivered",
		COMPLETED: zh ? "已完成" : "Completed",
		CANCELLED: zh ? "已取消" : "Cancelled",
	};
	return (
		<>
			<Card data-slot="customer-analytics-filters">
				<CardHeader>
					<CardTitle>{zh ? "数据分析" : "Data analysis"}</CardTitle>
				</CardHeader>
				<CardContent>
					<form
						onSubmit={(event) => {
							event.preventDefault();
							if (
								draft &&
								(category === "communication" || !query.isFetching)
							) {
								setApplied(draft);
								setPage(1);
							}
						}}
					>
						<FieldGroup>
							<Field>
								<FieldLabel htmlFor={`${id}-start`}>
									{zh ? "开始日期" : "Start date"}
								</FieldLabel>
								<Input
									id={`${id}-start`}
									type="date"
									value={range.start}
									onChange={(event) =>
										setRange({ ...range, start: event.target.value })
									}
								/>
							</Field>
							<Field>
								<FieldLabel htmlFor={`${id}-end`}>
									{zh ? "结束日期" : "End date"}
								</FieldLabel>
								<Input
									id={`${id}-end`}
									type="date"
									value={range.end}
									onChange={(event) =>
										setRange({ ...range, end: event.target.value })
									}
								/>
							</Field>
							<Field>
								<FieldLabel>{zh ? "时间粒度" : "Period"}</FieldLabel>
								<Select
									value={range.period}
									onValueChange={(value) => {
										const period = periods.find((item) => item.value === value);
										if (period) setRange({ ...range, period: period.value });
									}}
								>
									<SelectTrigger aria-label={zh ? "时间粒度" : "Period"}>
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										{periods.map((item) => (
											<SelectItem key={item.value} value={item.value}>
												{item.label}
											</SelectItem>
										))}
									</SelectContent>
								</Select>
							</Field>
							{range.period === "WEEK" ? (
								<Field>
									<FieldLabel>
										{zh ? "每周起始日" : "Week starts on"}
									</FieldLabel>
									<Select
										value={String(range.weekStartsOn)}
										onValueChange={(value) =>
											setRange({ ...range, weekStartsOn: Number(value) })
										}
									>
										<SelectTrigger
											aria-label={zh ? "每周起始日" : "Week starts on"}
										>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											{(zh
												? [
														"周日",
														"周一",
														"周二",
														"周三",
														"周四",
														"周五",
														"周六",
													]
												: [
														"Sunday",
														"Monday",
														"Tuesday",
														"Wednesday",
														"Thursday",
														"Friday",
														"Saturday",
													]
											).map((label, index) => (
												<SelectItem key={label} value={String(index)}>
													{label}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</Field>
							) : null}
							{category !== "communication" ? (
								<Field>
									<FieldLabel>{zh ? "订单状态" : "Order status"}</FieldLabel>
									<Select
										value={range.status}
										onValueChange={(value) => {
											if (value === "all") {
												setRange({ ...range, status: "all" });
												return;
											}
											const status = Object.values(SalesOrderStatus).find(
												(candidate) => candidate === value,
											);
											if (status) setRange({ ...range, status });
										}}
									>
										<SelectTrigger
											aria-label={zh ? "订单状态" : "Order status"}
										>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="all">
												{zh ? "全部状态" : "All statuses"}
											</SelectItem>
											{Object.values(SalesOrderStatus).map((status) => (
												<SelectItem key={status} value={status}>
													{statuses[status]}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</Field>
							) : null}
							<p>
								{zh ? "统计时区" : "Timezone"}：{applied.timezone}
							</p>
							<Button
								type="submit"
								disabled={
									!draft || (category !== "communication" && query.isFetching)
								}
							>
								{zh ? "查询" : "Apply"}
							</Button>
						</FieldGroup>
					</form>
					<ToggleGroup
						type="single"
						variant="outline"
						spacing={0}
						value={category}
						aria-label={zh ? "分析分类" : "Analysis category"}
						onValueChange={(value) => {
							if (
								value === "all" ||
								value === "sales" ||
								value === "communication"
							)
								setCategory(value);
						}}
					>
						<ToggleGroupItem value="all">{zh ? "全部" : "All"}</ToggleGroupItem>
						<ToggleGroupItem value="sales">
							{zh ? "销售情况" : "Sales"}
						</ToggleGroupItem>
						<ToggleGroupItem value="communication">
							{zh ? "沟通情况" : "Communication"}
						</ToggleGroupItem>
					</ToggleGroup>
					{category !== "communication" && query.isPending ? (
						<p>{zh ? "正在读取销售数据" : "Loading sales"}</p>
					) : null}
					{category !== "communication" && query.error ? (
						<Alert variant="destructive">
							<AlertDescription>
								{query.error.message}
								<Button
									type="button"
									variant="outline"
									onClick={() => void query.refetch()}
								>
									{zh ? "重试" : "Retry"}
								</Button>
							</AlertDescription>
						</Alert>
					) : null}
				</CardContent>
			</Card>
			{category !== "communication" && data ? (
				<>
					<p>
						{new Date(data.from).toLocaleDateString(zh ? "zh-CN" : "en-US")} —{" "}
						{new Date(new Date(data.until).getTime() - 1).toLocaleDateString(
							zh ? "zh-CN" : "en-US",
						)}{" "}
						· {data.statuses.map((status) => statuses[status]).join("、")}
					</p>
					{data.totals.length === 0 ? (
						<Card>
							<CardHeader>
								<CardTitle>
									{zh ? "客户销售趋势" : "Customer sales trend"}
								</CardTitle>
							</CardHeader>
							<CardContent>
								<p>
									{zh
										? "所选日期及订单状态暂无销售数据"
										: "No sales for the selected dates and statuses"}
								</p>
							</CardContent>
						</Card>
					) : null}
					{data.totals.map((total) => {
						const view = salesViews[total.currency] ?? "line";
						const actualRows = data.trend.filter(
							(row) => row.currency === total.currency,
						);
						const trendRows = chartPeriods
							? customerSalesZeroPeriods(chartPeriods, actualRows)
							: actualRows;
						return (
							<Card key={total.currency}>
								<CardHeader>
									<CardTitle>
										{zh ? "客户销售趋势" : "Customer sales trend"} ·{" "}
										{total.currency}
									</CardTitle>
								</CardHeader>
								<CardContent>
									<ToggleGroup
										type="single"
										variant="outline"
										value={view}
										aria-label={`${zh ? "客户销售趋势展示方式" : "Customer sales chart view"} ${total.currency}`}
										onValueChange={(value) => {
											if (
												value === "table" ||
												value === "line" ||
												value === "vertical-bar" ||
												value === "horizontal-bar"
											)
												setSalesViews((current) => ({
													...current,
													[total.currency]: value,
												}));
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

									{view !== "table" && chartPeriods ? (
										<CustomerSalesTrend
											currency={total.currency}
											label={zh ? "销售金额" : "Sales amount"}
											rows={trendRows}
											view={view}
										/>
									) : view !== "table" ? (
										<p>
											{zh
												? "日期范围较长，请选择更大的时间粒度查看图表。下表保留所有有订单的期间。"
												: "Choose a larger time period to display this date range. The table includes every period with orders."}
										</p>
									) : null}
									{view === "table" || !chartPeriods ? (
										<SimpleTable
											columns={[
												{ header: zh ? "期间" : "Period" },
												{ header: zh ? "金额" : "Amount" },
												{ header: zh ? "订单数" : "Orders" },
											]}
										>
											{trendRows.map((row) => (
												<SimpleTableRow key={row.period}>
													<TableCell>{row.period}</TableCell>
													<TableCell>{row.amount}</TableCell>
													<TableCell>{row.orderCount}</TableCell>
												</SimpleTableRow>
											))}
										</SimpleTable>
									) : null}

									<CustomerAnalyticsMetrics
										items={[
											{
												label: zh ? "成交订单金额" : "Sales amount",
												value: `${total.currency} ${total.amount}`,
											},
											{
												label: zh ? "平均成交订单金额" : "Average order amount",
												value: `${total.currency} ${total.averageAmount}`,
											},
											{
												label: zh ? "成交订单数" : "Orders",
												value: total.orderCount,
											},
										]}
									/>
								</CardContent>
							</Card>
						);
					})}
					<Card>
						<CardHeader>
							<CardTitle>
								{zh ? "产品销售排行" : "Product sales ranking"}
							</CardTitle>
						</CardHeader>
						<CardContent>
							<SimpleTable
								columns={[
									{ header: "SKU" },
									{ header: zh ? "产品" : "Product" },
									{ header: zh ? "币种" : "Currency" },
									{ header: zh ? "数量" : "Quantity" },
									{ header: zh ? "金额" : "Amount" },
									{ header: zh ? "对比" : "Compare" },
								]}
							>
								{data.products.map((row) => (
									<SimpleTableRow
										key={JSON.stringify([
											row.sku,
											row.description,
											row.currency,
										])}
									>
										<TableCell>{row.sku || "—"}</TableCell>
										<TableCell>{row.description}</TableCell>
										<TableCell>{row.currency}</TableCell>
										<TableCell>{row.quantity}</TableCell>
										<TableCell>{row.amount}</TableCell>
										<TableCell>
											<Button
												type="button"
												variant="outline"
												aria-pressed={products.some(
													(product) =>
														customerProductSelectionKey(product) ===
														customerProductSelectionKey(row),
												)}
												disabled={
													products.length >= 20 &&
													!products.some(
														(product) =>
															customerProductSelectionKey(product) ===
															customerProductSelectionKey(row),
													)
												}
												onClick={() =>
													setProducts((current) =>
														current.some(
															(product) =>
																customerProductSelectionKey(product) ===
																customerProductSelectionKey(row),
														)
															? current.filter(
																	(product) =>
																		customerProductSelectionKey(product) !==
																		customerProductSelectionKey(row),
																)
															: [
																	...current,
																	{
																		sku: row.sku,
																		description: row.description,
																		currency: row.currency,
																	},
																],
													)
												}
											>
												{products.some(
													(product) =>
														customerProductSelectionKey(product) ===
														customerProductSelectionKey(row),
												)
													? zh
														? "取消对比"
														: "Remove"
													: zh
														? "加入对比"
														: "Compare"}
											</Button>
										</TableCell>
									</SimpleTableRow>
								))}
							</SimpleTable>
							{data.products.length === 0 ? (
								<p>{zh ? "暂无产品销售明细" : "No product sales"}</p>
							) : null}
							<p>
								{zh
									? `第 ${page} 页，共 ${data.productTotal} 项`
									: `Page ${page}, ${data.productTotal} products`}
							</p>
							<Button
								type="button"
								variant="outline"
								disabled={page <= 1 || query.isFetching}
								onClick={() => setPage(page - 1)}
							>
								{zh ? "上一页产品" : "Previous products"}
							</Button>
							<Button
								type="button"
								variant="outline"
								disabled={
									BigInt(page * 20) >= BigInt(data.productTotal) ||
									query.isFetching
								}
								onClick={() => setPage(page + 1)}
							>
								{zh ? "下一页产品" : "Next products"}
							</Button>
						</CardContent>
					</Card>
					<CustomerProductAnalytics
						companyId={companyId}
						products={products}
						range={applied}
						permission={permission}
						onRemove={(product) =>
							setProducts((current) =>
								current.filter(
									(item) =>
										customerProductSelectionKey(item) !==
										customerProductSelectionKey(product),
								),
							)
						}
					/>
				</>
			) : null}
			{category !== "sales" ? (
				<CustomerCommunicationAnalytics
					companyId={companyId}
					range={applied}
					permission={permission}
					reportPath={reportPath}
				/>
			) : null}
		</>
	);
}

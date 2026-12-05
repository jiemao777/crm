"use client";

import Search from "@carbon/icons-react/es/Search";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import { CustomerSearchField } from "@crm/ui/components/customer-list-toolbar";
import { EmptyCellValue } from "@crm/ui/components/empty-cell";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
} from "@crm/ui/components/input-group";
import { Tabs, TabsList, TabsTrigger } from "@crm/ui/components/tabs";
import { formatMoney } from "@crm/ui/lib/format";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
	parseAsArrayOf,
	parseAsString,
	parseAsStringEnum,
	useQueryState,
	useQueryStates,
} from "nuqs";
import { toast } from "sonner";
import { CompanyCell } from "@/components/crm/company-cell";
import { formatCny, formatExchangeRate } from "@/components/crm/order-money";
import { OrderName } from "@/components/crm/order-name";
import {
	OrderStatusBadge,
	orderStatusLabel,
	useOrderStatusOptions,
} from "@/components/crm/order-status";
import { OwnerCell } from "@/components/crm/owner-cell";
import {
	LocalizedDataTable as DataTable,
	type DataTableColumn,
	type DataTableFacet,
} from "@/components/data-table/localized-data-table";
import { useTableQuery } from "@/components/data-table/use-table-query";
import { type TranslationKey, useLanguage } from "@/lib/i18n";
import type { Locale } from "@/lib/i18n-core";
import { useTRPC, useTRPCClient } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { ordersSearchParams } from "./orders-search-params";

type OrderRow = RouterOutputs["deals"]["orderList"]["rows"][number];
type OrderSearchId =
	| "customerName"
	| "customerShortName"
	| "orderNumber"
	| "orderName"
	| "orderDate";

const makeColumns = (
	t: (key: TranslationKey) => string,
	locale: Locale,
	workspaceUrl: (path: string) => string,
): DataTableColumn<OrderRow>[] => [
	{
		id: "orderNumber",
		header: t("order.number"),
		sortable: true,
		hideable: false,
		pinned: "left",
		emphasis: true,
		widthPixels: 110,
		cell: (row) => (
			<Link
				href={`${workspaceUrl("/orders")}/${row.id}`}
				onClick={(event) => event.stopPropagation()}
				className="block truncate hover:underline"
				title={row.orderNumber}
			>
				{row.orderNumber}
				{row.legacySource && (
					<Badge variant="outline" className="ml-1">
						孚盟历史
					</Badge>
				)}
			</Link>
		),
	},
	{
		id: "createdAt",
		header: "创建日期",
		sortable: true,
		pinned: "left",
		widthPixels: 120,
		cell: (row) => (
			<span className="text-muted-foreground">
				{new Intl.DateTimeFormat(locale, {
					month: "short",
					day: "numeric",
					year: "numeric",
				}).format(new Date(row.createdAt))}
			</span>
		),
	},
	{
		id: "name",
		header: t("order.name"),
		widthPixels: 210,
		cell: (row) => (
			<OrderName
				orderName={row.orderName}
				dealName={row.deal?.name}
				className="flex items-center"
			/>
		),
	},
	{
		id: "status",
		header: t("order.status"),
		sortable: true,
		widthPixels: 160,
		cell: (row) => (
			<OrderStatusBadge status={row.status} option={row.statusOption} />
		),
	},
	{
		id: "company",
		header: t("order.customer"),
		sortable: true,
		widthPixels: 260,
		cell: (row) => (
			<span className="flex min-w-0 items-center gap-2">
				<CompanyCell company={row.company} />
				{row.company.poolState === "PUBLIC" ? (
					<Badge variant="outline" className="shrink-0">
						{t("deal.publicPool")}
					</Badge>
				) : null}
			</span>
		),
	},
	{
		id: "merchandiser",
		header: t("order.merchandiser"),
		widthPixels: 115,
		cell: (row) =>
			row.merchandiser ? (
				<span className="block truncate" title={row.merchandiser.name}>
					{row.merchandiser.name}
				</span>
			) : (
				<EmptyCellValue />
			),
	},
	{
		id: "address",
		header: "客户地址",
		defaultHidden: true,
		widthPixels: 185,
		cell: (row) => (
			<span
				className="block truncate text-muted-foreground"
				title={row.customerAddress ?? undefined}
			>
				{row.customerAddress || "—"}
			</span>
		),
	},
	{
		id: "total",
		header: "订单金额",
		sortable: true,
		align: "right",
		widthPixels: 130,
		cell: (row) => (
			<span className="tabular-nums">
				{formatMoney(row.totalCents, row.currency, locale)}
			</span>
		),
	},
	{
		id: "totalCny",
		header: "订单金额（CNY）",
		align: "right",
		widthPixels: 150,
		cell: (row) => (
			<span className="tabular-nums">
				{row.amountCny === null ? "—" : formatCny(row.amountCny)}
			</span>
		),
	},
	{
		id: "exchangeRate",
		header: "汇率",
		defaultHidden: true,
		widthPixels: 165,
		cell: (row) => (
			<span className="text-muted-foreground">
				{formatExchangeRate(row.currency, row.exchangeRate) ?? "—"}
			</span>
		),
	},
	{
		id: "deliveryDate",
		header: "交货期",
		defaultHidden: true,
		widthPixels: 120,
		cell: (row) =>
			row.deliveryDate ? (
				<span className="text-muted-foreground">
					{new Intl.DateTimeFormat(locale, {
						month: "short",
						day: "numeric",
						year: "numeric",
					}).format(new Date(row.deliveryDate))}
				</span>
			) : (
				<span className="text-muted-foreground">—</span>
			),
	},
	{
		id: "incoterm",
		header: "价格条款",
		defaultHidden: true,
		widthPixels: 110,
		cell: (row) => (
			<span className="text-muted-foreground">{row.incoterm || "—"}</span>
		),
	},
	{
		id: "notes",
		header: "备注",
		defaultHidden: true,
		widthPixels: 180,
		cell: (row) => (
			<span
				className="block truncate text-muted-foreground"
				title={row.notes ?? undefined}
			>
				{row.notes || "—"}
			</span>
		),
	},
	{
		id: "owner",
		header: t("order.owner"),
		sortable: true,
		widthPixels: 110,
		cell: (row) => <OwnerCell owner={row.owner} />,
	},
];

export function OrdersTable() {
	const { locale, language, t } = useLanguage();
	const trpc = useTRPC();
	const client = useTRPCClient();
	const router = useRouter();
	const { permission, can } = useAccess();
	const isAdmin =
		permission?.systemRole === "owner" || permission?.systemRole === "admin";
	const canExport =
		isAdmin || (permission?.enabled && can("sales_order", "export"));
	const workspaceUrl = useWorkspaceUrl();
	const { query, input } = useTableQuery(ordersSearchParams);
	const [source, setSource] = useQueryState(
		"source",
		parseAsStringEnum(["current", "fumeng", "assigned"]).withDefault("current"),
	);
	const exportOrders = useMutation({
		mutationFn: () => client.deals.exportOwnOrders.query(input),
		onSuccess: (csv) => {
			const url = URL.createObjectURL(
				new Blob([csv], { type: "text/csv;charset=utf-8" }),
			);
			try {
				const link = document.createElement("a");
				link.href = url;
				link.download = "本人销售订单.csv";
				link.click();
			} finally {
				URL.revokeObjectURL(url);
			}
		},
		onError: (error) => toast.error(error.message),
	});
	const [, setSearchState] = useQueryStates(ordersSearchParams.parsers);
	const [hiddenColumns, setHiddenColumns] = useQueryState(
		"hide",
		parseAsArrayOf(parseAsString).withDefault([
			"address",
			"exchangeRate",
			"deliveryDate",
			"incoterm",
			"notes",
		]),
	);

	const orders = useQuery({
		...trpc.deals.orderList.queryOptions({ ...input, source }),
	});
	const users = useQuery(trpc.users.list.queryOptions());
	const statusOptions = useOrderStatusOptions().data ?? [];

	const facetCounts = orders.data?.facetCounts;
	const statusCounts = facetCounts?.status ?? {};
	const activeStatus = input.status;
	const columns = makeColumns(t, locale, workspaceUrl);

	const searchFields: { id: OrderSearchId; label: string; type?: "date" }[] = [
		{ id: "customerName", label: "客户名称" },
		{ id: "customerShortName", label: "客户简称" },
		{ id: "orderNumber", label: t("order.number") },
		{ id: "orderName", label: t("order.name") },
		{ id: "orderDate", label: "订单日期", type: "date" },
	];
	const searchValues: Record<OrderSearchId, string> = {
		customerName: input.customerName,
		customerShortName: input.customerShortName,
		orderNumber: input.orderNumber,
		orderName: input.orderName,
		orderDate: input.orderDate,
	};
	const setSearch = (id: OrderSearchId, value: string) => {
		void setSearchState(
			(previous) => ({ ...previous, [id]: value, page: 1 }) as typeof previous,
		);
	};

	const facets: DataTableFacet[] = [
		{
			id: "owner",
			label: t("order.owner"),
			options: (users.data ?? [])
				.map((user) => ({ value: user.id, label: user.name }))
				.filter((option) => (facetCounts?.owner?.[option.value] ?? 0) > 0),
		},
		{
			id: "merchandiser",
			label: t("order.merchandiser"),
			options: [
				{ value: "unassigned", label: t("common.unassigned") },
				...(users.data ?? [])
					.filter(
						(user) =>
							user.id === input.merchandiser ||
							(facetCounts?.merchandiser?.[user.id] ?? 0) > 0,
					)
					.map((user) => ({ value: user.id, label: user.name })),
			],
		},
	];

	const summaryCny = orders.data?.summaryCny;
	const cny = (
		key:
			| "totalCents"
			| "receivedCents"
			| "outstandingCents"
			| "productTotalCents"
			| "additionCostCents",
	) => (summaryCny ? formatCny(summaryCny[key]) : "—");
	const emptySearchCount = searchFields.filter(
		(field) => searchValues[field.id] !== "",
	).length;

	const hideable = columns.filter((column) => column.hideable !== false);
	const toggleColumn = (id: string, visible: boolean) => {
		const next = new Set(hiddenColumns);
		if (visible) next.delete(id);
		else next.add(id);
		void setHiddenColumns(next.size > 0 ? [...next] : null);
	};

	return (
		<div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3">
			<Tabs
				value={source}
				onValueChange={(value) => {
					if (
						value === "current" ||
						value === "fumeng" ||
						value === "assigned"
					) {
						void setSource(value);
						void setSearchState((previous) => ({
							...previous,
							status: "all",
							owner: "all",
							merchandiser: "all",
							page: 1,
						}));
					}
				}}
			>
				<TabsList variant="line" className="w-full justify-start border-b">
					<TabsTrigger value="current">当前业务</TabsTrigger>
					<TabsTrigger value="fumeng">孚盟历史</TabsTrigger>
					<TabsTrigger value="assigned">待我审核与跟单</TabsTrigger>
				</TabsList>
			</Tabs>
			<Tabs
				value={activeStatus}
				onValueChange={(value) => query.setFilter("status", value)}
			>
				<TabsList
					variant="line"
					scrollable
					className="w-full justify-start border-b"
				>
					<TabsTrigger value="all">{t("order.all")}</TabsTrigger>
					{source !== "fumeng" &&
						statusOptions.map((option) => (
							<TabsTrigger key={option.id} value={option.id}>
								{option.name}
								<span className="text-muted-foreground tabular-nums">
									{(statusCounts[option.id] ?? 0).toLocaleString(locale)}
								</span>
							</TabsTrigger>
						))}
				</TabsList>
			</Tabs>

			<DataTable
				surface="plain"
				layout="content"
				toolbar="compact"
				density="customer"
				pagination="pages"
				pageSizes={ordersSearchParams.config.pageSizes}
				query={query}
				viewLabel={
					activeStatus === "all"
						? t("order.all")
						: (statusOptions.find((option) => option.id === activeStatus)
								?.name ?? orderStatusLabel(activeStatus, language))
				}
				labels={{
					totalSummary: (total) => <>{total} 张</>,
				}}
				search={
					<div className="flex flex-wrap items-end gap-1.5">
						{searchFields.map((field) => (
							<OrderSearchInput
								key={field.id}
								id={field.id}
								label={field.label}
								type={field.type}
								value={searchValues[field.id]}
								onCommit={(value) => setSearch(field.id, value)}
							/>
						))}
						{canExport && source === "current" && (
							<Button
								type="button"
								variant="outline"
								size="sm"
								disabled={exportOrders.isPending}
								onClick={() => exportOrders.mutate()}
							>
								{exportOrders.isPending ? "正在下载…" : "批量下载本人订单"}
							</Button>
						)}
					</div>
				}
				columns={columns}
				columnVisibility={{
					hidden: hiddenColumns,
					onHiddenChange: (hidden) =>
						void setHiddenColumns(hidden.length > 0 ? hidden : null),
				}}
				settings={
					<div className="flex w-56 flex-col gap-2 p-1">
						<span className="font-medium text-xs">列表字段</span>
						{hideable.map((column) => {
							const label =
								typeof column.header === "string" ? column.header : column.id;
							const id = `order-column-${column.id}`;
							return (
								<div key={column.id} className="flex items-center gap-2">
									<Checkbox
										id={id}
										checked={!hiddenColumns.includes(column.id)}
										onCheckedChange={(checked) =>
											toggleColumn(column.id, checked === true)
										}
									/>
									<label htmlFor={id} className="min-w-0 truncate text-sm">
										{label}
									</label>
								</div>
							);
						})}
					</div>
				}
				footer={
					source === "current" ? (
						<footer
							data-slot="order-totals"
							className="flex shrink-0 flex-wrap items-center justify-start gap-x-6 gap-y-1 border-t px-3 py-2 sm:justify-end"
						>
							{(
								[
									["订单金额", cny("totalCents")],
									["已回款金额", cny("receivedCents")],
									["待回款金额", cny("outstandingCents")],
									["产品总金额", cny("productTotalCents")],
									["附加费用总金额", cny("additionCostCents")],
								] as const
							).map(([label, value]) => (
								<span key={label} className="flex items-baseline gap-2">
									<span className="text-muted-foreground text-xs">{label}</span>
									<span className="font-medium text-sm tabular-nums">
										{value}
									</span>
								</span>
							))}
							{summaryCny && summaryCny.unconvertedCount > 0 ? (
								<span className="text-muted-foreground text-xs">
									{summaryCny.unconvertedCount} 张订单缺少汇率，未计入
								</span>
							) : null}
						</footer>
					) : undefined
				}
				rows={orders.data?.rows ?? []}
				total={orders.data?.total ?? 0}
				facetCounts={facetCounts}
				facets={facets}
				activeFilterExtra={(activeStatus === "all" ? 0 : 1) + emptySearchCount}
				getRowId={(row) => row.id}
				loading={orders.isFetching}
				onRowClick={(row) => {
					router.push(workspaceUrl(`/orders/${encodeURIComponent(row.id)}`));
				}}
				empty={t("order.listEmpty")}
			/>
		</div>
	);
}

function OrderSearchInput({
	id,
	label,
	value,
	type,
	title,
	onCommit,
}: {
	id: OrderSearchId;
	label: string;
	value: string;
	type?: "date";
	title?: string;
	onCommit: (value: string) => void;
}) {
	const commit = (next: string) => {
		if (next !== value) onCommit(next);
	};
	return (
		<CustomerSearchField label={label} compact>
			<InputGroup>
				<InputGroupAddon>
					<Search />
				</InputGroupAddon>
				<InputGroupInput
					id={`order-search-${id}`}
					key={`${id}:${value}`}
					aria-label={label}
					title={title}
					type={type}
					defaultValue={value}
					autoComplete="off"
					onKeyDown={(event) => {
						if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
						event.preventDefault();
						commit(event.currentTarget.value.trim());
					}}
					onBlur={(event) => commit(event.currentTarget.value.trim())}
				/>
			</InputGroup>
		</CustomerSearchField>
	);
}

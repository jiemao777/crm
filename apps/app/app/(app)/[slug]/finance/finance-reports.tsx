"use client";

import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Card } from "@crm/ui/components/card";
import { Input } from "@crm/ui/components/input";
import {
	ListEmpty,
	ListFilter,
	ListSearch,
	ListSummary,
	ListToolbar,
	ListWorkspace,
} from "@crm/ui/components/list-workspace";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { TablePagination } from "@crm/ui/components/table-pagination";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { useTablePaginationLabels } from "@/components/data-table/localized-data-table";
import { purchaseStatusLabels } from "@/components/finance/finance-labels";
import {
	FinanceAccessNotice,
	FinanceError,
	money,
	useFinanceAccess,
} from "@/components/finance/finance-ui";
import { useTRPC } from "@/lib/trpc/client";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { PurchaseSelect } from "../purchase-orders/purchase-ui";

function useListState(defaultSort: string) {
	const [q, setQ] = useState("");
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(20);
	const [sort, setSort] = useState(defaultSort);
	const [dir, setDir] = useState<"asc" | "desc">("desc");
	return {
		q,
		setQ,
		page,
		setPage,
		pageSize,
		setPageSize,
		sort,
		setSort,
		dir,
		setDir,
	};
}

function Search({
	label,
	onSearch,
}: {
	label: string;
	onSearch: (value: string) => void;
}) {
	return (
		<ListSearch
			onSubmit={(event) => {
				event.preventDefault();
				onSearch(
					String(new FormData(event.currentTarget).get("q") ?? "").trim(),
				);
			}}
		>
			<Input
				name="q"
				type="search"
				maxLength={100}
				aria-label={label}
				placeholder={label}
			/>
			<Button type="submit" variant="outline">
				搜索
			</Button>
		</ListSearch>
	);
}

function Metric({
	label,
	value,
	hint,
}: {
	label: string;
	value: string;
	hint?: string;
}) {
	return (
		<div className="min-w-0">
			<div className="text-muted-foreground text-sm">{label}</div>
			<div className="font-semibold text-lg">{value}</div>
			{hint ? (
				<div className="text-muted-foreground text-xs">{hint}</div>
			) : null}
		</div>
	);
}

function Summary({ children }: { children: ReactNode }) {
	return (
		<Card variant="workspace">
			<div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-4">
				{children}
			</div>
		</Card>
	);
}

function Pager({
	state,
	total,
}: {
	state: ReturnType<typeof useListState>;
	total: number;
}) {
	const pagination = useTablePaginationLabels();
	return (
		<TablePagination
			page={state.page}
			pageSize={state.pageSize}
			total={total}
			totalPages={Math.max(1, Math.ceil(total / state.pageSize))}
			onPageChange={state.setPage}
			onPageSizeChange={(size) => {
				state.setPageSize(size);
				state.setPage(1);
			}}
			labels={pagination}
		/>
	);
}

function SortSelect({
	state,
	choices,
}: {
	state: ReturnType<typeof useListState>;
	choices: { value: string; label: string }[];
}) {
	return (
		<>
			<PurchaseSelect<string>
				label="排序"
				value={state.sort}
				choices={choices}
				onChange={(value) => {
					state.setSort(value);
					state.setPage(1);
				}}
			/>
			<PurchaseSelect<"asc" | "desc">
				label="方向"
				value={state.dir}
				choices={[
					{ value: "desc", label: "从大到小" },
					{ value: "asc", label: "从小到大" },
				]}
				onChange={(value) => {
					state.setDir(value);
					state.setPage(1);
				}}
			/>
		</>
	);
}

export function ReceivablesReport() {
	const trpc = useTRPC();
	const url = useWorkspaceUrl();
	const access = useFinanceAccess();
	const state = useListState("outstandingCny");
	const [overdue, setOverdue] = useState(false);
	const report = useQuery({
		...trpc.finance.receivables.queryOptions({
			q: state.q,
			overdue,
			page: state.page,
			pageSize: state.pageSize,
			sort: state.sort,
			dir: state.dir,
		}),
		enabled: access.reportRead && access.customerRead,
	});
	if (!access.reportRead || !access.customerRead)
		return (
			<FinanceAccessNotice access={access} needsCustomers={access.reportRead} />
		);
	return (
		<div className="flex min-w-0 flex-col gap-4">
			{report.data ? (
				<Summary>
					<Metric
						label="待收合计（人民币）"
						value={money(report.data.summary.outstandingCny, "CNY")}
						hint={
							report.data.summary.unconverted
								? `${report.data.summary.unconverted} 张订单缺汇率未计入`
								: undefined
						}
					/>
					<Metric label="待收订单" value={String(report.data.total)} />
					<Metric
						label="已逾期"
						value={String(report.data.summary.overdue)}
						hint="按最近一期预计回款日"
					/>
				</Summary>
			) : null}
			<ListWorkspace>
				<ListToolbar label="筛选应收">
					<Search
						label="搜索订单号、订单名称或客户"
						onSearch={(value) => {
							state.setQ(value);
							state.setPage(1);
						}}
					/>
					<ListFilter>
						<PurchaseSelect<"all" | "overdue">
							label="范围"
							value={overdue ? "overdue" : "all"}
							choices={[
								{ value: "all", label: "全部待收" },
								{ value: "overdue", label: "已逾期" },
							]}
							onChange={(value) => {
								setOverdue(value === "overdue");
								state.setPage(1);
							}}
						/>
						<SortSelect
							state={state}
							choices={[
								{ value: "outstandingCny", label: "待收金额" },
								{ value: "orderDate", label: "订单日期" },
								{ value: "nextExpectedAt", label: "预计回款日" },
							]}
						/>
					</ListFilter>
					<ListSummary>
						{report.data ? `共 ${report.data.total} 张` : null}
					</ListSummary>
				</ListToolbar>
				{report.isError ? (
					<FinanceError message={report.error.message} retry={report.refetch} />
				) : report.isPending ? (
					<p role="status">正在计算应收</p>
				) : report.data.rows.length === 0 ? (
					<ListEmpty
						title={
							state.q || overdue ? "没有符合条件的待收订单" : "当前没有待收订单"
						}
					/>
				) : (
					<>
						<SimpleTable
							variant="list"
							columns={[
								{ header: "订单号" },
								{ header: "客户" },
								{ header: "订单日期" },
								{ header: "订单金额" },
								{ header: "已收" },
								{ header: "待收" },
								{ header: "待收（人民币）" },
								{ header: "预计回款日" },
							]}
						>
							{report.data.rows.map((row) => (
								<SimpleTableRow key={row.id}>
									<TableCell>
										<Link
											className="text-primary underline-offset-4 hover:underline"
											href={url(`/orders/${encodeURIComponent(row.id)}`)}
										>
											{row.orderNumber}
										</Link>
									</TableCell>
									<TableCell>{row.company.name}</TableCell>
									<TableCell>{row.orderDate ?? "—"}</TableCell>
									<TableCell>{money(row.totalAmount, row.currency)}</TableCell>
									<TableCell>{money(row.receivedAmount)}</TableCell>
									<TableCell>{money(row.outstandingAmount)}</TableCell>
									<TableCell>{money(row.outstandingCny)}</TableCell>
									<TableCell>
										{row.nextExpectedAt ?? "—"}
										{row.overdue ? (
											<Badge variant="destructive" className="ml-2">
												逾期
											</Badge>
										) : null}
									</TableCell>
								</SimpleTableRow>
							))}
						</SimpleTable>
						<Pager state={state} total={report.data.total} />
					</>
				)}
			</ListWorkspace>
		</div>
	);
}

export function PayablesReport() {
	const trpc = useTRPC();
	const url = useWorkspaceUrl();
	const access = useFinanceAccess();
	const state = useListState("outstandingCny");
	const report = useQuery({
		...trpc.finance.payables.queryOptions({
			q: state.q,
			page: state.page,
			pageSize: state.pageSize,
			sort: state.sort,
			dir: state.dir,
		}),
		enabled: access.reportRead,
	});
	if (!access.reportRead) return <FinanceAccessNotice access={access} />;
	return (
		<div className="flex min-w-0 flex-col gap-4">
			{report.data ? (
				<Summary>
					<Metric
						label="采购待付合计（人民币）"
						value={money(report.data.summary.outstandingCny, "CNY")}
						hint="按采购单锁定汇率折算"
					/>
					<Metric label="待付采购单" value={String(report.data.total)} />
					<Metric
						label="未关联采购单的已批准请款"
						value={String(report.data.approvedRequests.length)}
					/>
				</Summary>
			) : null}
			<ListWorkspace>
				<ListToolbar label="筛选应付">
					<Search
						label="搜索采购单号或供应商"
						onSearch={(value) => {
							state.setQ(value);
							state.setPage(1);
						}}
					/>
					<ListFilter>
						<SortSelect
							state={state}
							choices={[
								{ value: "outstandingCny", label: "待付金额" },
								{ value: "orderDate", label: "采购日期" },
							]}
						/>
					</ListFilter>
					<ListSummary>
						{report.data ? `共 ${report.data.total} 张` : null}
					</ListSummary>
				</ListToolbar>
				{report.isError ? (
					<FinanceError message={report.error.message} retry={report.refetch} />
				) : report.isPending ? (
					<p role="status">正在计算应付</p>
				) : report.data.rows.length === 0 ? (
					<ListEmpty
						title={state.q ? "没有符合条件的待付采购单" : "当前没有待付采购单"}
					/>
				) : (
					<>
						<SimpleTable
							variant="list"
							columns={[
								{ header: "采购单号" },
								{ header: "供应商" },
								{ header: "状态" },
								{ header: "采购金额" },
								{ header: "已请款" },
								{ header: "已付" },
								{ header: "待付" },
								{ header: "待付（人民币）" },
							]}
						>
							{report.data.rows.map((row) => (
								<SimpleTableRow key={row.id}>
									<TableCell>
										<Link
											className="text-primary underline-offset-4 hover:underline"
											href={url(
												`/purchase-orders/${encodeURIComponent(row.id)}`,
											)}
										>
											{row.poNumber}
										</Link>
									</TableCell>
									<TableCell>{row.supplier?.name ?? "—"}</TableCell>
									<TableCell>
										{purchaseStatusLabels[row.status] ?? row.status}
									</TableCell>
									<TableCell>{money(row.totalAmount, row.currency)}</TableCell>
									<TableCell>{money(row.requestedAmount)}</TableCell>
									<TableCell>{money(row.paidAmount)}</TableCell>
									<TableCell>{money(row.outstandingAmount)}</TableCell>
									<TableCell>{money(row.outstandingCny)}</TableCell>
								</SimpleTableRow>
							))}
						</SimpleTable>
						<Pager state={state} total={report.data.total} />
					</>
				)}
			</ListWorkspace>
			{report.data?.approvedRequests.length ? (
				<Card variant="workspace">
					<h2 className="font-semibold text-base">未关联采购单的已批准请款</h2>
					<SimpleTable
						variant="list"
						columns={[
							{ header: "请款单号" },
							{ header: "供应商／收款方" },
							{ header: "请款金额" },
							{ header: "剩余可付" },
							{ header: "付款期限" },
						]}
					>
						{report.data.approvedRequests.map((row) => (
							<SimpleTableRow key={row.id}>
								<TableCell>
									<Link
										className="text-primary underline-offset-4 hover:underline"
										href={url(
											`/payment-requests/${encodeURIComponent(row.id)}`,
										)}
									>
										{row.requestNumber}
									</Link>
								</TableCell>
								<TableCell>{row.supplier?.name ?? row.payee ?? "—"}</TableCell>
								<TableCell>{money(row.amount, row.currency)}</TableCell>
								<TableCell>{money(row.remainingAmount)}</TableCell>
								<TableCell>{row.dueDate ?? "—"}</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
				</Card>
			) : null}
		</div>
	);
}

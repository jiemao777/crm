"use client";

import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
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
import { useState } from "react";
import { useTablePaginationLabels } from "@/components/data-table/localized-data-table";
import {
	FinanceAccessNotice,
	FinanceError,
	money,
	useFinanceAccess,
} from "@/components/finance/finance-ui";
import { useTRPC } from "@/lib/trpc/client";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { PurchaseSelect } from "../purchase-orders/purchase-ui";

type State = "active" | "unallocated" | "voided" | "all";

export function ReceiptList() {
	const trpc = useTRPC();
	const url = useWorkspaceUrl();
	const access = useFinanceAccess();
	const pagination = useTablePaginationLabels();
	const [q, setQ] = useState("");
	const [state, setState] = useState<State>("active");
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(20);
	const list = useQuery({
		...trpc.receipts.list.queryOptions({ q, state, page, pageSize }),
		enabled: access.receiptRead && access.customerRead,
	});
	if (!access.receiptRead || !access.customerRead)
		return (
			<FinanceAccessNotice
				access={access}
				needsCustomers={access.receiptRead}
			/>
		);
	return (
		<ListWorkspace>
			<ListToolbar label="筛选收款单">
				<ListSearch
					onSubmit={(event) => {
						event.preventDefault();
						setQ(
							String(new FormData(event.currentTarget).get("q") ?? "").trim(),
						);
						setPage(1);
					}}
				>
					<Input
						name="q"
						type="search"
						maxLength={100}
						aria-label="搜索收款单号、客户或流水号"
						placeholder="搜索单号、客户、流水号"
					/>
					<Button type="submit" variant="outline">
						搜索
					</Button>
				</ListSearch>
				<ListFilter>
					<PurchaseSelect<State>
						label="状态"
						value={state}
						choices={[
							{ value: "active", label: "有效" },
							{ value: "unallocated", label: "有未核销余额" },
							{ value: "voided", label: "已作废" },
							{ value: "all", label: "全部" },
						]}
						onChange={(value) => {
							setState(value);
							setPage(1);
						}}
					/>
				</ListFilter>
				<ListSummary>
					{list.data ? pagination.total(String(list.data.total)) : null}
				</ListSummary>
				{list.data?.canCreate ? (
					<Button asChild>
						<Link href={url("/receipts/create")}>登记收款</Link>
					</Button>
				) : null}
			</ListToolbar>
			{list.isError ? (
				<FinanceError message={list.error.message} retry={list.refetch} />
			) : list.isPending ? (
				<p role="status">正在读取收款单</p>
			) : list.data.rows.length === 0 ? (
				<ListEmpty
					title={
						q || state !== "active" ? "没有符合条件的收款单" : "还没有登记收款"
					}
				/>
			) : (
				<>
					<SimpleTable
						variant="list"
						columns={[
							{ header: "收款单号" },
							{ header: "客户" },
							{ header: "到账日期" },
							{ header: "实收金额" },
							{ header: "已核销" },
							{ header: "未核销" },
							{ header: "入账账户" },
							{ header: "状态" },
						]}
					>
						{list.data.rows.map((row) => (
							<SimpleTableRow key={row.id}>
								<TableCell>
									<Button variant="link" asChild>
										<Link href={url(`/receipts/${encodeURIComponent(row.id)}`)}>
											{row.receiptNumber}
										</Link>
									</Button>
									{row.sample && (
										<Badge variant="outline" title={row.sample.product}>
											样品费
										</Badge>
									)}
								</TableCell>
								<TableCell>{row.company.name}</TableCell>
								<TableCell>{row.receiptDate ?? "—"}</TableCell>
								<TableCell>{money(row.amount, row.currency)}</TableCell>
								<TableCell>{money(row.allocatedAmount)}</TableCell>
								<TableCell>{money(row.unallocatedAmount)}</TableCell>
								<TableCell>{row.fundAccount.name}</TableCell>
								<TableCell>
									{row.voidedAt ? (
										<Badge variant="outline">已作废</Badge>
									) : (
										<Badge variant="secondary">有效</Badge>
									)}
								</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
					<TablePagination
						page={page}
						pageSize={pageSize}
						total={list.data.total}
						totalPages={Math.max(1, Math.ceil(list.data.total / pageSize))}
						onPageChange={setPage}
						onPageSizeChange={(size) => {
							setPageSize(size);
							setPage(1);
						}}
						labels={pagination}
					/>
				</>
			)}
		</ListWorkspace>
	);
}

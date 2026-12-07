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
import { AttachmentCount } from "@/components/attachment-count";
import { useTablePaginationLabels } from "@/components/data-table/localized-data-table";
import {
	type PaymentRequestKind,
	type PaymentRequestStatus,
	paymentRequestKindLabels,
	paymentRequestStatusLabels,
} from "@/components/finance/finance-labels";
import {
	FinanceAccessNotice,
	FinanceError,
	money,
	RequestStatusBadge,
	useFinanceAccess,
} from "@/components/finance/finance-ui";
import { useTRPC } from "@/lib/trpc/client";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { PurchaseSelect } from "../purchase-orders/purchase-ui";

type Source = "current" | "fumeng" | "all";

const pageSizes = [10, 20, 30, 40, 50, 100];

export function PaymentRequestList() {
	const trpc = useTRPC();
	const url = useWorkspaceUrl();
	const access = useFinanceAccess();
	const pagination = useTablePaginationLabels();
	const [q, setQ] = useState("");
	const [source, setSource] = useState<Source>("current");
	const [status, setStatus] = useState<PaymentRequestStatus | "all">("all");
	const [kind, setKind] = useState<PaymentRequestKind | "all">("all");
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(50);
	const list = useQuery({
		...trpc.paymentRequests.list.queryOptions({
			q,
			source,
			status: status === "all" ? undefined : status,
			kind: kind === "all" ? undefined : kind,
			page,
			pageSize,
		}),
		enabled: access.requestRead,
	});
	const filtered = Boolean(q || status !== "all" || kind !== "all");
	const archive = useQuery({
		...trpc.paymentRequests.list.queryOptions({
			source: "fumeng",
			page: 1,
			pageSize: 1,
		}),
		enabled:
			access.requestRead &&
			source === "current" &&
			!filtered &&
			list.data?.total === 0,
	});
	if (!access.requestRead) return <FinanceAccessNotice access={access} />;
	const statuses = (
		Object.keys(paymentRequestStatusLabels) as PaymentRequestStatus[]
	).filter(
		(value) =>
			source === "all" ||
			(source === "fumeng" ? value === "HISTORICAL" : value !== "HISTORICAL"),
	);
	return (
		<ListWorkspace>
			<ListToolbar label="筛选请款单">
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
						aria-label="搜索请款单号、供应商、收款方或采购单"
						placeholder="搜索单号、供应商、收款方"
					/>
					<Button type="submit" variant="outline">
						搜索
					</Button>
				</ListSearch>
				<ListFilter>
					<PurchaseSelect<Source>
						label="来源"
						value={source}
						choices={[
							{ value: "current", label: "现行" },
							{ value: "fumeng", label: "孚盟历史" },
							{ value: "all", label: "全部" },
						]}
						onChange={(value) => {
							setSource(value);
							setStatus("all");
							setPage(1);
						}}
					/>
					{statuses.length > 1 ? (
						<PurchaseSelect
							label="状态"
							value={status}
							choices={[
								{ value: "all", label: "全部状态" },
								...statuses.map((value) => ({
									value,
									label: paymentRequestStatusLabels[value],
								})),
							]}
							onChange={(value) => {
								setStatus(value);
								setPage(1);
							}}
						/>
					) : null}
					<PurchaseSelect
						label="请款类型"
						value={kind}
						choices={[
							{ value: "all", label: "全部类型" },
							...(
								Object.keys(paymentRequestKindLabels) as PaymentRequestKind[]
							).map((value) => ({
								value,
								label: paymentRequestKindLabels[value],
							})),
						]}
						onChange={(value) => {
							setKind(value);
							setPage(1);
						}}
					/>
				</ListFilter>
				<ListSummary>
					{list.data ? pagination.total(String(list.data.total)) : null}
				</ListSummary>
				{list.data?.canCreate ? (
					<Button asChild>
						<Link href={url("/payment-requests/create")}>新建请款单</Link>
					</Button>
				) : null}
			</ListToolbar>
			{list.isError ? (
				<FinanceError message={list.error.message} retry={list.refetch} />
			) : list.isPending ? (
				<p role="status">正在读取请款单</p>
			) : list.data.rows.length === 0 ? (
				filtered ? (
					<ListEmpty title="没有符合条件的请款单" />
				) : source === "current" ? (
					<ListEmpty
						title="还没有现行请款单"
						description={
							archive.data?.total
								? `孚盟迁入的 ${archive.data.total.toLocaleString("zh-CN")} 张历史请款单在「孚盟历史」里，只读查看，不计入现行统计。`
								: "新建的请款单会显示在这里。"
						}
					>
						{archive.data?.total ? (
							<Button
								variant="outline"
								onClick={() => {
									setSource("fumeng");
									setStatus("all");
									setPage(1);
								}}
							>
								查看孚盟历史请款单
							</Button>
						) : null}
					</ListEmpty>
				) : (
					<ListEmpty title="当前范围没有请款单" />
				)
			) : (
				<>
					<SimpleTable
						variant="list"
						columns={[
							{ header: "请款单号" },
							{ header: "类型" },
							{ header: "供应商／收款方" },
							{ header: "关联采购单" },
							{ header: "请款金额" },
							{ header: "已付" },
							{ header: "申请日期" },
							{ header: "付款期限" },
							{ header: "状态" },
							{ header: "申请人" },
						]}
					>
						{list.data.rows.map((row) => (
							<SimpleTableRow key={row.id}>
								<TableCell>
									<Button variant="link" asChild>
										<Link
											href={url(
												`/payment-requests/${encodeURIComponent(row.id)}`,
											)}
										>
											{row.legacyNumber ?? row.requestNumber}
											<AttachmentCount count={row.documentCount} />
										</Link>
									</Button>
								</TableCell>
								<TableCell>{paymentRequestKindLabels[row.kind]}</TableCell>
								<TableCell>{row.supplier?.name ?? row.payee ?? "—"}</TableCell>
								<TableCell>{row.purchaseOrder?.poNumber ?? "—"}</TableCell>
								<TableCell>{money(row.amount, row.currency)}</TableCell>
								<TableCell>{money(row.paidAmount)}</TableCell>
								<TableCell>{row.applyDate ?? "—"}</TableCell>
								<TableCell>{row.dueDate ?? "—"}</TableCell>
								<TableCell>
									{row.legacySource ? (
										<Badge variant="outline">孚盟历史</Badge>
									) : (
										<RequestStatusBadge status={row.status} />
									)}
								</TableCell>
								<TableCell>{row.owner?.name ?? "—"}</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
					<TablePagination
						variant="pages"
						page={page}
						pageSize={pageSize}
						pageSizes={pageSizes}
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

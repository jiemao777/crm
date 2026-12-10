"use client";

import { Alert, AlertDescription } from "@crm/ui/components/alert";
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
import {
	TablePagination,
	type TablePaginationLabels,
} from "@crm/ui/components/table-pagination";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { AttachmentCount } from "@/components/attachment-count";
import { PartnerReviewList } from "@/components/partner-review-list";
import { useTRPC, useTRPCClient } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { SupplierCreator } from "./supplier-creator";
import {
	SupplierChoice,
	SupplierEditor,
	type SupplierStatus,
	supplierStatuses,
	supplierStatusLabel,
} from "./supplier-form";

const sources = [
	["all", "全部来源"],
	["current", "当前业务"],
	["fumeng", "孚盟历史"],
] as const;
type Source = (typeof sources)[number][0];
type Sort = "code" | "name" | "updatedAt";
export const supplierPaginationLabels = {
	noResults: "暂无结果",
	showing: (start: string, end: string, total: string) =>
		`显示第 ${start}–${end} 条，共 ${total} 条`,
	previous: "上一页",
	next: "下一页",
	page: "页",
	pageSize: "每页数量",
	jump: "跳至",
	total: (total: string) => `共 ${total} 条`,
	perPage: (size: number) => `${size} 条/页`,
} satisfies TablePaginationLabels;

export function SupplierList() {
	const trpc = useTRPC();
	const client = useTRPCClient();
	const queryClient = useQueryClient();
	const access = useAccess();
	const url = useWorkspaceUrl();
	const [q, setQ] = useState("");
	const [source, setSource] = useState<Source>("all");
	const [status, setStatus] = useState<SupplierStatus | "all">("all");
	const [order, setOrder] = useState<{ sort: Sort; dir: "asc" | "desc" }>({
		sort: "updatedAt",
		dir: "desc",
	});
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(50);
	const [create, setCreate] = useState(false);
	const [exporting, setExporting] = useState(false);
	const input = {
		q,
		...order,
		page,
		pageSize,
		source,
		status: status === "all" ? undefined : status,
	};
	const canRead = access.can("supplier", "read");
	const list = useQuery({
		...trpc.suppliers.list.queryOptions(input),
		enabled: canRead,
	});
	const mutation = useMutation(trpc.suppliers.save.mutationOptions());
	const total = list.data?.total ?? 0;
	const sortHeader = (sort: Sort, label: string) => (
		<Button
			variant="ghost"
			size="sm"
			aria-label={`按${label}排序`}
			onClick={() => {
				setOrder({
					sort,
					dir: order.sort === sort && order.dir === "asc" ? "desc" : "asc",
				});
				setPage(1);
			}}
		>
			{label}
			{order.sort === sort ? (order.dir === "asc" ? " ↑" : " ↓") : ""}
		</Button>
	);
	async function exportCsv() {
		setExporting(true);
		try {
			const csv = await client.suppliers.export.query(input);
			const href = URL.createObjectURL(
				new Blob([csv], { type: "text/csv;charset=utf-8" }),
			);
			const link = document.createElement("a");
			link.href = href;
			link.download = "供应商.csv";
			link.click();
			setTimeout(() => URL.revokeObjectURL(href), 500);
		} catch (error) {
			toast.error(error instanceof Error ? error.message : "供应商导出失败");
		} finally {
			setExporting(false);
		}
	}
	if (!canRead)
		return (
			<Alert>
				<AlertDescription>{access.reason}</AlertDescription>
			</Alert>
		);
	return (
		<ListWorkspace>
			<ListToolbar label="供应商筛选">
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
						aria-label="搜索供应商"
						placeholder="名称、编号、邮箱或电话"
						maxLength={200}
						type="search"
					/>
					<Button type="submit" variant="outline">
						搜索
					</Button>
				</ListSearch>
				<ListFilter>
					<SupplierChoice
						label="数据来源"
						options={sources}
						value={source}
						onChange={(value) => {
							setSource(value);
							setPage(1);
						}}
					/>
					<SupplierChoice
						label="供应商状态"
						options={[["all", "全部状态"], ...supplierStatuses]}
						value={status}
						onChange={(value) => {
							setStatus(value);
							setPage(1);
						}}
					/>
				</ListFilter>
				<ListSummary>{list.data ? `共 ${total} 条` : null}</ListSummary>
				{access.can("supplier", "export") ? (
					<Button
						variant="outline"
						disabled={exporting}
						onClick={() => void exportCsv()}
					>
						导出
					</Button>
				) : null}
				{access.can("supplier", "create") ? (
					<Button onClick={() => setCreate(true)}>新建供应商</Button>
				) : null}
			</ListToolbar>
			<PartnerReviewList kind="supplier" />
			{list.isError ? (
				<Alert variant="destructive">
					<AlertDescription>
						{list.error.message}{" "}
						<Button variant="link" onClick={() => void list.refetch()}>
							重试
						</Button>
					</AlertDescription>
				</Alert>
			) : list.isPending ? (
				<p role="status">正在加载供应商…</p>
			) : total === 0 ? (
				<ListEmpty title="暂无供应商" description="可调整筛选条件后重试" />
			) : (
				<>
					<SimpleTable
						variant="list"
						columns={[
							{ header: sortHeader("code", "编号") },
							{ header: sortHeader("name", "供应商名称") },
							{ header: "录入人" },
							{ header: "状态" },
							{ header: "国家或地区" },
							{ header: "邮箱" },
							{ header: "电话" },
							{ header: "来源" },
							{ header: sortHeader("updatedAt", "更新时间") },
						]}
					>
						{list.data.rows.map((row) => (
							<SimpleTableRow key={row.id}>
								<TableCell>{row.code}</TableCell>
								<TableCell>
									<Button variant="link" asChild>
										<Link href={url(`/suppliers/${row.id}`)}>
											{row.name}
											<AttachmentCount count={row.documentCount} />
										</Link>
									</Button>
								</TableCell>
								<TableCell>
									<SupplierCreator creator={row.creator} />
								</TableCell>
								<TableCell>{supplierStatusLabel(row.status)}</TableCell>
								<TableCell>{row.countryCode || "—"}</TableCell>
								<TableCell>{row.email || "—"}</TableCell>
								<TableCell>{row.phone || "—"}</TableCell>
								<TableCell>
									{row.legacySource ? (
										<Badge variant="secondary">孚盟历史</Badge>
									) : (
										"当前业务"
									)}
								</TableCell>
								<TableCell>
									{new Date(row.updatedAt).toLocaleDateString("zh-CN")}
								</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
					<TablePagination
						variant="pages"
						page={page}
						pageSize={pageSize}
						pageSizes={[10, 20, 30, 40, 50, 100]}
						total={total}
						totalPages={Math.max(1, Math.ceil(total / pageSize))}
						onPageChange={setPage}
						onPageSizeChange={(value) => {
							setPageSize(value);
							setPage(1);
						}}
						labels={supplierPaginationLabels}
					/>
				</>
			)}
			{create ? (
				<SupplierEditor
					cancel={() => setCreate(false)}
					save={async (input) => {
						const result = await mutation.mutateAsync(input);
						await queryClient.invalidateQueries(
							trpc.partnerReviews.list.queryFilter(),
						);
						await queryClient.invalidateQueries(
							trpc.suppliers.list.queryFilter(),
						);
						toast.success(
							"reviewPending" in result ? "已提交档案审核" : "供应商已创建",
						);
					}}
				/>
			) : null}
		</ListWorkspace>
	);
}

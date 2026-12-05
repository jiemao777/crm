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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useTRPC } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import {
	SampleField,
	type SampleKind,
	SampleRevisionForm,
	type SampleStatus,
	sampleDate,
	sampleSelectClass,
	sampleStatuses,
} from "./sample-fields";

export function SampleBrowser({ companyId }: { companyId?: string }) {
	const trpc = useTRPC();
	const cache = useQueryClient();
	const router = useRouter();
	const url = useWorkspaceUrl();
	const access = useAccess();
	const canRead =
		access.can("company", "read") || access.can("customer_pool", "read");
	const canUpdate = access.can("company", "update");
	const [query, setQuery] = useState("");
	const [status, setStatus] = useState<SampleStatus | undefined>();
	const [archived, setArchived] = useState(false);
	const [page, setPage] = useState(1);
	const [creating, setCreating] = useState(false);
	const [chosen, setChosen] = useState(companyId ?? "");
	const [customerQuery, setCustomerQuery] = useState("");
	const [kind, setKind] = useState<SampleKind>("STOCK");
	const list = useQuery({
		...trpc.samples.list.queryOptions({
			companyId,
			q: query,
			status,
			page,
			archived,
		}),
		enabled: canRead,
	});
	const customers = useQuery({
		...trpc.samples.customerOptions.queryOptions({
			companyId,
			q: customerQuery,
		}),
		enabled: canRead && canUpdate && (creating || Boolean(companyId)),
	});
	const create = useMutation(
		trpc.samples.create.mutationOptions({
			onSuccess: async ({ id }) => {
				await cache.invalidateQueries(trpc.samples.list.pathFilter());
				router.push(url(`/samples/${encodeURIComponent(id)}`));
			},
		}),
	);

	if (access.pending) return <p role="status">正在读取样品权限</p>;
	if (!canRead) return <p role="alert">没有样品读取权限</p>;
	return (
		<ListWorkspace>
			<ListToolbar label="筛选样品">
				<ListSearch
					onSubmit={(event) => {
						event.preventDefault();
						setQuery(String(new FormData(event.currentTarget).get("q") ?? ""));
						setPage(1);
					}}
				>
					<Input
						name="q"
						type="search"
						placeholder="搜索客户、产品或运单号"
						aria-label="搜索客户、产品或运单号"
						maxLength={200}
					/>
					<Button variant="outline" type="submit">
						搜索
					</Button>
				</ListSearch>
				<ListFilter>
					<select
						aria-label="样品状态"
						value={status ?? ""}
						className={sampleSelectClass}
						onChange={(event) => {
							setStatus(
								(event.target.value || undefined) as SampleStatus | undefined,
							);
							setPage(1);
						}}
					>
						<option value="">全部状态</option>
						{Object.entries(sampleStatuses).map(([value, label]) => (
							<option key={value} value={value}>
								{label}
							</option>
						))}
					</select>
					<label className="flex items-center gap-2 text-sm">
						<input
							type="checkbox"
							checked={archived}
							onChange={(event) => {
								setArchived(event.target.checked);
								setPage(1);
							}}
						/>
						已归档
					</label>
				</ListFilter>
				<ListSummary>
					{list.data ? `共 ${list.data.total} 条` : null}
				</ListSummary>
				{canUpdate &&
					(!companyId ||
						customers.data?.some((customer) => customer.id === companyId)) && (
						<Button
							type="button"
							onClick={() => {
								create.reset();
								setCreating((value) => !value);
							}}
						>
							{creating ? "关闭新建" : "新建样品"}
						</Button>
					)}
			</ListToolbar>
			{creating && (
				<section aria-label="新建样品" className="grid gap-3 border-b p-4">
					<div className="grid gap-3 sm:grid-cols-2">
						{!companyId && (
							<div className="grid gap-2">
								<form
									className="flex items-end gap-2"
									onSubmit={(event) => {
										event.preventDefault();
										setCustomerQuery(
											String(new FormData(event.currentTarget).get("q") ?? ""),
										);
									}}
								>
									<SampleField label="搜索客户">
										<Input name="q" maxLength={200} />
									</SampleField>
									<Button type="submit" variant="outline">
										查找
									</Button>
								</form>
								<SampleField label="客户">
									<select
										value={chosen}
										className={sampleSelectClass}
										onChange={(event) => setChosen(event.target.value)}
									>
										<option value="">请选择客户</option>
										{(customers.data ?? []).map((customer) => (
											<option key={customer.id} value={customer.id}>
												{customer.name}
											</option>
										))}
									</select>
								</SampleField>
								{customers.error && (
									<p role="alert">{customers.error.message}</p>
								)}
							</div>
						)}
						<SampleField label="类型">
							<select
								value={kind}
								className={sampleSelectClass}
								onChange={(event) => setKind(event.target.value as SampleKind)}
							>
								<option value="STOCK">普通寄样</option>
								<option value="CUSTOM">定制打样</option>
							</select>
						</SampleField>
					</div>
					{chosen && (
						<SampleRevisionForm
							key={chosen}
							companyId={chosen}
							pending={create.isPending}
							error={create.error?.message}
							onCancel={() => setCreating(false)}
							onSubmit={(revision) =>
								create.mutate({ companyId: chosen, kind, revision })
							}
						/>
					)}
				</section>
			)}
			{list.isError ? (
				<div className="flex gap-2 p-4" role="alert">
					{list.error.message}
					<Button variant="outline" onClick={() => void list.refetch()}>
						重试
					</Button>
				</div>
			) : list.isPending ? (
				<p role="status" className="p-4">
					正在读取样品
				</p>
			) : list.data.rows.length ? (
				<>
					<SimpleTable
						variant="list"
						columns={[
							{ header: "样品" },
							...(!companyId ? [{ header: "客户" }] : []),
							{ header: "类型" },
							{ header: "状态" },
							{ header: "运单号" },
							{ header: "更新日期" },
						]}
					>
						{list.data.rows.map((sample) => (
							<SimpleTableRow key={sample.id}>
								<TableCell>
									<Button variant="link" asChild>
										<Link
											href={url(`/samples/${encodeURIComponent(sample.id)}`)}
										>
											{sample.product}
										</Link>
									</Button>
									<span className="text-muted-foreground">
										{sample.variant}
									</span>
								</TableCell>
								{!companyId && <TableCell>{sample.company.name}</TableCell>}
								<TableCell>
									{sample.kind === "CUSTOM" ? "定制打样" : "普通寄样"}
								</TableCell>
								<TableCell>
									<Badge variant="secondary">
										{sampleStatuses[sample.status]}
									</Badge>
								</TableCell>
								<TableCell>{sample.trackingNo ?? "—"}</TableCell>
								<TableCell>{sampleDate(sample.updatedAt)}</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
					<nav
						className="flex items-center justify-end gap-2 p-3"
						aria-label="样品分页"
					>
						<Button
							size="sm"
							variant="outline"
							disabled={page === 1}
							onClick={() => setPage((value) => value - 1)}
						>
							上一页
						</Button>
						<span className="text-sm">
							{page} /{" "}
							{Math.max(1, Math.ceil(list.data.total / list.data.pageSize))}
						</span>
						<Button
							size="sm"
							variant="outline"
							disabled={page * list.data.pageSize >= list.data.total}
							onClick={() => setPage((value) => value + 1)}
						>
							下一页
						</Button>
					</nav>
				</>
			) : (
				<ListEmpty
					title={
						query || status
							? "没有符合条件的样品"
							: archived
								? "没有已归档的样品"
								: "还没有样品单"
					}
				/>
			)}
		</ListWorkspace>
	);
}

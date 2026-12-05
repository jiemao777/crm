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
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { purchaseStatuses } from "./purchase-copy";
import {
	dateKey,
	displayAmount,
	PurchaseError,
	PurchasePermissionsNotice,
	PurchaseSelect,
	PurchaseStatus,
	usePurchaseCopy,
	usePurchasePermissions,
} from "./purchase-ui";

type Source = "current" | "fumeng" | "all";
type Status = keyof typeof purchaseStatuses;

export function PurchaseOrderList() {
	const copy = usePurchaseCopy();
	const pagination = useTablePaginationLabels();
	const trpc = useTRPC();
	const url = useWorkspaceUrl();
	const access = usePurchasePermissions();
	const { t } = useLanguage();
	const [q, setQ] = useState("");
	const [source, setSource] = useState<Source>("current");
	const [status, setStatus] = useState<Status | "all">("all");
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(20);
	const list = useQuery({
		...trpc.purchaseOrders.list.queryOptions({
			q,
			source,
			status: status === "all" ? undefined : status,
			page,
			pageSize,
		}),
		enabled: access.read,
	});
	const statuses = (Object.keys(purchaseStatuses) as Status[]).filter(
		(value) =>
			source === "all" ||
			(source === "fumeng" ? value === "HISTORICAL" : value !== "HISTORICAL"),
	);
	if (!access.read) return <PurchasePermissionsNotice access={access} />;
	return (
		<ListWorkspace>
			<ListToolbar label={copy("filters")}>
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
						aria-label={copy("searchOrders")}
						placeholder={copy("searchOrders")}
					/>
					<Button type="submit" variant="outline">
						{t("common.search")}
					</Button>
				</ListSearch>
				<ListFilter>
					<PurchaseSelect<Source>
						label={copy("source")}
						value={source}
						choices={(["current", "fumeng", "all"] as const).map((value) => ({
							value,
							label: copy(value),
						}))}
						onChange={(value) => {
							setSource(value);
							setStatus("all");
							setPage(1);
						}}
					/>
					{statuses.length > 1 ? (
						<PurchaseSelect
							label={copy("status")}
							value={status}
							choices={[
								{ value: "all", label: copy("allStatuses") },
								...statuses.map((value) => ({
									value,
									label: copy(purchaseStatuses[value]),
								})),
							]}
							onChange={(value) => {
								setStatus(value);
								setPage(1);
							}}
						/>
					) : null}
				</ListFilter>
				<ListSummary>
					{list.data ? pagination.total(String(list.data.total)) : null}
				</ListSummary>
				{list.data?.canCreate ? (
					<Button asChild>
						<Link href={url("/purchase-orders/create")}>{copy("create")}</Link>
					</Button>
				) : null}
			</ListToolbar>
			{list.isError ? (
				<PurchaseError message={list.error.message} retry={list.refetch} />
			) : list.isPending ? (
				<p role="status">{copy("loading")}</p>
			) : list.data.rows.length === 0 ? (
				<ListEmpty title={copy("noOrders")} />
			) : (
				<>
					<SimpleTable
						variant="list"
						columns={[
							{ header: copy("number") },
							{ header: copy("supplier") },
							{ header: copy("status") },
							{ header: copy("orderDate") },
							{ header: copy("plannedDelivery") },
							{ header: copy("baseTotal") },
							{ header: copy("source") },
						]}
					>
						{list.data.rows.map((row) => (
							<SimpleTableRow key={row.id}>
								<TableCell>
									<Button variant="link" asChild>
										<Link
											href={url(
												`/purchase-orders/${encodeURIComponent(row.id)}`,
											)}
										>
											{row.legacyNumber ?? row.poNumber}
										</Link>
									</Button>
								</TableCell>
								<TableCell>{row.supplier?.name ?? "—"}</TableCell>
								<TableCell>
									{row.legacySource ? (
										(row.legacyStatus ?? "—")
									) : (
										<PurchaseStatus status={row.status} />
									)}
								</TableCell>
								<TableCell>{dateKey(row.orderDate) || "—"}</TableCell>
								<TableCell>
									{dateKey(row.expectedDeliveryDate) || "—"}
								</TableCell>
								<TableCell>
									{displayAmount(row.baseTotalAmount, row.baseCurrency)}
								</TableCell>
								<TableCell>
									{row.legacySource ? (
										<Badge variant="secondary">{copy("fumeng")}</Badge>
									) : (
										copy("current")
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

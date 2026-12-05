"use client";

import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import {
	ListEmpty,
	ListFilter,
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
import { useTRPC } from "@/lib/trpc/client";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { shipmentStatuses, sources } from "./shipping-copy";
import {
	LoadingShipping,
	ShipmentMethod,
	ShipmentStatus,
	ShippingAccessNotice,
	ShippingError,
	ShippingSearch,
	ShippingSelect,
	shipmentDateKey,
	useShippingAccess,
	useShippingCopy,
} from "./shipping-ui";

type Source = (typeof sources)[number];
type Status = keyof typeof shipmentStatuses;

export function ShipmentList() {
	const copy = useShippingCopy();
	const access = useShippingAccess("shipment");
	const url = useWorkspaceUrl();
	const trpc = useTRPC();
	const pagination = useTablePaginationLabels();
	const [q, setQ] = useState("");
	const [source, setSource] = useState<Source>("current");
	const [status, setStatus] = useState<Status | "all">("all");
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(20);
	const list = useQuery({
		...trpc.shipments.list.queryOptions({
			q: q || undefined,
			source,
			status: status === "all" ? undefined : status,
			page,
			pageSize,
		}),
		enabled: access.read,
	});
	if (!access.read) return <ShippingAccessNotice access={access} />;

	const statuses = (Object.keys(shipmentStatuses) as Status[]).filter(
		(value) =>
			source === "all" || (source === "fumeng") === (value === "HISTORICAL"),
	);
	return (
		<ListWorkspace>
			<ListToolbar label={copy("filters")}>
				<ShippingSearch
					label={copy("searchShipments")}
					onSearch={(search) => {
						setQ(search);
						setPage(1);
					}}
				/>
				<ListFilter>
					<ShippingSelect
						label={copy("source")}
						value={source}
						choices={sources.map((value) => ({ value, label: copy(value) }))}
						onChange={(value) => {
							setSource(value);
							setStatus("all");
							setPage(1);
						}}
					/>
					{source === "fumeng" ? null : (
						<ShippingSelect
							label={copy("status")}
							value={status}
							choices={[
								{ value: "all", label: copy("allStatuses") },
								...statuses.map((value) => ({
									value,
									label: copy(shipmentStatuses[value]),
								})),
							]}
							onChange={(value) => {
								setStatus(value);
								setPage(1);
							}}
						/>
					)}
				</ListFilter>
				<ListSummary>
					{list.data ? pagination.total(String(list.data.total)) : null}
				</ListSummary>
				{list.data?.canCreate ? (
					<Button asChild>
						<Link href={url("/shipments/create")}>
							{copy("createShipment")}
						</Link>
					</Button>
				) : null}
			</ListToolbar>
			{list.isError ? (
				<ShippingError message={list.error.message} retry={list.refetch} />
			) : list.isPending ? (
				<LoadingShipping />
			) : list.data.rows.length ? (
				<>
					<SimpleTable
						variant="list"
						columns={[
							{ header: copy("shipmentNumber") },
							{ header: copy("company") },
							{ header: copy("shipmentDate") },
							{ header: copy("shipmentType") },
							{ header: copy("status") },
							{ header: copy("logistics") },
							{ header: copy("trackingNo") },
							{ header: copy("source") },
						]}
					>
						{list.data.rows.map((row) => (
							<SimpleTableRow key={row.id}>
								<TableCell>
									<Button asChild variant="link">
										<Link
											href={url(`/shipments/${encodeURIComponent(row.id)}`)}
										>
											{row.legacyNumber ?? row.shipmentNumber}
										</Link>
									</Button>
								</TableCell>
								<TableCell>{row.company?.name ?? "—"}</TableCell>
								<TableCell>
									{shipmentDateKey(row.shipmentDate) || "—"}
								</TableCell>
								<TableCell>
									<ShipmentMethod method={row.shipmentType} />
								</TableCell>
								<TableCell>
									<ShipmentStatus status={row.status} />
								</TableCell>
								<TableCell>{row.logisticsCompany?.name ?? "—"}</TableCell>
								<TableCell>{row.trackingNo ?? "—"}</TableCell>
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
			) : (
				<ListEmpty title={copy("noShipments")} />
			)}
		</ListWorkspace>
	);
}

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
import { PartnerReviewList } from "@/components/partner-review-list";
import { useTRPC } from "@/lib/trpc/client";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { sources } from "../shipments/shipping-copy";
import {
	LoadingShipping,
	ShippingAccessNotice,
	ShippingError,
	ShippingSearch,
	ShippingSelect,
	useShippingAccess,
	useShippingCopy,
} from "../shipments/shipping-ui";

type Source = (typeof sources)[number];

export function LogisticsList() {
	const copy = useShippingCopy();
	const access = useShippingAccess("logistics");
	const trpc = useTRPC();
	const url = useWorkspaceUrl();
	const pagination = useTablePaginationLabels();
	const [source, setSource] = useState<Source>("current");
	const [q, setQ] = useState("");
	const [page, setPage] = useState(1);
	const [pageSize, setPageSize] = useState(50);
	const list = useQuery({
		...trpc.shipments.logisticsList.queryOptions({
			source,
			q: q || undefined,
			page,
			pageSize,
		}),
		enabled: access.read,
	});
	if (!access.read) return <ShippingAccessNotice access={access} />;

	return (
		<ListWorkspace>
			<ListToolbar label={copy("filters")}>
				<ShippingSearch
					label={copy("searchLogistics")}
					onSearch={(next) => {
						setQ(next);
						setPage(1);
					}}
				/>
				<ListFilter>
					<ShippingSelect
						label={copy("source")}
						value={source}
						choices={sources.map((value) => ({ value, label: copy(value) }))}
						onChange={(next) => {
							setSource(next);
							setPage(1);
						}}
					/>
				</ListFilter>
				<ListSummary>
					{list.data ? pagination.total(String(list.data.total)) : null}
				</ListSummary>
				{list.data?.canCreate ? (
					<Button asChild>
						<Link href={url("/logistics/create")}>
							{copy("createLogistics")}
						</Link>
					</Button>
				) : null}
			</ListToolbar>
			<PartnerReviewList kind="logistics" />
			{list.isError ? (
				<ShippingError message={list.error.message} retry={list.refetch} />
			) : list.isPending ? (
				<LoadingShipping />
			) : list.data.rows.length ? (
				<>
					<SimpleTable
						variant="list"
						columns={(
							[
								"name",
								"code",
								"contactPerson",
								"phone",
								"status",
								"source",
							] as const
						).map((key) => ({ header: copy(key) }))}
					>
						{list.data.rows.map((row) => (
							<SimpleTableRow key={row.id}>
								<TableCell>
									<Button asChild variant="link">
										<Link
											href={url(`/logistics/${encodeURIComponent(row.id)}`)}
										>
											{row.name}
										</Link>
									</Button>
								</TableCell>
								<TableCell>{row.legacyNumber ?? row.code}</TableCell>
								<TableCell>{row.contactPerson ?? "—"}</TableCell>
								<TableCell>{row.phone ?? "—"}</TableCell>
								<TableCell>
									<Badge variant="secondary">
										{copy(row.active ? "active" : "inactive")}
									</Badge>
								</TableCell>
								<TableCell>
									{row.legacySource ? (
										<Badge variant="outline">{copy("fumeng")}</Badge>
									) : (
										copy("current")
									)}
								</TableCell>
							</SimpleTableRow>
						))}
					</SimpleTable>
					<TablePagination
						variant="pages"
						page={page}
						pageSize={pageSize}
						pageSizes={[10, 20, 30, 40, 50, 100]}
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
				<ListEmpty title={copy("noLogistics")} />
			)}
		</ListWorkspace>
	);
}

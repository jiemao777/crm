"use client";

import Search from "@carbon/icons-react/es/Search";
import { canReadAllCustomerPool, grantScopes } from "@crm/db/access-policy";
import { contactDisplayName } from "@crm/db/contact-display-name";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import {
	ColumnOrderControl,
	moveColumnOrder,
	orderedColumnIds,
} from "@crm/ui/components/column-order-control";
import { ColumnVisibilityControl } from "@crm/ui/components/column-visibility-control";
import { CustomerVisualSurface } from "@crm/ui/components/customer-approved";
import { CustomerCrossPageSelection } from "@crm/ui/components/customer-cross-page-selection";
import { CustomerFollowToggle } from "@crm/ui/components/customer-follow-toggle";
import { CustomerSegmentList } from "@crm/ui/components/customer-segment-list";
import { CustomerTagList } from "@crm/ui/components/customer-tag";
import {
	type CustomerGroup,
	CustomerWorkspace,
} from "@crm/ui/components/customer-workspace";
import {
	DataTable,
	type DataTableColumn,
	type DataTableFacet,
} from "@crm/ui/components/data-table";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
} from "@crm/ui/components/input-group";
import { ListEmpty } from "@crm/ui/components/list-workspace";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
	parseAsArrayOf,
	parseAsInteger,
	parseAsString,
	useQueryStates,
} from "nuqs";
import { useEffect, useRef, useState } from "react";
import { CustomerGroupMove } from "@/components/crm/customer-group-move";
import { useTablePaginationLabels } from "@/components/data-table/localized-data-table";
import type {
	CustomerListPreference,
	CustomerListPreferencePatch,
} from "@/lib/customer-list-preference-queue";
import { useLanguage } from "@/lib/i18n";
import { formatRelativeTime, localeFor } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { useColumnControlLabels } from "@/lib/use-column-control-labels";
import { useCustomerFields } from "@/lib/use-customer-fields";
import { useCustomerListPreference } from "@/lib/use-customer-list-preference";
import { workspaceUrl } from "@/lib/workspace-url";
import {
	customerPoolPageSizes,
	customerPoolSearchParams,
} from "./customer-pool-search-params";

type PoolRow = RouterOutputs["customerPool"]["list"]["rows"][number];
type PoolSort = "releasedAt" | "name" | "country" | "source";

export function CustomerPoolTable({
	workspaceSlug,
}: {
	workspaceSlug: string;
}) {
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const follow = useMutation(
		trpc.customerPool.setFollow.mutationOptions({
			onSuccess: () =>
				queryClient.invalidateQueries(trpc.customerPool.list.pathFilter()),
		}),
	);
	const access = useAccess();
	const { language } = useLanguage();
	const paginationLabels = useTablePaginationLabels();
	const columnLabels = useColumnControlLabels();
	const zh = language !== "en";
	const [
		{
			q,
			page,
			pageSize,
			scope,
			contactWindow,
			entryMethod,
			sort: inputSort,
			direction: inputDirection,
			country,
			stage,
		},
		setView,
	] = useQueryStates(customerPoolSearchParams, { history: "push" });
	const permission = access.permission;
	const read = canReadAllCustomerPool(permission);
	const preference = useCustomerListPreference(`pool:${scope}`, read);
	const [
		{ sort: urlSort, direction: urlDirection, hide: urlHidden },
		setPreferenceUrl,
	] = useQueryStates({
		sort: parseAsString,
		direction: parseAsString,
		hide: parseAsArrayOf(parseAsString),
		page: parseAsInteger.withDefault(1),
	});
	const storedSort = urlSort ?? preference.data?.sort;
	const sort: PoolSort =
		storedSort === "name" ||
		storedSort === "country" ||
		storedSort === "source" ||
		storedSort === "releasedAt"
			? storedSort
			: inputSort;
	const storedDirection = urlDirection ?? preference.data?.dir;
	const direction =
		storedDirection === "asc" || storedDirection === "desc"
			? storedDirection
			: inputDirection;
	const hiddenColumns = urlHidden ?? preference.data?.hiddenColumns ?? [];
	const fieldPolicy = useCustomerFields("customer_pool");
	const poolColumns = [
		{
			id: "name",
			label: zh ? localizeUiText(language, "公司名称") : "Company",
			hideable: false,
		},
		{ id: "tags", label: zh ? localizeUiText(language, "客户标签") : "Tags" },
		{
			id: "primaryContact",
			label: zh ? localizeUiText(language, "主要联系人") : "Primary contact",
		},
		{
			id: "latestFollowup",
			label: zh ? localizeUiText(language, "最近跟进") : "Latest follow-up",
		},
		{
			id: "lastContact",
			label: zh ? localizeUiText(language, "最近联系时间") : "Last contact",
		},
		{
			id: "previousOwner",
			label: zh ? localizeUiText(language, "原跟进人") : "Previous owner",
		},
		{
			id: "country",
			label: zh ? localizeUiText(language, "国家地区") : "Country",
		},
		{
			id: "source",
			label: zh ? localizeUiText(language, "客户来源") : "Source",
		},
		{
			id: "releasedAt",
			label: zh ? localizeUiText(language, "移入公海时间") : "Released at",
		},
	].filter((column) => fieldPolicy.can(column.id));
	const poolOrder = orderedColumnIds(
		poolColumns.map((column) => column.id),
		preference.data?.columnOrder ?? [],
	);
	const storePreference = (
		next:
			| CustomerListPreferencePatch
			| ((current: CustomerListPreference) => CustomerListPreferencePatch),
	) => {
		let change: CustomerListPreferencePatch = {};
		const stored = preference.store((current) => {
			change = typeof next === "function" ? next(current) : next;
			return {
				hiddenColumns: urlHidden ?? current.hiddenColumns ?? [],
				columnOrder: current.columnOrder,
				sort: urlSort ?? current.sort ?? sort,
				dir:
					urlDirection === "asc" || urlDirection === "desc"
						? urlDirection
						: (current.dir ?? direction),
				...change,
			};
		});
		if (stored)
			void setPreferenceUrl({
				...(change.hiddenColumns ? { hide: null } : {}),
				...(change.sort || change.dir
					? { sort: null, direction: null, page: 1 }
					: {}),
			});
		return stored;
	};
	const listInput: RouterInputs["customerPool"]["list"] = {
		q,
		page,
		pageSize,
		scope,
		contactWindow,
		sort,
		direction,
		entryMethod:
			entryMethod === "all"
				? undefined
				: entryMethod === "none"
					? null
					: entryMethod,
		countryCode: country === "__all__" ? undefined : country,
		stageId:
			stage === "__all__" ? undefined : stage === "__none__" ? null : stage,
	};
	const listOptions = trpc.customerPool.list.queryOptions(listInput);
	const query = useQuery({
		...listOptions,
		queryKey: [
			[...listOptions.queryKey[0], JSON.stringify(permission)],
			listOptions.queryKey[1],
		],
		queryFn: (context) => {
			if (typeof listOptions.queryFn !== "function")
				throw Error("Pool query unavailable");
			return listOptions.queryFn({
				...context,
				queryKey: listOptions.queryKey,
			});
		},
		enabled: read,
		staleTime: 0,
	});
	const filters = useQuery({
		...trpc.customerPool.filterOptions.queryOptions(),
		enabled: read,
		staleTime: 0,
	});
	const selectionKey = JSON.stringify({
		q,
		scope,
		contactWindow,
		entryMethod,
		country,
		stage,
		permission,
	});
	const [selection, setSelection] = useState<{
		key: string;
		ids: string[];
		all?: boolean;
	}>({
		key: "",
		ids: [],
	});
	const request = useRef(0);
	const currentSelectionKey = useRef(selectionKey);
	const [selectionLoading, setSelectionLoading] = useState<{
		key: string;
		token: number;
	} | null>(null);
	if (currentSelectionKey.current !== selectionKey || access.pending || !read)
		request.current++;
	currentSelectionKey.current = selectionKey;
	if (
		selection.key &&
		(selection.key !== selectionKey || access.pending || !read || query.isError)
	)
		setSelection({ key: "", ids: [] });
	const updateSelection = (ids: string[], all = false) => {
		request.current++;
		setSelection({ key: selectionKey, ids, all });
	};
	const [groupPending, setGroupPending] = useState(false);
	const visibleIds = query.data?.rows.map((row) => row.id) ?? [];
	const selected =
		selection.key === selectionKey && !access.pending && read && !query.isError
			? selection.ids
			: [];
	const canEdit =
		read &&
		!!permission &&
		(permission.enabled
			? grantScopes(permission.grants, "customer_pool", "update").includes(
					"all",
				)
			: permission.systemRole === "owner" || permission.systemRole === "admin");
	const canReadActivity =
		!permission?.enabled ||
		grantScopes(permission.grants, "followup", "read").includes("all");
	const canReadMail =
		!permission?.enabled ||
		grantScopes(permission.grants, "mail", "read").length > 0;
	const stageOptions = [
		{
			value: "__none__",
			label: zh ? localizeUiText(language, "未设置阶段") : "Stage not set",
		},
		...(filters.data?.stages ?? []).map((option) => ({
			value: option.id,
			label: option.name,
		})),
	];
	const countryOptions = (filters.data?.countries ?? []).map((option) => ({
		value: option.code,
		label: option.name,
	}));
	const entryMethodOptions = [
		{
			value: "MANUAL",
			label: zh ? localizeUiText(language, "手动移入") : "Manual",
		},
		{
			value: "RULE",
			label: zh ? localizeUiText(language, "移入公海规则") : "Rule",
		},
		{
			value: "WORKFLOW",
			label: zh ? localizeUiText(language, "工作流") : "Workflow",
		},
		{
			value: "CUSTOMER_CONNECT",
			label: zh
				? localizeUiText(language, "客户通规则移入")
				: "Customer Connect",
		},
		{
			value: "none",
			label: zh ? localizeUiText(language, "空") : "Not recorded",
		},
	];
	const contactWindowOptions = [
		...(canReadActivity || canReadMail
			? [
					{
						value: "last7days",
						label: zh
							? localizeUiText(language, "近7天联系客户")
							: "Contacted in the past 7 days",
					},
				]
			: []),
		...(canReadMail
			? [
					{
						value: "inquiries7days",
						label: zh
							? localizeUiText(language, "近7天收到新询盘")
							: "Inquiries in the past 7 days",
					},
				]
			: []),
	];
	const facets: DataTableFacet[] = [
		{
			id: "entryMethod",
			label: zh ? localizeUiText(language, "全部方式") : "All methods",
			options: entryMethodOptions,
		},
		{
			id: "contactWindow",
			label: zh
				? localizeUiText(language, "全部联系时间")
				: "All contact times",
			options: contactWindowOptions,
		},
		{
			id: "stage",
			label: zh ? localizeUiText(language, "全部阶段") : "All stages",
			options: stageOptions,
		},
		{
			id: "country",
			label: zh ? localizeUiText(language, "全部国家地区") : "All countries",
			options: countryOptions,
		},
	];
	const filterValue = (id: string) => {
		if (id === "entryMethod") return entryMethod;
		if (id === "contactWindow") return contactWindow;
		if (id === "stage") return stage === "__all__" ? "all" : stage;
		if (id === "country") return country === "__all__" ? "all" : country;
		return "all";
	};
	const groups: CustomerGroup[] = facets.map((facet) => ({
		id: facet.id,
		label:
			facet.id === "entryMethod"
				? zh
					? localizeUiText(language, "移入公海方式")
					: "Pool entry method"
				: facet.id === "contactWindow"
					? zh
						? localizeUiText(language, "联系时间")
						: "Contact time"
					: facet.id === "stage"
						? zh
							? localizeUiText(language, "客户阶段")
							: "Customer stage"
						: zh
							? localizeUiText(language, "国家地区")
							: "Country",
		value: filterValue(facet.id),
		options: facet.options,
	}));
	const selectFacet = (id: string, value: string) => {
		if (id === "entryMethod") {
			void setView({
				entryMethod: value as typeof entryMethod,
				page: 1,
			});
			return;
		}
		if (id === "contactWindow") {
			void setView({
				contactWindow: value as typeof contactWindow,
				page: 1,
			});
			return;
		}
		if (id === "stage") {
			void setView({ stage: value === "all" ? "__all__" : value, page: 1 });
			return;
		}
		if (id === "country") {
			void setView({ country: value === "all" ? "__all__" : value, page: 1 });
		}
	};
	const applySort = (next: PoolSort, nextDirection: "asc" | "desc") => {
		if (!storePreference({ sort: next, dir: nextDirection }))
			void setView({ sort: next, direction: nextDirection, page: 1 });
	};
	const tableQuery = {
		sort,
		dir: direction,
		page,
		pageSize,
		setPageSize: (value: number) => {
			const next = customerPoolPageSizes.find((size) => size === value);
			if (next) void setView({ pageSize: next, page: 1 });
		},
		tab: "all",
		filters: Object.fromEntries(
			facets.map((facet) => [facet.id, filterValue(facet.id)]),
		),
		toggleSort: (id: string) => {
			const next = id as PoolSort;
			applySort(
				next,
				sort === next
					? direction === "asc"
						? "desc"
						: "asc"
					: next === "releasedAt"
						? "desc"
						: "asc",
			);
		},
		setSort: (id: string) => applySort(id as PoolSort, direction),
		setDir: (next: "asc" | "desc") => applySort(sort, next),
		setPage: (value: number) => void setView({ page: value }),
		setTab: () => {},
		setFilter: (id: string, value: string) => selectFacet(id, value),
	};
	const timeTitle = (iso: string) =>
		new Date(iso).toLocaleString(localeFor(language));
	const displayedColumns = poolOrder.filter(
		(id) =>
			poolColumns.find((column) => column.id === id)?.hideable === false ||
			!hiddenColumns.includes(id),
	);
	const columns: DataTableColumn<PoolRow>[] = displayedColumns.map((id) => {
		const defined = {
			id,
			header: poolColumns.find((column) => column.id === id)?.label ?? id,
			cell: () => null,
		};
		switch (id) {
			case "name":
				return {
					...defined,
					sortable: true,
					widthPixels: 240,
					cell: (row) => (
						<Link
							href={workspaceUrl(
								workspaceSlug,
								`/companies/public/${encodeURIComponent(row.id)}`,
							)}
							className="font-semibold text-foreground hover:underline"
						>
							{row.name}
						</Link>
					),
				};
			case "tags":
				return {
					...defined,
					cell: (row) =>
						row.tags.length ? <CustomerTagList tags={row.tags} /> : "—",
				};
			case "primaryContact":
				return {
					...defined,
					cell: (row) =>
						row.primaryContact
							? contactDisplayName(row.primaryContact) || "—"
							: "—",
				};
			case "latestFollowup":
				return {
					...defined,
					cell: (row) => (
						<span className="block truncate">
							{row.latestFollowup?.text || "—"}
						</span>
					),
				};
			case "lastContact":
				return {
					...defined,
					cell: (row) =>
						row.lastContactAt ? (
							<span
								className="text-muted-foreground"
								title={timeTitle(row.lastContactAt)}
								suppressHydrationWarning
							>
								{formatRelativeTime(row.lastContactAt, language)}
							</span>
						) : (
							"—"
						),
				};
			case "previousOwner":
				return { ...defined, cell: (row) => row.previousOwner?.name ?? "—" };
			case "country":
				return {
					...defined,
					sortable: true,
					widthPixels: 160,
					cell: (row) => row.country ?? "—",
				};
			case "source":
				return {
					...defined,
					sortable: true,
					widthPixels: 160,
					cell: (row) =>
						[row.leadSource, ...(row.additionalLeadSources ?? [])]
							.filter(Boolean)
							.join("、") || "—",
				};
			case "releasedAt":
				return {
					...defined,
					sortable: true,
					widthPixels: 160,
					cell: (row) =>
						row.poolEnteredAt ? (
							<span
								className="text-muted-foreground"
								title={timeTitle(row.poolEnteredAt)}
								suppressHydrationWarning
							>
								{formatRelativeTime(row.poolEnteredAt, language)}
							</span>
						) : (
							"—"
						),
				};
			default:
				return defined;
		}
	});
	if (access.pending)
		return (
			<p>
				{zh ? localizeUiText(language, "正在读取权限") : "Loading permissions"}
			</p>
		);
	if (!read)
		return (
			<Alert>
				<AlertDescription>
					{zh
						? localizeUiText(language, "当前角色没有读取全部公海客户的权限")
						: "Your role cannot read all public-pool customers"}
				</AlertDescription>
			</Alert>
		);
	return (
		<CustomerVisualSurface>
			<CustomerWorkspace
				title={zh ? localizeUiText(language, "客群列表") : "Customer segments"}
				allLabel={zh ? localizeUiText(language, "全部") : "All"}
				collapseLabel={
					zh ? localizeUiText(language, "收起客群栏") : "Collapse panel"
				}
				expandLabel={
					zh ? localizeUiText(language, "展开客群栏") : "Expand panel"
				}
				groups={groups}
				onSelect={selectFacet}
				navigation={
					<CustomerSegmentList
						title={
							zh ? localizeUiText(language, "客群列表") : "Customer segments"
						}
						management={null}
						items={[
							{
								id: "all",
								label: zh
									? localizeUiText(language, "全部客户")
									: "All customers",
								active: scope === "all",
								count: scope === "all" ? query.data?.total : undefined,
							},
							{
								id: "followed",
								label: zh ? localizeUiText(language, "我的关注") : "Following",
								active: scope === "followed",
								count: scope === "followed" ? query.data?.total : undefined,
							},
						]}
						onSelect={(id) => {
							if (id === "all" || id === "followed")
								void setView({ scope: id, page: 1 });
						}}
					/>
				}
			>
				{follow.error ? (
					<Alert variant="destructive">
						<AlertDescription>{follow.error.message}</AlertDescription>
					</Alert>
				) : null}
				{filters.error ? (
					<Alert variant="destructive">
						<AlertDescription>
							{filters.error.message}
							<Button
								type="button"
								variant="outline"
								onClick={() => void filters.refetch()}
							>
								{zh
									? localizeUiText(language, "重试筛选选项")
									: "Retry filter options"}
							</Button>
						</AlertDescription>
					</Alert>
				) : null}
				{query.error ? (
					<Alert variant="destructive">
						<AlertDescription>
							{query.error.message}
							<Button
								type="button"
								variant="outline"
								onClick={() => void query.refetch()}
							>
								{zh ? localizeUiText(language, "重试") : "Retry"}
							</Button>
						</AlertDescription>
					</Alert>
				) : null}
				{canEdit && selected.length > 0 ? (
					<div className="flex flex-wrap items-center gap-2">
						<span>
							{zh
								? localizeUiText(language, {
										parts: ["已选 ", " 个客户"],
										values: [selected.length],
									})
								: `${selected.length} customers selected`}
						</span>
						<CustomerCrossPageSelection
							key={selectionKey}
							language={language}
							active={selection.all === true && selection.key === selectionKey}
							available={
								visibleIds.length > 0 &&
								visibleIds.every((id) => selected.includes(id)) &&
								(query.data?.total ?? 0) > visibleIds.length
							}
							disabled={
								query.isFetching ||
								groupPending ||
								selectionLoading?.key === selectionKey
							}
							onCancelAll={() => updateSelection(visibleIds)}
							onSelectAll={async () => {
								const key = selectionKey,
									token = ++request.current;
								setSelectionLoading({ key, token });
								try {
									const result = await queryClient.fetchQuery({
										...trpc.customerPool.selectionIds.queryOptions(listInput),
										staleTime: 0,
									});
									if (
										currentSelectionKey.current === key &&
										request.current === token
									)
										setSelection({ key, ids: result.ids, all: true });
								} catch (error) {
									if (
										currentSelectionKey.current === key &&
										request.current === token
									)
										updateSelection([]);
									throw error;
								} finally {
									setSelectionLoading((pending) =>
										pending?.token === token ? null : pending,
									);
								}
							}}
						/>
						{selected.length > 200 ? (
							<p role="status">
								{localizeUiText(
									language,
									"批量修改每次最多 200 个客户",
									"Bulk changes support up to 200 customers",
								)}
							</p>
						) : null}
						<CustomerGroupMove
							key={selectionKey}
							publicPool
							companyIds={selected}
							disabled={
								query.isFetching ||
								groupPending ||
								selectionLoading?.key === selectionKey ||
								selected.length > 200
							}
							onPendingChange={setGroupPending}
							onComplete={() => updateSelection([])}
						/>
					</div>
				) : null}
				<DataTable
					query={tableQuery}
					columns={columns}
					getRowId={(row) => row.id}
					rows={query.data?.rows ?? []}
					total={query.data?.total ?? 0}
					loading={query.isFetching}
					density="customer"
					layout="content"
					toolbar="compact"
					surface="plain"
					pagination="pages"
					pageSizes={customerPoolPageSizes}
					facets={facets}
					selection={
						canEdit
							? {
									ids: selected,
									onChange: (ids) => updateSelection(ids),
									disabled: query.isFetching || groupPending,
									label: zh
										? localizeUiText(language, "选择客户")
										: "Select customer",
									allLabel: zh
										? localizeUiText(language, "选择本页客户")
										: "Select this page",
								}
							: undefined
					}
					rowActions={
						read
							? {
									label: zh ? localizeUiText(language, "关注") : "Follow",
									render: (row) => (
										<CustomerFollowToggle
											followed={row.followed}
											persistent
											disabled={follow.isPending || query.isFetching}
											aria-label={
												row.followed
													? zh
														? localizeUiText(language, "取消关注")
														: "Unfollow"
													: zh
														? localizeUiText(language, "关注")
														: "Follow"
											}
											title={
												row.followed
													? zh
														? localizeUiText(language, "取消关注")
														: "Unfollow"
													: zh
														? localizeUiText(language, "关注")
														: "Follow"
											}
											onClick={() =>
												follow.mutate({
													companyId: row.id,
													followed: !row.followed,
												})
											}
										/>
									),
								}
							: undefined
					}
					columnVisibility={{
						hidden: hiddenColumns,
						onToggle: (id, visible) => {
							storePreference((current) => {
								const hidden = new Set(
									urlHidden ?? current.hiddenColumns ?? [],
								);
								if (visible) hidden.delete(id);
								else hidden.add(id);
								return { hiddenColumns: [...hidden] };
							});
						},
						onHiddenChange: (hidden) => {
							storePreference({ hiddenColumns: hidden });
						},
					}}
					columnOrder={{
						ids: poolOrder,
						labels: columnLabels.order,
						onMove: (id, offset) => {
							storePreference((current) => ({
								columnOrder: moveColumnOrder(
									poolColumns.map((column) => column.id),
									current.columnOrder,
									id,
									offset,
								),
							}));
						},
						onChange: (columnOrder) => {
							storePreference({ columnOrder });
						},
					}}
					settings={
						<div className="flex w-56 flex-col gap-3">
							<p className="font-semibold text-sm">
								{zh ? localizeUiText(language, "显示设置") : "Display settings"}
							</p>
							<ColumnVisibilityControl
								onToggle={(id, visible) => {
									storePreference((current) => {
										const hidden = new Set(
											urlHidden ?? current.hiddenColumns ?? [],
										);
										if (visible) hidden.delete(id);
										else hidden.add(id);
										return { hiddenColumns: [...hidden] };
									});
								}}
								disabled={!preference.data}
								columns={poolColumns}
								hidden={hiddenColumns}
								label={columnLabels.visibility}
								onChange={(hiddenColumns) => {
									storePreference({ hiddenColumns });
								}}
							/>
							<ColumnOrderControl
								onMove={(id, offset) => {
									storePreference((current) => ({
										columnOrder: moveColumnOrder(
											poolColumns.map((column) => column.id),
											current.columnOrder,
											id,
											offset,
										),
									}));
								}}
								disabled={!preference.data}
								columns={poolColumns}
								order={poolOrder}
								labels={columnLabels.order}
								onChange={(columnOrder) => {
									storePreference({ columnOrder });
								}}
							/>
						</div>
					}
					viewLabel={
						scope === "followed"
							? zh
								? localizeUiText(language, "我的关注")
								: "Following"
							: zh
								? localizeUiText(language, "全部客户")
								: "All customers"
					}
					labels={{
						all: zh ? localizeUiText(language, "全部") : "All",
						filters: zh ? localizeUiText(language, "筛选") : "Filters",
						settings: zh
							? localizeUiText(language, "列设置")
							: "Column settings",
						clearFilters: zh
							? localizeUiText(language, "清除筛选")
							: "Clear filters",
						applyFilters: zh ? localizeUiText(language, "应用") : "Apply",
						close: zh ? localizeUiText(language, "关闭") : "Close",
						totalSummary: (total) =>
							zh
								? localizeUiText(language, {
										parts: ["", " 个客户"],
										values: [total],
									})
								: `${total} customers`,
						pagination: paginationLabels,
					}}
					search={
						<PoolSearch
							key="pool-search"
							q={q}
							label={
								zh
									? localizeUiText(language, "搜索公海客户")
									: "Search public-pool customers"
							}
							pending={query.isFetching}
							onSearch={(value) => void setView({ q: value, page: 1 })}
						/>
					}
					empty={
						<ListEmpty
							title={
								zh
									? localizeUiText(language, "暂无公海客户")
									: "No public-pool customers"
							}
						/>
					}
				/>
			</CustomerWorkspace>
		</CustomerVisualSurface>
	);
}

function PoolSearch({
	q,
	label,
	pending,
	onSearch,
}: {
	q: string;
	label: string;
	pending: boolean;
	onSearch: (value: string) => void;
}) {
	const [draft, setDraft] = useState(q);
	useEffect(() => setDraft(q), [q]);
	return (
		<form
			className="w-full min-w-0 sm:w-72"
			onSubmit={(event) => {
				event.preventDefault();
				if (!pending) onSearch(draft.trim());
			}}
		>
			<InputGroup>
				<InputGroupAddon>
					<Search />
				</InputGroupAddon>
				<InputGroupInput
					aria-label={label}
					placeholder={label}
					value={draft}
					maxLength={50}
					autoComplete="off"
					onChange={(event) => setDraft(event.target.value)}
				/>
			</InputGroup>
		</form>
	);
}

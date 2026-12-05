"use client";

import { contactDisplayName } from "@crm/db/contact-display-name";
import {
	CUSTOMER_CONTINENT_LABELS,
	CUSTOMER_CONTINENTS,
	isCustomerContinent,
} from "@crm/db/customer-continents";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { moveColumnOrder } from "@crm/ui/components/column-order-control";
import { CustomerVisualSurface } from "@crm/ui/components/customer-approved";
import { CustomerCrossPageSelection } from "@crm/ui/components/customer-cross-page-selection";
import {
	CustomerFilterAdvanced,
	type CustomerFilterField,
} from "@crm/ui/components/customer-filter-advanced";
import { CustomerLatestActivityCell } from "@crm/ui/components/customer-latest-activity";
import {
	CustomerListHeader,
	CustomerListMore,
} from "@crm/ui/components/customer-list-toolbar";
import {
	CustomerMonitorNavigation,
	CustomerSidebarLink,
	CustomerSidebarTabs,
} from "@crm/ui/components/customer-monitor-sidebar";
import { CustomerSegmentList } from "@crm/ui/components/customer-segment-list";
import { EmptyCellValue } from "@crm/ui/components/empty-cell";
import { Tabs, TabsList, TabsTrigger } from "@crm/ui/components/tabs";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
	parseAsArrayOf,
	parseAsBoolean,
	parseAsInteger,
	parseAsString,
	parseAsStringLiteral,
	useQueryState,
	useQueryStates,
} from "nuqs";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { CustomerBulkFields } from "@/components/crm/customer-bulk-fields";
import { CustomerBulkFollowUp } from "@/components/crm/customer-bulk-follow-up";
import { CustomerBulkTags } from "@/components/crm/customer-bulk-tags";
import {
	type CustomerExportColumn,
	CustomerExportOptions,
} from "@/components/crm/customer-export-options";
import {
	CustomerBusinessTypeEditor,
	CustomerStageEditor,
	CustomerTypeEditor,
} from "@/components/crm/customer-field-editors";
import { CustomerFilteredExport } from "@/components/crm/customer-filtered-export";
import { CustomerFollowButton } from "@/components/crm/customer-follow-button";
import { CustomerFollowUpMentions } from "@/components/crm/customer-follow-up-mentions";
import { CustomerFollowersEditor } from "@/components/crm/customer-followers-editor";
import { CustomerGroupEditor } from "@/components/crm/customer-group-editor";
import { CustomerGroupMove } from "@/components/crm/customer-group-move";
import { CustomerOwnerTransfer } from "@/components/crm/customer-owner-transfer";
import { CustomerRowActions } from "@/components/crm/customer-row-actions";
import { CustomerStarEditor } from "@/components/crm/customer-star-editor";
import { CustomerTagEditor } from "@/components/crm/customer-tag-editor";
import { CustomerWorkspace } from "@/components/crm/customer-workspace";
import { DealStageIndicator } from "@/components/crm/deal-stage";
import {
	ENRICHMENT_FACET_OPTIONS,
	ENRICHMENT_POLL_MS,
	EnrichmentIndicator,
	enrichmentLabel,
	isEnriching,
} from "@/components/crm/enrichment-status";
import { PrimaryContactNameCell } from "@/components/crm/primary-contact-name-cell";
import { usePrefetchRecord } from "@/components/crm/record-sheet/record-prefetch";
import { useOpenRecord } from "@/components/crm/record-sheet/record-stack";
import { ListSearch } from "@/components/data-table/list-search";
import {
	LocalizedDataTable as DataTable,
	type DataTableColumn,
	type DataTableFacet,
} from "@/components/data-table/localized-data-table";
import { useTableQuery } from "@/components/data-table/use-table-query";
import {
	clearCustomerExportRequest,
	prepareCustomerExportRequest,
} from "@/lib/customer-export-request";
import {
	customerFilterApiCriteria,
	customerFilterConditionCount,
	parseCustomerFilterCriteria,
	serializeCustomerFilterCriteria,
} from "@/lib/customer-filter-criteria";
import type {
	CustomerListPreference,
	CustomerListPreferencePatch,
} from "@/lib/customer-list-preference-queue";
import { customerView, monitorLabels } from "@/lib/customer-monitor-views";
import {
	customerSelectionIds,
	customerSelectionKey,
} from "@/lib/customer-selection";
import { type TranslationKey, useLanguage } from "@/lib/i18n";
import { formatRelativeTime, type Language } from "@/lib/i18n-core";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { useColumnControlLabels } from "@/lib/use-column-control-labels";
import { useCustomerFields } from "@/lib/use-customer-fields";
import { useCustomerListPreference } from "@/lib/use-customer-list-preference";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { companiesSearchParams } from "./companies-search-params";
import {
	CustomerMonitorEvidence,
	CustomerMonitorStatus,
} from "./customer-monitor";
import { CustomerMonitorActions } from "./customer-monitor-actions";
import { CustomerSegments } from "./customer-segments";

type CompanyRow = RouterOutputs["companies"]["list"]["rows"][number];

const CUSTOMER_TYPE_KEYS = {
	LEAD: "company.type.lead",
	BUYER: "company.type.buyer",
	DISTRIBUTOR: "company.type.distributor",
	AGENT: "company.type.agent",
	CUSTOMER: "company.type.customer",
} as const satisfies Record<string, TranslationKey>;

import { CountryNameFlag } from "@crm/ui/components/country-flag";
import { customerLocalTime } from "@crm/ui/lib/customer-local-time";

const DIMENSIONS = [
	"group",
	"contactWindow",
	"customerStage",
	"continent",
] as const;

const makeCustomColumns = (
	definitions: Array<{ id: string; name: string }>,
	values: Record<string, Record<string, string | number | null>>,
): DataTableColumn<CompanyRow>[] =>
	definitions.map((definition) => ({
		id: `custom_${definition.id}`,
		header: definition.name,
		defaultHidden: definition.name !== "创建人",
		width: "w-[140px]",
		cell: (row) => {
			const value = values[row.id]?.[definition.id];
			return value === null || value === undefined || value === "" ? (
				<EmptyCellValue />
			) : (
				String(value)
			);
		},
	}));

const makeColumns = (
	t: (key: TranslationKey) => string,
	language: Language,
	workspaceUrl: (path: string) => string,
	permissions: {
		editContactName: boolean;
		contactNameRequired: boolean;
		composeMail: boolean;
	},
): DataTableColumn<CompanyRow>[] => [
	{
		id: "followed",
		pinned: "left",
		widthPixels: 32,
		cellClassName: "px-0",
		header: "",
		label: language !== "en" ? localizeUiText(language, "关注") : "Follow",
		cell: (row) => (
			<CustomerFollowButton icon id={row.id} followed={row.followed} />
		),
	},
	{
		id: "name",
		emphasis: true,
		header: localizeUiText(language, "公司名称", "Company name"),
		sortable: true,
		hideable: false,
		pinned: "left",
		widthPixels: 160,
		cell: (row) => (
			<Link
				href={workspaceUrl(`/companies/${encodeURIComponent(row.id)}`)}
				prefetch={false}
				target="_blank"
				rel="noopener"
				className="truncate hover:underline"
				onClick={(event) => event.stopPropagation()}
				onKeyDown={(event) => event.stopPropagation()}
			>
				{row.name}
			</Link>
		),
	},
	{
		id: "customerStarRating",
		header:
			language !== "en"
				? localizeUiText(language, "客户星级")
				: "Customer rating",
		cell: (row) => (
			<CustomerStarEditor compact id={row.id} value={row.customerStarRating} />
		),
	},
	{
		id: "domain",
		header: t("company.domain"),
		sortable: true,
		hideBelow: "md",
		defaultHidden: true,
		cell: (row) =>
			row.domain ? (
				<span className="truncate text-muted-foreground">{row.domain}</span>
			) : (
				<EmptyCellValue />
			),
	},
	{
		id: "primaryContact",
		header:
			language !== "en"
				? localizeUiText(language, "主要联系人")
				: "Primary contact",
		hideBelow: "md",
		cell: (row) =>
			row.primaryContact ? (
				<PrimaryContactNameCell
					key={row.primaryContact.id}
					contactId={row.primaryContact.id}
					name={contactDisplayName(row.primaryContact)}
					editable={permissions.editContactName}
					required={permissions.contactNameRequired}
				/>
			) : (
				<EmptyCellValue />
			),
	},
	{
		id: "primaryContactEmail",
		header: t("contact.email"),
		hideBelow: "lg",
		cell: (row) => {
			const contact = row.primaryContact;
			if (!contact?.email) return <EmptyCellValue />;
			if (!permissions.composeMail) return <span>{contact.email}</span>;
			return (
				<Link
					href={workspaceUrl(
						`/mail/compose?contactId=${encodeURIComponent(contact.id)}`,
					)}
					prefetch={false}
					target="_blank"
					rel="noopener"
					className="text-primary hover:underline"
					onClick={(event) => event.stopPropagation()}
					onKeyDown={(event) => event.stopPropagation()}
				>
					{contact.email}
				</Link>
			);
		},
	},
	{
		id: "latestActivity",
		header: localizeUiText(language, "最近动态", "Latest activity"),
		widthPixels: 160,
		cell: (row) => {
			const activity = row.latestActivity;
			if (!activity) return <EmptyCellValue />;
			const labels = {
				"mail-in": localizeUiText(language, "收到邮件", "Received email"),
				"mail-out": localizeUiText(language, "发送邮件", "Sent email"),
				note: localizeUiText(language, "跟进记录", "Follow-up"),
				meeting: localizeUiText(language, "日程", "Meeting"),
				task: localizeUiText(language, "任务", "Task"),
				other: localizeUiText(language, "其它", "Other"),
			};
			return (
				<CustomerLatestActivityCell
					kind={activity.kind}
					text={
						activity.text || localizeUiText(language, "无内容", "No content")
					}
					label={labels[activity.kind]}
				/>
			);
		},
	},
	{
		id: "leadSource",
		header: t("company.leadSource"),
		defaultHidden: true,
		cell: (row) =>
			row.leadSource ? (
				<span>
					{[row.leadSource, ...(row.additionalLeadSources ?? [])].join("、")}
				</span>
			) : (
				<EmptyCellValue />
			),
	},
	{
		id: "groups",
		header:
			language !== "en"
				? localizeUiText(language, "客户分组")
				: "Customer groups",
		hideBelow: "lg",
		cell: (row) => (
			<CustomerGroupEditor
				variant="cell"
				companyId={row.id}
				groups={row.groups}
			/>
		),
	},
	{
		id: "tags",
		header:
			language !== "en"
				? localizeUiText(language, "客户标签")
				: "Customer tags",
		defaultHidden: true,
		cell: (row) => (
			<CustomerTagEditor companyId={row.id} tags={row.tags} display="cell" />
		),
	},
	{
		id: "customerType",
		header:
			language !== "en"
				? localizeUiText(language, "客户分类")
				: "Classification",
		hideBelow: "lg",
		cell: (row) => (
			<CustomerTypeEditor companyId={row.id} value={row.customerType} />
		),
	},
	{
		id: "businessType",
		header:
			language !== "en"
				? localizeUiText(language, "客户类型")
				: "Business type",
		defaultHidden: true,
		cell: (row) => (
			<CustomerBusinessTypeEditor companyId={row.id} value={row.businessType} />
		),
	},
	{
		id: "customerStage",
		header:
			language !== "en"
				? localizeUiText(language, "客户阶段")
				: "Customer stage",
		defaultHidden: true,
		cell: (row) => (
			<CustomerStageEditor companyId={row.id} value={row.customerStage} />
		),
	},
	{
		id: "openStages",
		header:
			language !== "en"
				? localizeUiText(language, "进行中阶段")
				: "Open stages",
		hideBelow: "lg",
		cell: (row) =>
			row.openStages.length ? (
				<span className="flex flex-wrap gap-1">
					{row.openStages.map((stage) => (
						<DealStageIndicator key={stage} stage={stage} />
					))}
				</span>
			) : (
				<EmptyCellValue />
			),
	},
	{
		id: "productInterest",
		header: t("company.productInterest"),
		defaultHidden: true,
		hideBelow: "lg",
		cell: (row) =>
			row.productInterest ? (
				<span className="truncate">{row.productInterest}</span>
			) : (
				<EmptyCellValue />
			),
	},
	{
		id: "owner",
		header: localizeUiText(language, "跟进人", "Followers"),
		sortable: true,
		hideBelow: "md",
		cell: (row) => (
			<CustomerFollowersEditor
				companyId={row.id}
				owner={row.owner}
				followers={row.followers}
				isLead={row.customerType === "LEAD"}
			/>
		),
	},
	{
		id: "contacts",
		header: t("company.contacts"),
		sortable: true,
		align: "right",
		hideBelow: "lg",
		cell: (row) => <span className="tabular-nums">{row.contactCount}</span>,
	},
	{
		id: "createdAt",
		header: t("company.created"),
		label: t("company.createdDate"),
		sortable: true,
		align: "right",
		defaultHidden: true,
		cell: (row) => (
			<span className="text-muted-foreground" suppressHydrationWarning>
				{formatRelativeTime(row.createdAt, language)}
			</span>
		),
	},
	{
		id: "lastContactAt",
		header:
			language !== "en"
				? localizeUiText(language, "最近联系时间")
				: "Last contact",
		hideBelow: "sm",
		cell: (row) =>
			row.lastContactAt ? (
				<span
					className="text-muted-foreground"
					suppressHydrationWarning
					title={
						language !== "en"
							? localizeUiText(language, "已记录的邮件、通话或会议时间")
							: "Recorded email, call or meeting time"
					}
				>
					{formatRelativeTime(row.lastContactAt, language)}
				</span>
			) : (
				<EmptyCellValue />
			),
	},
	{
		id: "lastActivity",
		header: t("company.lastActivity"),
		sortable: true,
		align: "right",
		hideBelow: "sm",
		defaultHidden: true,
		cell: (row) => (
			<span className="text-muted-foreground" suppressHydrationWarning>
				{formatRelativeTime(row.lastActivityAt, language)}
			</span>
		),
	},
	{
		id: "enrichment",
		header: t("company.enrichment"),
		label: t("company.enrichmentStatus"),
		defaultHidden: true,
		cell: (row) => (
			<EnrichmentIndicator status={row.enrichmentStatus} queued={row.queued} />
		),
	},
];

export function CompaniesTable({
	headerActions,
}: {
	headerActions?: React.ReactNode;
}) {
	const { language, t } = useLanguage();
	const columnLabels = useColumnControlLabels();
	const openRecord = useOpenRecord();
	const trpc = useTRPC();
	const prefetchRecord = usePrefetchRecord();
	const { query, input } = useTableQuery(companiesSearchParams);
	const [rowHeight, setRowHeight] = useQueryState(
		"rowHeight",
		parseAsStringLiteral(["compact", "loose"]).withDefault("compact"),
	);
	const [columnWidth, setColumnWidth] = useQueryState(
		"columnWidth",
		parseAsStringLiteral(["compact", "loose"]).withDefault("loose"),
	);
	const [striped, setStriped] = useQueryState(
		"striped",
		parseAsBoolean.withDefault(false),
	);
	const [bordered, setBordered] = useQueryState(
		"bordered",
		parseAsBoolean.withDefault(false),
	);
	const view = customerView(input.view ?? "all");
	const [sidebarMode, setSidebarMode] = useState(
		view !== "all" && view !== "poolSoon" ? "ai" : "regular",
	);
	const [, setCustomerState] = useQueryStates(companiesSearchParams.parsers);
	const client = useQueryClient();
	const access = useAccess();
	const selectionKey = customerSelectionKey({
		...input,
		permission: access.permission,
	});
	const currentSelectionKey = useRef(selectionKey);
	currentSelectionKey.current = selectionKey;
	const [selection, setSelection] = useState<{
		key: string;
		ids: string[];
		all?: boolean;
	} | null>(null);
	const [bulkError, setBulkError] = useState<string | null>(null);
	const [selectionLoading, setSelectionLoading] = useState<string | null>(null);
	const directBulkLock = useRef(false);
	const workspaceUrl = useWorkspaceUrl();
	const [queuedExportId, setQueuedExportId] = useState<string | null>(null);
	const [directBulkPending, setDirectBulkPending] = useState(false);
	const [tagsPending, setTagsPending] = useState(false);
	const [fieldsPending, setFieldsPending] = useState(false);
	const [followUpPending, setFollowUpPending] = useState(false);
	const [ownershipPending, setOwnershipPending] = useState(false);
	const [groupsPending, setGroupsPending] = useState(false);
	const follows = useMutation(trpc.companies.setFollows.mutationOptions());
	const applyPreference = useMutation(
		trpc.companies.saveListPreference.mutationOptions(),
	);
	const businessTypes = useQuery({
		...trpc.customerSettings.businessTypeOptions.queryOptions(),
		enabled: !access.pending && access.can("company", "read"),
	});

	const customerStages = useQuery({
		...trpc.customerSettings.stageOptions.queryOptions(),
		enabled: !access.pending && access.can("company", "read"),
	});
	const exportSelected = useMutation(
		trpc.companies.exportSelected.mutationOptions(),
	);
	const startExportJob = useMutation(
		trpc.customerExportJobs.start.mutationOptions(),
	);
	const exportCapabilities = useQuery({
		...trpc.customerExportJobs.capabilities.queryOptions(),
		enabled:
			!access.pending &&
			access.can("company", "read") &&
			access.can("company", "export"),
		refetchInterval: 15000,
	});
	if (selection && selection.key !== selectionKey) setSelection(null);

	const listScope =
		input.scope === "mine"
			? "mine"
			: input.scope === "followed"
				? "followed"
				: "all";
	const dimension =
		view === "all" && input.segment === "all"
			? (DIMENSIONS.find((id) => id === input.dimension) ??
				DIMENSIONS.find((id) => input[id] !== "all"))
			: undefined;
	const listView =
		input.view && input.view !== "all"
			? `monitor:${customerView(input.view)}:${listScope === "mine" ? "mine" : "all"}`
			: input.segment && input.segment !== "all"
				? `segment:${input.segment}`
				: dimension
					? `dimension:${dimension}`
					: `scope:${listScope}`;
	const segments = useQuery({
		...trpc.companies.segments.queryOptions(),
		enabled: !access.pending && access.can("company", "read"),
	});
	const selectView = (id: string) =>
		void setCustomerState({
			...Object.fromEntries(
				(companiesSearchParams.config.facetIds ?? []).map((key) => [
					key,
					"all",
				]),
			),
			scope: input.scope === "mine" ? "mine" : "all",
			view: id,
			q: "",
			page: 1,
		});
	const selectDimension = (id: string, value?: string) => {
		if (!DIMENSIONS.some((key) => key === id)) return;
		void setCustomerState({
			...Object.fromEntries(DIMENSIONS.map((key) => [key, "all"])),
			[id]: value ?? input[id as (typeof DIMENSIONS)[number]],
			dimension: id,
			view: "all",
			segment: "all",
			scope: input.scope === "mine" ? "mine" : "all",
			page: 1,
		});
	};
	const listPreference = useCustomerListPreference(
		listView,
		!access.pending && access.can("company", "read"),
	);
	const [{ sort: urlSort, dir: urlDir, hide: urlHidden }, setListUrl] =
		useQueryStates({
			sort: parseAsString,
			dir: parseAsString,
			hide: parseAsArrayOf(parseAsString),
			page: parseAsInteger.withDefault(1),
		});
	const savedList = listPreference.data;
	const listSort =
		urlSort ??
		savedList?.sort ??
		(listView === "scope:followed" ? "" : input.sort);
	const listDir: "asc" | "desc" =
		urlDir === "asc" || urlDir === "desc"
			? urlDir
			: (savedList?.dir ?? (input.dir === "asc" ? "asc" : "desc"));
	const storeList = (
		next:
			| CustomerListPreferencePatch
			| ((current: CustomerListPreference) => CustomerListPreferencePatch),
	) => {
		if (!savedList) return false;
		let change: CustomerListPreferencePatch = {};
		const stored = listPreference.store((current) => {
			change = typeof next === "function" ? next(current) : next;
			return {
				hiddenColumns:
					urlHidden ??
					current.hiddenColumns ??
					visibleColumns
						.filter((column) => column.defaultHidden)
						.map((column) => column.id),
				columnOrder: current.columnOrder,
				sort: urlSort ?? current.sort ?? input.sort,
				dir:
					urlDir === "asc" || urlDir === "desc"
						? urlDir
						: (current.dir ?? input.dir),
				...change,
			};
		});
		if (!stored) return false;
		void setListUrl({
			...(change.hiddenColumns ? { hide: null } : {}),
			...(change.sort || change.dir ? { sort: null, dir: null, page: 1 } : {}),
		});
		return true;
	};
	const applyColumnsToOtherViews = async (
		hiddenColumns: string[],
		columnOrder: string[],
	) => {
		if (!savedList) return;
		try {
			const result = await applyPreference.mutateAsync({
				view: savedList.view,
				hiddenColumns,
				columnOrder,
				sort: savedList.sort,
				dir: savedList.dir,
				version: savedList.version,
				applyToOtherViews: true,
			});
			await client.invalidateQueries({
				queryKey: trpc.companies.listPreference.queryKey(),
			});
			const applied = Array.isArray(result?.appliedViews)
				? result.appliedViews.length
				: 0;
			toast.success(
				localizeUiText(
					language,
					{ parts: ["已应用到 ", " 个客群"], values: [applied] },
					`Applied to ${applied} customer views`,
				),
			);
		} catch (failure) {
			toast.error(failure instanceof Error ? failure.message : String(failure));
		}
	};
	const tableQuery = savedList
		? {
				...query,
				sort: listSort,
				dir: listDir,
				toggleSort: (id: string) => {
					if (
						!storeList(
							listSort === id
								? { sort: id, dir: listDir === "asc" ? "desc" : "asc" }
								: { sort: id, dir: companiesSearchParams.config.defaultDir },
						)
					)
						query.toggleSort(id);
				},
				setSort: (id: string) => {
					if (!storeList({ sort: id })) query.setSort(id);
				},
				setDir: (dir: "asc" | "desc") => {
					if (!storeList({ dir })) query.setDir(dir);
				},
			}
		: query;

	const advancedCriteria = parseCustomerFilterCriteria(input.criteria);
	const listInput = {
		...input,
		view,
		sort: listSort,
		dir: listDir,
		continent: isCustomerContinent(input.continent)
			? input.continent
			: ("all" as const),
		contactWindow: ([
			"last7days",
			"last14days",
			"last30days",
			"last90days",
		].includes(input.contactWindow)
			? input.contactWindow
			: "all") as
			| "all"
			| "last7days"
			| "last14days"
			| "last30days"
			| "last90days",
		name: input.name === "all" ? "" : input.name,
		email: input.email === "all" ? "" : input.email,
		following: (input.following === "true" || input.following === "false"
			? input.following
			: "all") as "all" | "true" | "false",
		criteria: customerFilterApiCriteria(advancedCriteria),
		scope:
			input.scope === "mine"
				? ("mine" as const)
				: input.scope === "followed"
					? ("followed" as const)
					: ("all" as const),
	};
	const companies = useQuery({
		...trpc.companies.list.queryOptions(listInput),
		refetchInterval: (query) =>
			query.state.data?.rows.some((row) =>
				isEnriching(row.enrichmentStatus, row.queued),
			)
				? ENRICHMENT_POLL_MS
				: false,
	});
	const users = useQuery(trpc.users.list.queryOptions());
	const auxiliaryReady =
		!companies.isPending && !access.pending && access.can("company", "read");
	const segmentCounts = useQuery({
		...trpc.companies.segmentCounts.queryOptions({
			scope: input.scope === "mine" ? "mine" : "all",
		}),
		enabled: auxiliaryReady,
		staleTime: 30_000,
	});
	const poolForecast = useQuery({
		...trpc.companies.poolForecast.queryOptions({
			scope: input.scope === "mine" ? "mine" : "all",
		}),
		enabled: auxiliaryReady,
		staleTime: 60_000,
	});
	const monitoring = useQuery({
		...trpc.companies.monitorStatus.queryOptions({
			scope: input.scope === "mine" ? "mine" : "all",
		}),
		enabled: auxiliaryReady,
		refetchInterval: (query) =>
			["RUNNING", "QUEUED"].includes(query.state.data?.latest?.status ?? "")
				? 5000
				: false,
	});
	const monitorItems = (
		["FOLLOW_UP", "NEGOTIATING", "PROFILE_CHANGED", "DORMANT"] as const
	).map((id) => ({
		id,
		label: localizeUiText(language, ...monitorLabels[id]),
		count:
			monitoring.isSuccess &&
			monitoring.data.checkedAt &&
			!monitoring.data.stale
				? new Set(
						monitoring.data.signals
							.filter((row) => row.category === id)
							.map((row) => row.companyId),
					).size
				: undefined,
		children: (id === "FOLLOW_UP"
			? ["QUOTE"]
			: id === "NEGOTIATING"
				? ["BLOCKED"]
				: id === "DORMANT"
					? ["HIGH", "MEDIUM", "LOW", "NONE"]
					: []
		).map((child) => ({
			id: child,
			label: localizeUiText(language, ...monitorLabels[customerView(child)]),
			count:
				monitoring.isSuccess &&
				monitoring.data.checkedAt &&
				!monitoring.data.stale
					? new Set(
							monitoring.data.signals
								.filter((row) => row.subgroup === child)
								.map((row) => row.companyId),
						).size
					: undefined,
		})),
	}));
	const monitorSignal = (companyId: string) =>
		monitoring.isSuccess
			? monitoring.data.signals.find(
					(row) =>
						row.companyId === companyId &&
						(row.category === view || row.subgroup === view),
				)
			: undefined;
	const sidebarCustomers = useQuery({
		...trpc.companies.list.queryOptions({
			scope: input.scope === "mine" ? "mine" : "all",
			pageSize: 1,
		}),
		enabled: auxiliaryReady,
		staleTime: 30_000,
	});
	const sidebarFollows = useQuery({
		...trpc.companies.list.queryOptions({ scope: "followed", pageSize: 1 }),
		enabled: auxiliaryReady,
		staleTime: 30_000,
	});
	const groups = useQuery(trpc.customerSettings.groupOptions.queryOptions());
	const tags = useQuery(trpc.customerSettings.tagOptions.queryOptions());

	const facetCounts = companies.data?.facetCounts;
	const selectedIds = access.can("company", "read")
		? customerSelectionIds(selection, selectionKey)
		: [];
	const pageIds = companies.data?.rows.map((row) => row.id) ?? [];
	const fieldDefinitions = useQuery(
		trpc.customerFields.list.queryOptions({ page: 1, pageSize: 200, q: "" }),
	);
	const customFields = (fieldDefinitions.data?.rows ?? []).filter(
		(row) => row.visible,
	);
	const pageFieldValues = useQuery(
		trpc.customerFields.grid.queryOptions(
			{ target: "COMPANY", ids: pageIds.length > 0 ? pageIds : ["none"] },
			{ enabled: customFields.length > 0 && pageIds.length > 0 },
		),
	);
	const creatorField = customFields.find((field) => field.name === "创建人");
	const scoreField = customFields.find(
		(field) => field.name === "小满·客户评分",
	);
	const dimensionOrder =
		dimension === "continent"
			? ["name", "tags", "primaryContact", "country", "timezone"]
			: dimension === "customerStage"
				? ["name", "tags", "primaryContact", "customerStage", "latestActivity"]
				: dimension
					? [
							"name",
							"tags",
							"primaryContact",
							"latestActivity",
							"lastContactAt",
						]
					: null;
	const defaultOrder =
		view === "poolSoon"
			? [
					"name",
					"primaryContact",
					"poolDueAt",
					"lastContactAt",
					"lastActivity",
					"customerStage",
					"country",
				]
			: view !== "all"
				? [
						"name",
						"monitorPriority",
						"monitorSummary",
						"monitorDueAt",
						"monitorAction",
						"domain",
						"lastContactAt",
						"customerStage",
						"tags",
						"monitorOperations",
						"monitorEvidence",
					]
				: (dimensionOrder ?? [
						"followed",
						"name",
						"primaryContact",
						"primaryContactEmail",
						"latestActivity",
						"groups",
						"owner",
						"customerStarRating",
						"customerStage",
						"tags",
						...(scoreField ? ["score"] : []),
						"lastContactAt",
						"createdAt",
						...(creatorField ? [`custom_${creatorField.id}`] : []),
					]);
	const fieldPolicy = useCustomerFields("company");
	const rawColumns = makeColumns(t, language, workspaceUrl, {
		editContactName:
			access.can("contact", "update") &&
			fieldPolicy.can("contact.nickname", "update"),
		contactNameRequired: fieldPolicy.required("contact.nickname"),
		composeMail: access.can("mail", "create"),
	});
	if (view === "poolSoon")
		rawColumns.splice(2, 0, {
			id: "poolDueAt",
			header: localizeUiText(
				language,
				"下次移入公海日期",
				"Next public-pool date",
			),
			cell: (row) =>
				row.poolDueAt ? (
					<span title={new Date(row.poolDueAt).toLocaleString()}>
						{localizeUiText(
							language,
							`${Math.max(0, Math.round((Date.parse(row.poolDueAt) - Date.now()) / 86_400_000))}天后`,
							`In ${Math.max(0, Math.round((Date.parse(row.poolDueAt) - Date.now()) / 86_400_000))} days`,
						)}
					</span>
				) : (
					<EmptyCellValue />
				),
		});
	rawColumns.push(
		{
			id: "country",
			header: localizeUiText(language, "国家地区", "Country / region"),
			defaultHidden: true,
			cell: (row) =>
				row.country?.trim() ? (
					<CountryNameFlag value={row.country} />
				) : (
					<EmptyCellValue />
				),
		},
		{
			id: "timezone",
			header: localizeUiText(language, "时区", "Time zone"),
			defaultHidden: true,
			cell: (row) => {
				const time = customerLocalTime(row.timezone);
				return time ? (
					<span suppressHydrationWarning>{time}</span>
				) : (
					<EmptyCellValue />
				);
			},
		},
	);
	if (scoreField)
		rawColumns.push({
			id: "score",
			header: (
				<span
					title={localizeUiText(
						language,
						"原站迁移时的评分，不会自动更新",
						"Score at migration; does not update automatically",
					)}
				>
					{localizeUiText(language, "评分", "Score")}
				</span>
			),
			label: localizeUiText(language, "评分", "Score"),
			cell: (row) => {
				const value = pageFieldValues.data?.values[row.id]?.[scoreField.id];
				return value !== null &&
					value !== undefined &&
					String(value).trim() !== "" &&
					Number.isFinite(Number(value)) ? (
					Number(value)
				) : (
					<EmptyCellValue />
				);
			},
		});
	rawColumns.push(
		...makeCustomColumns(customFields, pageFieldValues.data?.values ?? {}),
	);
	if (view === "poolSoon") {
		for (const column of rawColumns)
			column.defaultHidden = !defaultOrder.includes(column.id);
	}
	if (view === "all")
		for (const column of rawColumns)
			column.defaultHidden = !defaultOrder.includes(column.id);
	if (view !== "all" && view !== "poolSoon")
		rawColumns.splice(
			2,
			0,
			{
				id: "monitorPriority",
				header: localizeUiText(
					language,
					["FOLLOW_UP", "QUOTE"].includes(view) ? "重要程度" : "监控分类",
					"Classification",
				),
				defaultHidden: view === "PROFILE_CHANGED",
				cell: (row) => {
					const signal = monitorSignal(row.id);
					if (!signal) return "—";
					const labels =
						signal.subgroup && !["FOLLOW_UP", "QUOTE"].includes(view)
							? monitorLabels[customerView(signal.subgroup)]
							: signal.priority === "URGENT"
								? ["紧急", "Urgent"]
								: ["普通", "Normal"];
					return localizeUiText(language, labels[0] ?? "", labels[1] ?? "");
				},
			},
			{
				id: "monitorDueAt",
				header: localizeUiText(language, "截止时间", "Due date"),
				defaultHidden: !["FOLLOW_UP", "QUOTE"].includes(view),
				cell: (row) =>
					monitorSignal(row.id)?.dueAt
						? new Date(monitorSignal(row.id)?.dueAt ?? "").toLocaleDateString()
						: "—",
			},
			{
				id: "monitorSummary",
				header: localizeUiText(
					language,
					["DORMANT", "HIGH", "MEDIUM", "LOW", "NONE"].includes(view)
						? "分层结果概要"
						: ["NEGOTIATING", "BLOCKED"].includes(view)
							? "谈单卡点"
							: view === "PROFILE_CHANGED"
								? "AI 识别更新信息"
								: "跟进事项",
					"Monitoring summary",
				),
				cell: (row) => (
					<span title={monitorSignal(row.id)?.summary}>
						{monitorSignal(row.id)?.summary ?? "—"}
					</span>
				),
			},
			{
				id: "monitorAction",
				defaultHidden: !["DORMANT", "HIGH", "MEDIUM", "LOW", "NONE"].includes(
					view,
				),
				header: localizeUiText(language, "行动建议", "Suggested action"),
				cell: (row) => (
					<span title={monitorSignal(row.id)?.action}>
						{monitorSignal(row.id)?.action ?? "—"}
					</span>
				),
			},
			{
				id: "monitorOperations",
				header: localizeUiText(language, "操作", "Actions"),
				cell: (row) => {
					const signal = monitorSignal(row.id);
					return signal ? (
						<CustomerMonitorActions
							signal={signal}
							companyName={row.name}
							recipient={
								row.primaryContact
									? {
											email: row.primaryContact.email,
											name: contactDisplayName(row.primaryContact),
										}
									: undefined
							}
						/>
					) : (
						<EmptyCellValue />
					);
				},
			},
			{
				id: "monitorEvidence",
				header: localizeUiText(language, "监控依据", "Evidence"),
				cell: (row) => {
					const signal = monitorSignal(row.id);
					return signal ? (
						<CustomerMonitorEvidence
							signal={signal}
							checkedAt={monitoring.data?.checkedAt}
							modelId={monitoring.data?.modelId}
						/>
					) : (
						<EmptyCellValue />
					);
				},
			},
		);
	if (view !== "all" && view !== "poolSoon") {
		for (const column of rawColumns) {
			if (column.id === "domain") {
				column.header = localizeUiText(language, "公司网址", "Website");
				column.cell = (row) => row.website || row.domain || <EmptyCellValue />;
			}
			if (!column.id.startsWith("monitor"))
				column.defaultHidden = ![
					"name",
					"domain",
					"lastContactAt",
					"customerStage",
					"tags",
				].includes(column.id);
		}
	}
	const visibleColumns = [
		...defaultOrder.flatMap((id) =>
			rawColumns.filter((column) => column.id === id),
		),
		...rawColumns.filter((column) => !defaultOrder.includes(column.id)),
	].filter((column) => fieldPolicy.can(column.id));
	const listHidden =
		urlHidden ??
		savedList?.hiddenColumns ??
		visibleColumns
			.filter((column) => column.defaultHidden)
			.map((column) => column.id);
	const allSelected = selection?.key === selectionKey && selection.all === true;
	const overBatchLimit = selectedIds.length > 200;
	const overExportLimit = selectedIds.length > 1000;
	const bulkPending =
		directBulkPending ||
		selectionLoading === selectionKey ||
		follows.isPending ||
		exportSelected.isPending ||
		startExportJob.isPending ||
		tagsPending ||
		fieldsPending ||
		followUpPending ||
		groupsPending ||
		ownershipPending;
	const setFollows = async (followed: boolean) => {
		if (
			directBulkLock.current ||
			!selectedIds.length ||
			overBatchLimit ||
			bulkPending ||
			companies.isFetching
		)
			return;
		directBulkLock.current = true;
		setDirectBulkPending(true);
		setBulkError(null);
		try {
			await follows.mutateAsync({ ids: selectedIds, followed });
			setSelection((current) =>
				current?.key === selectionKey ? null : current,
			);
			await client.invalidateQueries({ queryKey: trpc.companies.pathKey() });
		} catch (error) {
			setBulkError(error instanceof Error ? error.message : String(error));
		} finally {
			directBulkLock.current = false;
			setDirectBulkPending(false);
		}
	};
	const downloadSelected = async (columns: CustomerExportColumn[]) => {
		if (
			directBulkLock.current ||
			!selectedIds.length ||
			overExportLimit ||
			bulkPending ||
			companies.isFetching ||
			!access.can("company", "export")
		)
			return false;
		directBulkLock.current = true;
		setDirectBulkPending(true);
		setBulkError(null);
		try {
			const result = await exportSelected.mutateAsync({
				ids: selectedIds,
				columns,
				language: language === "en" ? ("en" as const) : ("zh" as const),
			});
			const url = URL.createObjectURL(
				new Blob([result.csv], { type: "text/csv;charset=utf-8" }),
			);
			const link = document.createElement("a");
			link.href = url;
			link.download = result.filename;
			link.click();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
			return true;
		} catch (error) {
			setBulkError(error instanceof Error ? error.message : String(error));
			throw error;
		} finally {
			directBulkLock.current = false;
			setDirectBulkPending(false);
		}
	};

	const queueSelected = async (columns: CustomerExportColumn[]) => {
		if (
			directBulkLock.current ||
			!selectedIds.length ||
			selectedIds.length > 100000 ||
			bulkPending ||
			companies.isFetching ||
			!access.can("company", "export") ||
			!access.permission?.userId
		)
			return false;
		directBulkLock.current = true;
		setDirectBulkPending(true);
		setBulkError(null);
		try {
			const capabilities = await client.fetchQuery({
				...trpc.customerExportJobs.capabilities.queryOptions(),
				staleTime: 0,
			});
			if (!capabilities.processingEnabled)
				throw new Error(
					language !== "en"
						? localizeUiText(language, "后台导出未配置或已暂停，请稍后重试。")
						: "Background exports are unavailable or paused. Retry later.",
				);
			const selection = {
				ids: selectedIds,
				columns,
				language: language === "en" ? ("en" as const) : ("zh" as const),
			};
			const request = await prepareCustomerExportRequest(
				access.permission.userId,
				selection,
			);
			const result = await startExportJob.mutateAsync({
				...selection,
				...request,
			});
			setQueuedExportId(result.id);
			try {
				await clearCustomerExportRequest(
					access.permission.userId,
					selection,
					request.requestId,
				);
				await client.invalidateQueries({
					queryKey: trpc.customerExportJobs.pathKey(),
				});
			} catch {
				setBulkError(
					language !== "en"
						? localizeUiText(
								language,
								"任务已提交，但本地确认更新失败，请到客户导出页查看。",
							)
						: "Task submitted, but local confirmation could not be updated. Check Customer exports.",
				);
			}
			return true;
		} catch (error) {
			setBulkError(error instanceof Error ? error.message : String(error));
			throw error;
		} finally {
			directBulkLock.current = false;
			setDirectBulkPending(false);
		}
	};
	const advancedFilterFields: CustomerFilterField[] = [
		{
			id: "name",
			label:
				language !== "en"
					? localizeUiText(language, "公司名称")
					: "Company name",
			kind: "text",
		},
		{
			id: "email",
			label: language !== "en" ? localizeUiText(language, "邮箱") : "Email",
			kind: "text",
		},
		{
			id: "tag",
			label:
				language !== "en"
					? localizeUiText(language, "客户标签")
					: "Customer tags",
			kind: "tags",
			options: (tags.data ?? []).map((tag) => ({
				value: tag.id,
				label: tag.name,
			})),
		},
		{
			id: "group",
			label:
				language !== "en" ? localizeUiText(language, "客户分组") : "Groups",
			kind: "select",
			options: [
				{
					value: "unassigned",
					label:
						language !== "en"
							? localizeUiText(language, "未分组")
							: "Ungrouped",
				},
				...(groups.data ?? []).map((group) => ({
					value: group.id,
					label: group.name,
				})),
			],
		},
		{
			id: "rating",
			label:
				language !== "en" ? localizeUiText(language, "客户星级") : "Rating",
			kind: "number",
			options: [
				{
					value: "unassigned",
					label:
						language !== "en" ? localizeUiText(language, "未评级") : "Unrated",
				},
				...[5, 4, 3, 2, 1].map((value) => ({
					value: String(value),
					label:
						language !== "en"
							? localizeUiText(language, `${value} 星`)
							: `${value} star${value === 1 ? "" : "s"}`,
				})),
			],
		},
		{
			id: "customerStage",
			label:
				language !== "en"
					? localizeUiText(language, "客户阶段")
					: "Customer stage",
			kind: "select",
			options: [
				{
					value: "unassigned",
					label:
						language !== "en" ? localizeUiText(language, "未设置") : "Not set",
				},
				...(customerStages.data ?? []).map((stage) => ({
					value: stage.id,
					label: stage.name,
				})),
			],
		},
		{
			id: "country",
			label:
				language !== "en"
					? localizeUiText(language, "国家地区")
					: "Country / region",
			kind: "country",
		},
		{
			id: "source",
			label:
				language !== "en" ? localizeUiText(language, "客户来源") : "Source",
			kind: "source",
			options: [
				{ value: "MANUAL", label: language !== "en" ? "手工录入" : "Manual" },
				{ value: "IMPORT", label: language !== "en" ? "导入" : "Import" },
				{ value: "EMAIL", label: language !== "en" ? "邮件" : "Email" },
				{ value: "CALENDAR", label: language !== "en" ? "日历" : "Calendar" },
			],
		},
		{
			id: "lastActivityAt",
			label:
				language !== "en"
					? localizeUiText(language, "最近联系时间")
					: "Last contact",
			kind: "date",
		},
		{
			id: "createdAt",
			label:
				language !== "en" ? localizeUiText(language, "创建时间") : "Created",
			kind: "date",
		},
		{
			id: "poolEnteredAt",
			label:
				language !== "en"
					? localizeUiText(language, "移入公海时间")
					: "Entered the pool",
			kind: "date",
		},
		{
			id: "following",
			label:
				language !== "en"
					? localizeUiText(language, "关注状态")
					: "Follow state",
			kind: "boolean",
		},
	];
	const advancedFilterLabels = {
		logic:
			language !== "en" ? localizeUiText(language, "条件满足逻辑") : "Match",
		allOf:
			language !== "en"
				? localizeUiText(language, "满足全部条件")
				: "All conditions",
		anyOf:
			language !== "en"
				? localizeUiText(language, "满足任一条件")
				: "Any condition",
		select: language !== "en" ? localizeUiText(language, "请选择") : "Choose",
		add:
			language !== "en"
				? localizeUiText(language, "添加条件")
				: "Add condition",
		remove:
			language !== "en"
				? localizeUiText(language, "移除条件")
				: "Remove condition",
		empty:
			language !== "en"
				? localizeUiText(language, "暂无高级条件")
				: "No advanced conditions yet",
		from: language !== "en" ? localizeUiText(language, "开始时间") : "From",
		to: language !== "en" ? localizeUiText(language, "结束时间") : "To",
		value:
			language !== "en" ? localizeUiText(language, "请输入") : "Enter a value",
		none: "—",
		operators: {
			contains:
				language !== "en" ? localizeUiText(language, "包含") : "Contains",
			not_contains:
				language !== "en"
					? localizeUiText(language, "不包含")
					: "Does not contain",
			equals: language !== "en" ? localizeUiText(language, "等于") : "Equals",
			not_equals:
				language !== "en"
					? localizeUiText(language, "不等于")
					: "Does not equal",
			has_any:
				language !== "en"
					? localizeUiText(language, "包含任一标签")
					: "Has any",
			has_all:
				language !== "en"
					? localizeUiText(language, "包含全部标签")
					: "Has all",
			none_of:
				language !== "en"
					? localizeUiText(language, "不包含任何标签")
					: "Has none",
			before: language !== "en" ? localizeUiText(language, "早于") : "Before",
			after: language !== "en" ? localizeUiText(language, "晚于") : "After",
			between: language !== "en" ? localizeUiText(language, "介于") : "Between",
			is_null:
				language !== "en" ? localizeUiText(language, "为空") : "Is empty",
			not_null:
				language !== "en" ? localizeUiText(language, "不为空") : "Is not empty",
			is_true: language !== "en" ? localizeUiText(language, "是") : "Yes",
			is_false: language !== "en" ? localizeUiText(language, "否") : "No",
		},
	};
	const facets: DataTableFacet[] = [
		{
			id: "name",
			label:
				language !== "en"
					? localizeUiText(language, "公司名称")
					: "Company name",
			options: [],
			control: "text",
			placeholder:
				language !== "en" ? localizeUiText(language, "请输入") : "Search",
		},
		{
			id: "email",
			label: language !== "en" ? localizeUiText(language, "邮箱") : "Email",
			options: [],
			control: "text",
			placeholder:
				language !== "en" ? localizeUiText(language, "请输入") : "Search",
		},
		{
			id: "following",
			label:
				language !== "en"
					? localizeUiText(language, "关注状态")
					: "Follow state",
			options: [
				{
					value: "true",
					label:
						language !== "en"
							? localizeUiText(language, "已关注")
							: "Following",
				},
				{
					value: "false",
					label:
						language !== "en"
							? localizeUiText(language, "未关注")
							: "Not following",
				},
			],
		},
		{
			id: "contactWindow",
			label:
				language !== "en"
					? localizeUiText(language, "最近联系时间")
					: "Last contact",
			options: [
				{
					value: "last7days",
					label:
						language !== "en"
							? localizeUiText(language, "近 7 天")
							: "Last 7 days",
				},
				{
					value: "last14days",
					label:
						language !== "en"
							? localizeUiText(language, "近 14 天")
							: "Last 14 days",
				},
				{
					value: "last30days",
					label:
						language !== "en"
							? localizeUiText(language, "近 30 天")
							: "Last 30 days",
				},
				{
					value: "last90days",
					label:
						language !== "en"
							? localizeUiText(language, "近 90 天")
							: "Last 90 days",
				},
			],
		},
		{
			id: "country",
			label:
				language !== "en"
					? localizeUiText(language, "国家／地区")
					: "Country / region",
			options: Object.keys(facetCounts?.country ?? {})
				.sort()
				.map((value) => ({ value, label: value })),
		},
		{
			id: "continent",
			label:
				language !== "en"
					? localizeUiText(language, "国家地区（洲）")
					: "Country / region (continent)",
			options: CUSTOMER_CONTINENTS.filter(
				(value) =>
					(facetCounts?.continent?.[value] ?? 0) > 0 ||
					query.filters.continent === value,
			).map((value) => ({
				value,
				label:
					CUSTOMER_CONTINENT_LABELS[value][language !== "en" ? "zh" : "en"],
			})),
		},
		{
			id: "tag",
			label:
				language !== "en"
					? localizeUiText(language, "客户标签")
					: "Customer tags",
			options: [
				{
					value: "unassigned",
					label:
						language !== "en" ? localizeUiText(language, "无标签") : "Untagged",
				},
				...(tags.data ?? []).map((tag) => ({
					value: tag.id,
					label: `${tag.name}${tag.scope === "PRIVATE" ? (language !== "en" ? localizeUiText(language, "（我的）") : " (mine)") : ""}`,
				})),
			].filter((option) => (facetCounts?.tag?.[option.value] ?? 0) > 0),
		},
		{
			id: "group",
			label:
				language !== "en"
					? localizeUiText(language, "客户分组")
					: "Customer groups",
			options: [
				{
					value: "unassigned",
					label:
						language !== "en"
							? localizeUiText(language, "未分组")
							: "Ungrouped",
				},
				...(groups.data ?? []).map((group) => ({
					value: group.id,
					label: group.name,
				})),
			].filter((option) => (facetCounts?.group?.[option.value] ?? 0) > 0),
		},
		{
			id: "owner",
			label: t("company.owner"),
			options: [
				{ value: "unassigned", label: t("common.unassigned") },
				...(users.data ?? []).map((user) => ({
					value: user.id,
					label: user.name,
				})),
			].filter((option) => (facetCounts?.owner?.[option.value] ?? 0) > 0),
		},
		{
			id: "customerType",
			label:
				language !== "en"
					? localizeUiText(language, "客户分类")
					: "Classification",
			options: Object.keys(facetCounts?.customerType ?? {}).map((value) => ({
				value,
				label: t(CUSTOMER_TYPE_KEYS[value as keyof typeof CUSTOMER_TYPE_KEYS]),
			})),
		},
		{
			id: "industry",
			label: t("company.industry"),
			options: Object.keys(facetCounts?.industry ?? {})
				.sort()
				.map((value) => ({ value, label: value })),
		},
		{
			id: "businessType",
			label:
				language !== "en"
					? localizeUiText(language, "客户类型")
					: "Business type",
			options: [
				{
					value: "unassigned",
					label:
						language !== "en" ? localizeUiText(language, "未设置") : "Not set",
				},
				...(businessTypes.data ?? []).map((type) => ({
					value: type.id,
					label: type.name,
				})),
			].filter(
				(option) => (facetCounts?.businessType?.[option.value] ?? 0) > 0,
			),
		},
		{
			id: "customerStage",
			label:
				language !== "en"
					? localizeUiText(language, "客户阶段")
					: "Customer stage",
			options: [
				{
					value: "unassigned",
					label:
						language !== "en" ? localizeUiText(language, "未设置") : "Not set",
				},
				...(customerStages.data ?? []).map((type) => ({
					value: type.id,
					label: type.name,
				})),
			].filter(
				(option) => (facetCounts?.customerStage?.[option.value] ?? 0) > 0,
			),
		},
		{
			id: "rating",
			label:
				language !== "en"
					? localizeUiText(language, "客户星级")
					: "Customer rating",
			options: [
				{
					value: "unassigned",
					label:
						language !== "en" ? localizeUiText(language, "未评级") : "Unrated",
				},
				...[5, 4, 3, 2, 1].map((value) => ({
					value: String(value),
					label:
						language !== "en"
							? localizeUiText(language, `${value} 星`)
							: `${value} star${value === 1 ? "" : "s"}`,
				})),
			].filter(
				(option) =>
					(facetCounts?.rating?.[option.value] ?? 0) > 0 ||
					query.filters.rating === option.value,
			),
		},
		{
			id: "leadSource",
			label: t("company.leadSource"),
			options: Object.keys(facetCounts?.leadSource ?? {})
				.sort()
				.map((value) => ({ value, label: value })),
		},
		{
			id: "enrichment",
			label: t("company.enrichment"),
			options: ENRICHMENT_FACET_OPTIONS.filter(
				(option) => (facetCounts?.enrichment?.[option.value] ?? 0) > 0,
			).map((option) => ({
				...option,
				label: enrichmentLabel(option.value, language),
			})),
		},
	];

	if (!access.pending && !access.can("company", "read"))
		return (
			<CustomerVisualSurface>
				<Alert>
					<AlertDescription>
						{language === "en"
							? "Your role cannot read customers"
							: localizeUiText(language, "当前角色没有客户读取权限")}
					</AlertDescription>
				</Alert>
			</CustomerVisualSurface>
		);

	return (
		<CustomerVisualSurface>
			<CustomerListHeader
				title={
					language === "en"
						? "Customer list"
						: localizeUiText(language, "客户列表")
				}
				tabs={
					<Tabs
						value={
							input.scope === "mine"
								? "mine"
								: input.scope === "followed"
									? "followed"
									: "all"
						}
						onValueChange={(value) =>
							void setCustomerState({ scope: value, segment: "all", page: 1 })
						}
					>
						<TabsList variant="filled">
							<TabsTrigger value="mine">
								{language !== "en"
									? localizeUiText(language, "我的客户")
									: "My customers"}
							</TabsTrigger>
							<TabsTrigger value="all">
								{language !== "en"
									? localizeUiText(language, "团队客户")
									: "Team customers"}
							</TabsTrigger>
						</TabsList>
					</Tabs>
				}
				actions={
					<>
						<CustomerListMore
							label={
								language === "en" ? "More" : localizeUiText(language, "更多")
							}
						>
							<CustomerFilteredExport
								onPendingChange={(pending) => {
									directBulkLock.current = pending;
									setDirectBulkPending(pending);
								}}
								filters={Object.fromEntries(
									Object.entries(listInput).filter(
										([key]) =>
											![
												"page",
												"pageSize",
												"sort",
												"dir",
												"dimension",
											].includes(key),
									),
								)}
								disabled={bulkPending || companies.isFetching}
							/>
							<CustomerOwnerTransfer
								key={access.permission?.userId ?? "anonymous"}
								companyIds={selectedIds}
								disabled={overBatchLimit || bulkPending || companies.isFetching}
								onPendingChange={setOwnershipPending}
								onComplete={() => setSelection(null)}
							/>
						</CustomerListMore>
						{headerActions}
					</>
				}
			/>
			<CustomerWorkspace
				onDimensionSelect={(id) => selectDimension(id)}
				query={{
					...query,
					setFilter: (id, value) =>
						DIMENSIONS.some((key) => key === id)
							? selectDimension(id, value)
							: query.setFilter(id, value),
				}}
				facets={(sidebarMode === "ai"
					? []
					: ["group", "contactWindow", "customerStage", "continent"]
				).flatMap((id) => {
					const facet = facets.find((item) => item.id === id);
					if (!facet) return [];
					const options =
						id === "contactWindow"
							? [
									{
										value: "last7days",
										label: localizeUiText(
											language,
											"近7天联系客户",
											"Contacted in the last 7 days",
										),
									},
								]
							: id === "group"
								? [
										{
											value: "unassigned",
											label: localizeUiText(language, "未分组", "Ungrouped"),
										},
										...(groups.data ?? []).map((group) => ({
											value: group.id,
											label: group.name,
										})),
									]
								: id === "customerStage"
									? [
											{
												value: "unassigned",
												label: localizeUiText(language, "未设置", "Not set"),
											},
											...(customerStages.data ?? []).map((stage) => ({
												value: stage.id,
												label: stage.name,
											})),
										]
									: id === "continent"
										? CUSTOMER_CONTINENTS.map((value) => ({
												value,
												label:
													CUSTOMER_CONTINENT_LABELS[value][
														language !== "en" ? "zh" : "en"
													],
											}))
										: facet.options;
					return [
						{
							...facet,
							options,
							label:
								id === "group"
									? localizeUiText(language, "分组", "Groups")
									: id === "contactWindow"
										? localizeUiText(
												language,
												"近7天联系客户",
												"Contacted in the last 7 days",
											)
										: facet.label,
						},
					];
				})}
				counts={sidebarCustomers.data?.facetCounts}
				total={sidebarCustomers.data?.total}
				groupExtras={{
					contactWindow: (
						<CustomerSidebarLink
							label={localizeUiText(language, ...monitorLabels.poolSoon)}
							count={
								poolForecast.isSuccess
									? poolForecast.data.rows.length
									: undefined
							}
							active={view === "poolSoon"}
							onClick={() => selectView("poolSoon")}
						/>
					),
				}}
				navigation={
					<>
						<CustomerSidebarTabs
							value={sidebarMode}
							onChange={setSidebarMode}
							labels={[
								localizeUiText(language, "客群", "Segments"),
								localizeUiText(language, "AI 客群", "AI segments"),
							]}
						/>
						{sidebarMode === "ai" ? (
							<CustomerMonitorNavigation
								title={localizeUiText(
									language,
									"AI 监控客群",
									"AI monitored segments",
								)}
								items={monitorItems}
								selected={view}
								onSelect={selectView}
							/>
						) : (
							<CustomerSegmentList
								title={
									language === "en"
										? "Customer segments"
										: localizeUiText(language, "客群列表")
								}
								management={<CustomerSegments icon />}
								items={[
									{
										id: "all",
										count: sidebarCustomers.data?.total,
										label:
											language === "en"
												? "All customers"
												: localizeUiText(language, "全部客户"),
										active:
											!dimension &&
											view === "all" &&
											input.segment === "all" &&
											input.scope !== "followed",
									},
									{
										id: "followed",
										count: sidebarFollows.data?.total,
										label:
											language === "en"
												? "My follows"
												: localizeUiText(language, "我的关注"),
										active:
											!dimension &&
											view === "all" &&
											input.segment === "all" &&
											input.scope === "followed",
									},
									...(segments.data ?? []).map((segment) => ({
										id: segment.id,
										label: segment.name,
										count: segmentCounts.isSuccess
											? segmentCounts.data[segment.id]
											: undefined,
										active: input.segment === segment.id,
									})),
								]}
								onSelect={(id) => {
									if (id === "all" || id === "followed") {
										void setCustomerState({
											...Object.fromEntries(
												(companiesSearchParams.config.facetIds ?? []).map(
													(key) => [key, "all"],
												),
											),
											q: "",
											scope:
												id === "followed"
													? "followed"
													: input.scope === "mine"
														? "mine"
														: "all",
											segment: "all",
											page: 1,
										});
										return;
									}
									const segment = segments.data?.find(
										(segment) => segment.id === id,
									);
									if (segment) {
										const { criteria: _criteria, ...filters } = segment.filters;
										void setCustomerState({
											...filters,
											scope: input.scope === "mine" ? "mine" : "all",
											view: "all",
											dimension: "all",
											segment: id,
											page: 1,
										});
									}
								}}
							/>
						)}
					</>
				}
			>
				{sidebarMode === "ai" && (
					<CustomerMonitorStatus
						data={monitoring.isSuccess ? monitoring.data : undefined}
					/>
				)}
				{[
					{ id: "segments", result: segmentCounts },
					{ id: "pool", result: poolForecast },
					{ id: "monitor", result: monitoring },
				]
					.filter(({ result }) => result.isError)
					.map(({ id, result }) => (
						<Alert key={id}>
							<AlertDescription>
								{result.error?.message}
								<Button
									variant="outline"
									size="sm"
									onClick={() => void result.refetch()}
								>
									{localizeUiText(language, "重试", "Retry")}
								</Button>
							</AlertDescription>
						</Alert>
					))}
				{businessTypes.isError && (
					<Alert>
						<AlertDescription>{businessTypes.error.message}</AlertDescription>
						<Button
							variant="outline"
							disabled={businessTypes.isFetching}
							onClick={() => businessTypes.refetch()}
						>
							{language !== "en"
								? localizeUiText(language, "重试客户类型")
								: "Retry business types"}
						</Button>
					</Alert>
				)}

				{customerStages.isError && (
					<Alert>
						<AlertDescription>{customerStages.error.message}</AlertDescription>
						<Button
							variant="outline"
							disabled={customerStages.isFetching}
							onClick={() => customerStages.refetch()}
						>
							{language !== "en"
								? localizeUiText(language, "重试客户阶段")
								: "Retry customer stages"}
						</Button>
					</Alert>
				)}

				<CustomerFollowUpMentions />
				{selectedIds.length > 0 && (
					<div data-slot="customer-bulk-toolbar">
						<span>
							{language !== "en"
								? localizeUiText(language, {
										parts: ["已选 ", " 个客户"],
										values: [selectedIds.length],
									})
								: `${selectedIds.length} customers selected`}
						</span>
						<CustomerCrossPageSelection
							key={selectionKey}
							active={allSelected}
							available={
								pageIds.length > 0 &&
								pageIds.every((id) => selectedIds.includes(id)) &&
								(companies.data?.total ?? 0) > pageIds.length
							}
							disabled={
								bulkPending ||
								companies.isFetching ||
								!access.can("company", "read")
							}
							language={language}
							onCancelAll={() =>
								setSelection({ key: selectionKey, ids: pageIds })
							}
							onSelectAll={async () => {
								setSelectionLoading(selectionKey);
								try {
									const result = await client.fetchQuery({
										...trpc.companies.selectionIds.queryOptions(listInput),
										staleTime: 0,
									});
									if (currentSelectionKey.current === selectionKey)
										setSelection({
											key: selectionKey,
											ids: result.ids,
											all: true,
										});
								} finally {
									setSelectionLoading((pendingKey) =>
										pendingKey === selectionKey ? null : pendingKey,
									);
								}
							}}
						/>
						{overBatchLimit && (
							<p role="status">
								{language !== "en"
									? localizeUiText(
											language,
											"批量修改每次最多 200 个客户，CSV 导出每次最多 1000 个客户。",
										)
									: "Bulk changes support up to 200 customers; CSV export supports up to 1000."}
							</p>
						)}
						<CustomerBulkTags
							companyIds={selectedIds}
							disabled={overBatchLimit || bulkPending || companies.isFetching}
							onPendingChange={setTagsPending}
							onComplete={() => setSelection(null)}
						/>
						<CustomerGroupMove
							companyIds={selectedIds}
							disabled={overBatchLimit || bulkPending || companies.isFetching}
							onPendingChange={setGroupsPending}
							onComplete={() => setSelection(null)}
						/>
						<CustomerBulkFields
							companyIds={selectedIds}
							disabled={overBatchLimit || bulkPending || companies.isFetching}
							onPendingChange={setFieldsPending}
							onComplete={() => setSelection(null)}
						/>
						<CustomerBulkFollowUp
							companyIds={selectedIds}
							disabled={overBatchLimit || bulkPending || companies.isFetching}
							onPendingChange={setFollowUpPending}
							onComplete={() => setSelection(null)}
						/>
						<CustomerListMore
							compact
							label={
								language === "en" ? "More" : localizeUiText(language, "更多")
							}
						>
							<Button
								variant="outline"
								disabled={overBatchLimit || bulkPending || companies.isFetching}
								onClick={() => void setFollows(true)}
							>
								{language !== "en"
									? localizeUiText(language, "关注")
									: "Follow"}
							</Button>
							<Button
								variant="outline"
								disabled={overBatchLimit || bulkPending || companies.isFetching}
								onClick={() => void setFollows(false)}
							>
								{language !== "en"
									? localizeUiText(language, "取消关注")
									: "Unfollow"}
							</Button>

							{access.can("company", "export") && (
								<CustomerExportOptions
									customFields={exportCapabilities.data?.customFields}
									canExportContacts={
										access.can("contact", "read") &&
										access.can("contact", "export")
									}
									disabled={
										overExportLimit || bulkPending || companies.isFetching
									}
									count={selectedIds.length}
									onDownload={downloadSelected}
								/>
							)}
							{access.can("company", "export") && (
								<CustomerExportOptions
									customFields={exportCapabilities.data?.customFields}
									mode="queued"
									canExportContacts={
										access.can("contact", "read") &&
										access.can("contact", "export")
									}
									disabled={
										selectedIds.length > 100000 ||
										bulkPending ||
										companies.isFetching ||
										exportCapabilities.isError ||
										exportCapabilities.data?.processingEnabled !== true
									}
									count={selectedIds.length}
									onDownload={queueSelected}
								/>
							)}
						</CustomerListMore>
						<Button
							variant="ghost"
							disabled={bulkPending}
							onClick={() => setSelection(null)}
						>
							{language !== "en"
								? localizeUiText(language, "取消选择")
								: "Clear selection"}
						</Button>
					</div>
				)}
				{bulkError && <p role="alert">{bulkError}</p>}
				{queuedExportId && (
					<Alert>
						<AlertDescription>
							{language !== "en"
								? localizeUiText(language, "导出任务已提交。")
								: "Export task submitted."}{" "}
							<Link href={workspaceUrl("/companies/export")}>
								{language !== "en"
									? localizeUiText(language, "查看导出任务")
									: "View export tasks"}
							</Link>
						</AlertDescription>
					</Alert>
				)}
				<DataTable
					surface="plain"
					layout="content"
					toolbar="compact"
					viewLabel={
						view !== "all"
							? localizeUiText(language, ...monitorLabels[view])
							: input.segment !== "all"
								? (segments.data?.find(
										(segment) => segment.id === input.segment,
									)?.name ??
									(language === "en"
										? "My segments"
										: localizeUiText(language, "我的客群")))
								: input.scope === "mine"
									? language === "en"
										? "My customers"
										: localizeUiText(language, "我的客户")
									: input.scope === "followed"
										? language === "en"
											? "My follows"
											: localizeUiText(language, "我的关注")
										: language === "en"
											? "Team customers"
											: localizeUiText(language, "团队客户")
					}
					selection={{
						ids: selectedIds,
						onChange: (ids) => {
							setBulkError(null);
							setSelection({ key: selectionKey, ids });
						},
						disabled: bulkPending,
						label:
							language !== "en"
								? localizeUiText(language, "选择客户")
								: "Select customer",
						allLabel:
							language !== "en"
								? localizeUiText(language, "选择本页客户")
								: "Select this page",
					}}
					density="customer"
					customerDisplay={{
						rowHeight,
						columnWidth,
						striped,
						bordered,
						onChange: (patch) => {
							if (patch.rowHeight) void setRowHeight(patch.rowHeight);
							if (patch.columnWidth) void setColumnWidth(patch.columnWidth);
							if (patch.striped !== undefined) void setStriped(patch.striped);
							if (patch.bordered !== undefined)
								void setBordered(patch.bordered);
						},
					}}
					settingsLinks={[
						{
							label:
								language !== "en"
									? localizeUiText(language, "标签管理")
									: "Tags",
							href: workspaceUrl("/companies/config?tab=tags"),
						},
						{
							label:
								language !== "en"
									? localizeUiText(language, "客户设置")
									: "Customer settings",
							href: workspaceUrl("/companies/config"),
						},
						{
							label:
								language !== "en"
									? localizeUiText(language, "客户字段管理")
									: "Customer fields",
							href: workspaceUrl("/settings/fields"),
						},
					]}
					pagination="pages"
					pageSizes={companiesSearchParams.config.pageSizes}
					labels={{
						totalSummary: (total) =>
							localizeUiText(
								language,
								{ parts: ["", " 个客户"], values: [total] },
								`${total} customers`,
							),
						applyToOthers: localizeUiText(
							language,
							"确定并应用到其它客群",
							"Apply to other customer views",
						),
					}}
					rowActions={
						view !== "all" && view !== "poolSoon"
							? undefined
							: {
									label:
										language === "en"
											? "Actions"
											: localizeUiText(language, "操作"),
									render: (row) => (
										<CustomerRowActions
											id={row.id}
											name={row.name}
											followed={row.followed}
											recipients={
												row.primaryContact
													? [
															{
																email: row.primaryContact.email,
																name: contactDisplayName(row.primaryContact),
																primary: true,
															},
														]
													: []
											}
										/>
									),
								}
					}
					query={tableQuery}
					search={
						<ListSearch
							placeholder={t("company.search")}
							field={localizeUiText(language, "公司名称/域名", "Name / domain")}
						/>
					}
					columns={visibleColumns}
					columnOrder={
						savedList
							? {
									ids: savedList.columnOrder,
									labels: columnLabels.order,
									onMove: (id, offset) => {
										storeList((current) => ({
											columnOrder: moveColumnOrder(
												visibleColumns.map((column) => column.id),
												current.columnOrder,
												id,
												offset,
											),
										}));
									},
									onChange: (columnOrder) => {
										storeList({ columnOrder });
									},
								}
							: undefined
					}
					columnVisibility={
						savedList
							? {
									hidden: listHidden,
									onHiddenChange: (hiddenColumns) => {
										storeList({ hiddenColumns });
									},
									onToggle: (id, visible) => {
										storeList((current) => {
											const hidden = new Set(
												urlHidden ?? current.hiddenColumns ?? listHidden,
											);
											if (visible) hidden.delete(id);
											else hidden.add(id);
											return { hiddenColumns: [...hidden] };
										});
									},
									onHiddenChangeToOthers: (hiddenColumns) => {
										void applyColumnsToOtherViews(
											hiddenColumns,
											savedList.columnOrder,
										);
									},
								}
							: undefined
					}
					rows={companies.data?.rows ?? []}
					total={companies.data?.total ?? 0}
					facetCounts={facetCounts}
					facets={facets}
					activeFilterExtra={customerFilterConditionCount(input.criteria)}
					advancedFilterTabs={{
						simple:
							language !== "en"
								? localizeUiText(language, "普通筛选")
								: "Basic",
						advanced:
							language !== "en"
								? localizeUiText(language, "高级筛选")
								: "Advanced",
					}}
					advancedFilters={
						<CustomerFilterAdvanced
							value={advancedCriteria ?? { conjunction: "and", conditions: [] }}
							onChange={(next) =>
								query.setFilter(
									"criteria",
									serializeCustomerFilterCriteria(
										next.conditions.length ? next : null,
									),
								)
							}
							fields={advancedFilterFields}
							labels={advancedFilterLabels}
						/>
					}
					getRowId={(row) => row.id}
					loading={companies.isFetching}
					onRowHover={(row) => {
						prefetchRecord({ kind: "company", id: row.id });
					}}
					onRowClick={(row) => openRecord({ kind: "company", id: row.id })}
					empty={t("company.empty")}
				/>
			</CustomerWorkspace>
		</CustomerVisualSurface>
	);
}

"use client";

import Add from "@carbon/icons-react/es/Add";
import Launch from "@carbon/icons-react/es/Launch";
import OverflowMenuVertical from "@carbon/icons-react/es/OverflowMenuVertical";
import Star from "@carbon/icons-react/es/Star";
import StarFilled from "@carbon/icons-react/es/StarFilled";
import UserMultiple from "@carbon/icons-react/es/UserMultiple";
import { contactDisplayName } from "@crm/db/contact-display-name";
import { customerCountryIso2 } from "@crm/db/customer-country-regions";
import { customerTimeZone } from "@crm/db/customer-time-zone";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { CountryFlag } from "@crm/ui/components/country-flag";
import { CustomerListMore } from "@crm/ui/components/customer-list-toolbar";
import { CustomerRecordFacts } from "@crm/ui/components/customer-record-page-header";
import { CustomerRecordPanel } from "@crm/ui/components/customer-record-panel";
import {
	CustomerContactCards,
	CustomerSummary,
	CustomerSummaryAction,
} from "@crm/ui/components/customer-workspace";
import { EmptyCellValue } from "@crm/ui/components/empty-cell";
import {
	EntityLogo,
	type EntityLogoTone,
} from "@crm/ui/components/entity-logo";
import { Icon } from "@crm/ui/components/icon";
import { PersonAvatar } from "@crm/ui/components/person-avatar";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { StarRating } from "@crm/ui/components/star-rating";
import { TableCell } from "@crm/ui/components/table";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@crm/ui/components/tooltip";
import { useMutation, useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CreateContactSheet } from "@/app/(app)/[slug]/contacts/create-contact-sheet";
import { AgentPanel } from "@/components/crm/agent-panel";
import { CustomFieldsPanel } from "@/components/crm/custom-fields-panel";
import { CustomerAnalysisCard } from "@/components/crm/customer-analysis-card";
import { CustomerBusiness } from "@/components/crm/customer-business";
import { CustomerBusinessTypePicker } from "@/components/crm/customer-business-type-picker";
import { CustomerCompanyCard } from "@/components/crm/customer-company-card";
import { CustomerComposeButton } from "@/components/crm/customer-compose-button";
import { CustomerDocuments } from "@/components/crm/customer-documents";
import { useCustomerDuplicateConfirmation } from "@/components/crm/customer-duplicate-confirmation";
import { CustomerStageEditor } from "@/components/crm/customer-field-editors";
import { CustomerFollowButton } from "@/components/crm/customer-follow-button";
import { CustomerFollowersEditor } from "@/components/crm/customer-followers-editor";
import { CustomerFollowingMembers } from "@/components/crm/customer-following-members";
import { CustomerGroupEditor } from "@/components/crm/customer-group-editor";
import { CustomerMailTrail } from "@/components/crm/customer-mail-trail";
import { CustomerMainProductsField } from "@/components/crm/customer-main-products-field";
import { CustomerMergeDialog } from "@/components/crm/customer-merge-dialog";
import { CustomerOperationHistory } from "@/components/crm/customer-operation-history";
import { CustomerOwnerEditor } from "@/components/crm/customer-owner-editor";
import { CustomerPoolGroupField } from "@/components/crm/customer-pool-group-field";
import { CustomerResearch } from "@/components/crm/customer-research";
import { CustomerResourceSharing } from "@/components/crm/customer-resource-sharing";
import { CustomerSalesAnalytics } from "@/components/crm/customer-sales-analytics";
import { CustomerSchedules } from "@/components/crm/customer-schedules";
import { CustomerShareFollowing } from "@/components/crm/customer-share-following";
import { CustomerStagePicker } from "@/components/crm/customer-stage-picker";
import { CustomerStarEditor } from "@/components/crm/customer-star-editor";
import { CustomerTagEditor } from "@/components/crm/customer-tag-editor";
import { CustomerTips } from "@/components/crm/customer-tips";
import { EnrichmentActions } from "@/components/crm/enrichment-actions";
import {
	ENRICHMENT_POLL_MS,
	EnrichmentIndicator,
	isEnriching,
} from "@/components/crm/enrichment-status";
import {
	InlineField,
	InlineSelectField,
	savingField,
} from "@/components/crm/inline-field";
import { OwnerCell } from "@/components/crm/owner-cell";
import { RecordAgentInsight } from "@/components/crm/record-agent-insight";
import { CompanySocials, hasCompanyLinks } from "@/components/crm/social-links";
import { CustomerV5Timeline } from "@/components/crm/timeline/customer-v5-timeline";
import { Timeline } from "@/components/crm/timeline/timeline";
import {
	DetailSheetBody,
	DetailSheetEmpty,
	DetailSheetMain,
	DetailSheetPending,
	DetailSheetProperties,
	DetailSheetProperty,
	DetailSheetProse,
	DetailSheetRail,
	DetailSheetSection,
	DetailSheetSplit,
	DetailSheetStat,
	DetailSheetStats,
	type DetailSheetTab,
} from "@/components/detail-sheet";
import {
	customerAnnualPurchaseOptions,
	isCustomerAnnualPurchaseBand,
} from "@/lib/customer-annual-purchase";
import { orderCustomerDetailTabs } from "@/lib/customer-detail-tabs";
import {
	buildV5TabCounts,
	formatV5TabLabel,
} from "@/lib/customer-detail-v5-tabs";
import { useCustomerDetailVersion } from "@/lib/customer-detail-version";
import {
	customerPurchaseIntentOptions,
	isCustomerPurchaseIntent,
} from "@/lib/customer-purchase-intent";
import { customerRecordReadPermission } from "@/lib/customer-record-read-permission";
import { customerTypeOptions as buildCustomerTypeOptions } from "@/lib/customer-type-options";
import { type TranslationKey, useLanguage } from "@/lib/i18n";
import {
	buyerLocalTime,
	timezoneOptions,
	utcOffsetLabel,
} from "@/lib/timezones";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess, useRecordAccess } from "@/lib/use-access";
import { CustomerFieldGate } from "@/lib/use-customer-fields";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { ContactQuickMenu } from "../contact-quick-menu";
import { CustomerProfileEditor } from "../customer-profile-editor";
import { CustomerSourcePicker } from "../customer-source-picker";
import { CompanyAddressField } from "./company-address-field";
import {
	CompanyV5AnalysisCard,
	CompanyV5ContactsCard,
	CompanyV5TimezonePill,
	CompanyV5TradeStrip,
} from "./company-v5-left";
import { CompanyV5Overview } from "./company-v5-overview";
import { CompanyV5Schedules } from "./company-v5-schedules";
import { CustomerDetailVersionToggle } from "./customer-detail-version-toggle";
import { CustomerPoolRelease } from "./customer-pool-release";
import { QuickAddContact } from "./quick-add";
import { RecordActions } from "./record-actions";
import { DomainLink, MetaLine, RecordSheetFrame } from "./record-parts";
import { useOpenRecord, useRecordSheetView } from "./record-stack";

type Company = RouterOutputs["companies"]["byId"];

const UNASSIGNED = "unassigned";

function pendingFields(company: Company): TranslationKey[] {
	const missing: TranslationKey[] = [];
	if (!company.industry) missing.push("company.industry");
	if (!company.description) missing.push("company.descriptionField");
	if (!hasCompanyLinks(company)) missing.push("company.socialLinks");
	return missing;
}

function companyConsequence(
	company: Company,
	t: (key: TranslationKey, values?: Record<string, string | number>) => string,
): string {
	const inquiries = company.deals.length;
	const contacts = company.contacts.length;
	const gone = inquiries
		? t("delete.companyWithInquiries", { count: inquiries })
		: t("delete.companyWithoutInquiries");
	const kept = contacts
		? t("delete.companyContactsRemain", { count: contacts })
		: "";
	return [gone, kept].filter(Boolean).join(" ");
}

function AddRow({
	label,
	columns,
	onClick,
}: {
	label: string;
	columns: number;
	onClick: () => void;
}) {
	return (
		<SimpleTableRow>
			<TableCell colSpan={columns} className="p-0">
				<Button
					variant="ghost"
					size="sm"
					onClick={onClick}
					className="h-9 w-full justify-start px-5 font-normal text-muted-foreground"
				>
					<Icon icon={Add} data-icon="inline-start" />
					{label}
				</Button>
			</TableCell>
		</SimpleTableRow>
	);
}

const CustomerQuotations = dynamic(() =>
	import("@/components/quotations/quotation-browser").then(
		(module) => module.QuotationBrowser,
	),
);
const CustomerSamples = dynamic(() =>
	import("@/components/crm/samples/sample-browser").then(
		(module) => module.SampleBrowser,
	),
);

export function CompanySheet({
	companyId,
	surface = "sheet",
}: {
	companyId: string;
	surface?: "sheet" | "page";
}) {
	const router = useRouter();
	const workspaceUrl = useWorkspaceUrl();
	const leavePage =
		surface === "page"
			? () => router.replace(workspaceUrl("/companies"))
			: undefined;
	const { locale, t, language } = useLanguage();
	const trpc = useTRPC();
	const access = useAccess();
	const permission = access.permission;
	const canRead = access.can("company", "read");
	const recordAccess = useRecordAccess("company", companyId, canRead);
	const {
		tab,
		setTab,
		form: adding,
		setForm: setAdding,
	} = useRecordSheetView("activity");
	const { version: detailVersion } = useCustomerDetailVersion();
	const isV5 = surface === "page" && detailVersion === "v5";

	const { queryKey, queryFn } = trpc.companies.byId.queryOptions({
		id: companyId,
	});
	const query = useQuery({
		queryKey: [...queryKey, customerRecordReadPermission(permission)],
		queryFn: (context) => {
			if (typeof queryFn !== "function")
				throw new Error("Customer query is unavailable");
			return queryFn({ ...context, queryKey });
		},
		enabled: canRead,
		refetchInterval: (current) => {
			const record = current.state.data;
			return record && isEnriching(record.enrichmentStatus, record.queued)
				? ENRICHMENT_POLL_MS
				: false;
		},
	});

	const company =
		query.error || access.pending || !canRead ? undefined : query.data;

	const location = company
		? [company.city, company.stateCode, company.country]
				.filter(Boolean)
				.join(", ")
		: null;
	const profileZone = company ? customerTimeZone(company) : null;
	const profileCountry = company
		? customerCountryIso2(company.countryCode, company.country)
		: null;

	const schedulesContent =
		company && surface === "page" ? (
			isV5 ? (
				<CompanyV5Schedules
					key={`schedules-v5-${company.id}`}
					companyId={company.id}
					companyName={company.name}
					createdAt={company.createdAt}
				/>
			) : (
				<CustomerSchedules
					key={`schedules-${company.id}`}
					companyId={company.id}
					companyName={company.name}
				/>
			)
		) : null;
	const v5TabCounts = company
		? buildV5TabCounts({
				dealsCount: company.deals.length,
				contactsCount: company.contacts.length,
			})
		: null;

	const statsContent = company ? (
		<DetailSheetStats>
			<DetailSheetStat label={t("common.owner")}>
				<CustomerOwnerEditor companyId={company.id} owner={company.owner} />
			</DetailSheetStat>
		</DetailSheetStats>
	) : null;

	const tabs: DetailSheetTab[] = company
		? [
				{
					value: "overview",
					label:
						language === "zh-Hant"
							? "資料"
							: localizeUiText(language, "资料", "Information"),
					content: (
						<CustomerRecordPanel kind="profile">
							{isV5 ? (
								<CompanyV5Overview
									company={company}
									onOpenResearch={() => setTab("research")}
								/>
							) : (
								<CompanyOverview
									showContacts={surface !== "page"}
									company={company}
									onViewContacts={() => setTab("contacts")}
									onAddContact={() => {
										setAdding("contact");
										setTab("contacts");
									}}
								/>
							)}
						</CustomerRecordPanel>
					),
				},
				{
					value: "contacts",
					label: t("detail.contacts"),
					count: company.contacts.length,
					content: (
						<CustomerRecordPanel kind="contacts">
							<CompanyContacts
								company={company}
								adding={adding === "contact"}
								onAdd={() => setAdding("contact")}
								onDone={() => setAdding(null)}
							/>
						</CustomerRecordPanel>
					),
				},
				{
					value: "deals",
					label: isV5
						? formatV5TabLabel(
								localizeUiText(language, "交易", "Orders"),
								v5TabCounts?.deals,
							)
						: localizeUiText(language, "交易", "Orders"),
					content: (
						<CustomerRecordPanel kind="business">
							{statsContent}
							<section className="grid gap-3">
								<h3>报价</h3>
								<CustomerQuotations key={company.id} companyId={company.id} />
							</section>
							<CustomerBusiness
								key={`${company.id}:${JSON.stringify(permission)}`}
								companyId={company.id}
								deals={company.deals}
							/>
						</CustomerRecordPanel>
					),
				},
				{
					value: "samples",
					label: "样品",
					content: (
						<CustomerRecordPanel kind="business">
							<CustomerSamples key={company.id} companyId={company.id} />
						</CustomerRecordPanel>
					),
				},
				{
					value: "activity",
					label: t("detail.activity"),
					content: isV5 ? (
						<CustomerV5Timeline
							companyId={company.id}
							hasDomain={Boolean(company.domain)}
							onOpenTips={() => setTab("tips")}
							onOpenResearch={() => setTab("research")}
						/>
					) : (
						<>
							<Timeline
								anchor={{ companyId: company.id }}
								afterComposer={
									surface === "sheet" ? (
										<CustomerSchedules
											companyId={company.id}
											companyName={company.name}
										/>
									) : null
								}
							/>
						</>
					),
				},
				{
					value: "research",
					label: localizeUiText(language, "AI 背调", "AI research"),
					content: (
						<CustomerRecordPanel kind="research">
							<CustomerResearch
								company={company}
								onOpenAssistant={() => setTab("agent")}
							/>
						</CustomerRecordPanel>
					),
				},
				{
					value: "agent",
					label: t("detail.agent"),
					content: (
						<AgentPanel
							record={{ kind: "company", id: company.id }}
							fullPage={surface === "page"}
						/>
					),
					keepMounted: true,
				},
				{
					value: "documents",
					label:
						language !== "en" ? localizeUiText(language, "文档") : "Documents",
					content: (
						<CustomerRecordPanel kind="documents">
							<CustomerDocuments companyId={company.id} />
						</CustomerRecordPanel>
					),
				},
				{
					value: "tips",
					label: "Tips",
					content: (
						<CustomerRecordPanel kind="tips">
							<CustomerCompanyCard company={company} />
							<CustomerTips companyId={company.id} />
						</CustomerRecordPanel>
					),
				},
				{
					value: "custom-fields",
					label:
						language !== "en"
							? localizeUiText(language, "自定义字段")
							: "Custom fields",
					content: (
						<CustomerRecordPanel kind="custom-fields">
							<CustomFieldsPanel target="COMPANY" id={company.id} />
						</CustomerRecordPanel>
					),
				},
				{
					value: "history",
					label:
						language !== "en"
							? localizeUiText(language, "操作历史")
							: "Operation history",
					content: (
						<CustomerRecordPanel kind="history">
							<CustomerOperationHistory companyId={company.id} />
						</CustomerRecordPanel>
					),
				},
				{
					value: "analytics",
					label:
						language !== "en"
							? localizeUiText(language, "数据分析")
							: "Data analysis",
					content: (
						<CustomerRecordPanel kind="analytics">
							<CustomerSalesAnalytics
								companyId={company.id}
								reportPath={workspaceUrl(
									`/companies/${encodeURIComponent(company.id)}/analytics/followups`,
								)}
							/>
						</CustomerRecordPanel>
					),
				},
			]
		: [];

	return (
		<RecordSheetFrame
			surface={surface}
			onRetry={() => {
				if (!canRead) void access.retry();
				else void query.refetch();
			}}
			sidebar={
				company && surface === "page" ? (
					isV5 ? (
						<CompanyV5ContactsCard company={company} />
					) : (
						<CompanySummary company={company} schedules={false} />
					)
				) : null
			}
			loading={access.pending || (canRead && query.isPending)}
			error={
				!canRead && !access.pending
					? access.reason
					: (query.error?.message ?? null)
			}
			title={company?.name ?? t("common.company")}
			description={
				company ? (
					<MetaLine
						lead={
							company.domain || company.website ? (
								<DomainLink domain={company.domain} website={company.website} />
							) : undefined
						}
						parts={[location, company.industry]}
					/>
				) : undefined
			}
			meta={
				company && surface === "page"
					? [
							{
								id: "number",
								content: company.customerNumber
									? `${localizeUiText(language, "编号", "No.")}: ${company.customerNumber}`
									: null,
							},
							{
								id: "country",
								content:
									company.country || profileCountry ? (
										<>
											{profileCountry ? (
												<CountryFlag code={profileCountry} />
											) : null}
											{company.country ?? profileCountry}
										</>
									) : null,
							},
							{
								id: "time",
								content: profileZone ? (
									isV5 ? (
										<CompanyV5TimezonePill
											timeZone={profileZone.timeZone}
											locale={locale}
											inferred={profileZone.inferred}
										/>
									) : (
										<span className="tabular-nums">
											{`${buyerLocalTime(profileZone.timeZone, locale)} ${utcOffsetLabel(profileZone.timeZone, new Date())}${profileZone.inferred ? t("company.localTimeInferred") : ""}`}
										</span>
									)
								) : null,
							},
							{
								id: "domain",
								content:
									company.domain || company.website ? (
										<DomainLink
											domain={company.domain}
											website={company.website}
										/>
									) : null,
							},
						]
					: undefined
			}
			note={
				company && company.enrichmentStatus !== "COMPLETE" ? (
					<EnrichmentIndicator
						status={company.enrichmentStatus}
						queued={company.queued}
						title={company.enrichmentError}
					/>
				) : null
			}
			media={
				<EntityLogo
					src={company?.iconUrl ?? company?.logoUrl}
					darkSrc={company?.iconDarkUrl}
					tone={company?.iconTone as EntityLogoTone | null | undefined}
					name={company?.name ?? "?"}
					size="xl"
				/>
			}
			pageTitle={localizeUiText(language, "客户详情", "Customer details")}
			titleAction={
				company && surface === "page" ? (
					<CustomerFollowButton
						key={`heart-${company.id}`}
						id={company.id}
						followed={company.followed}
						icon
						persistent
					/>
				) : null
			}
			profile={
				company ? (
					<>
						{isV5 ? <CompanyV5TradeStrip company={company} /> : null}
						<CustomerRecordFacts
							facts={[
								{
									label: localizeUiText(language, "标签", "Tags"),
									wide: true,
									value: (
										<CustomerFieldGate field="customerTags" object="company">
											<CustomerTagEditor
												key={`tags-${company.id}`}
												companyId={company.id}
												tags={company.tags}
												display="chips"
											/>
										</CustomerFieldGate>
									),
								},
								{
									label: localizeUiText(language, "跟进人", "Followers"),
									empty: !company.owner && !company.followers.length,
									value: (
										<CustomerFollowersEditor
											companyId={company.id}
											owner={company.owner}
											followers={company.followers}
											isLead={company.customerType === "LEAD"}
										/>
									),
								},
								{
									label: t("common.owner"),
									empty: !company.owner,
									value: (
										<CustomerOwnerEditor
											companyId={company.id}
											owner={company.owner}
										/>
									),
								},
								{
									label: localizeUiText(
										language,
										"客户分组",
										"Customer groups",
									),
									empty: !company.groups.length,
									value: (
										<CustomerFieldGate field="customerGroups" object="company">
											<CustomerGroupEditor
												variant="cell"
												companyId={company.id}
												groups={company.groups}
											/>
										</CustomerFieldGate>
									),
								},
								{
									label: localizeUiText(language, "客户阶段", "Customer stage"),
									empty: !company.customerStage,
									value: (
										<CustomerFieldGate field="customerStageId" object="company">
											<CustomerStageEditor
												companyId={company.id}
												value={company.customerStage}
											/>
										</CustomerFieldGate>
									),
								},
								{
									label: localizeUiText(
										language,
										"客户星级",
										"Customer rating",
									),
									empty: !company.customerStarRating,
									value: (
										<CustomerFieldGate
											field="customerStarRating"
											object="company"
										>
											<CustomerStarEditor
												compact
												id={company.id}
												value={company.customerStarRating}
											/>
										</CustomerFieldGate>
									),
								},
							]}
						/>
						{surface === "page" ? (
							isV5 ? (
								<CompanyV5AnalysisCard
									key={company.id}
									company={company}
									openAssistant={() => setTab("agent")}
									openResearch={() => setTab("research")}
								/>
							) : (
								<CustomerAnalysisCard
									key={company.id}
									companyId={company.id}
									openAssistant={() => setTab("agent")}
								/>
							)
						) : null}
					</>
				) : null
			}
			actions={
				company ? (
					<>
						{surface === "sheet" ? (
							<Button asChild variant="ghost" size="icon-sm">
								<Link
									data-slot="customer-open-page"
									aria-label={localizeUiText(
										language,
										"打开完整详情",
										"Open full details",
									)}
									href={workspaceUrl(
										`/companies/${encodeURIComponent(company.id)}`,
									)}
								>
									<Icon icon={Launch} />
								</Link>
							</Button>
						) : null}
						{surface === "sheet" ? (
							<CustomerFollowButton
								key={company.id}
								id={company.id}
								followed={company.followed}
							/>
						) : null}
						{surface === "page" ? <CustomerDetailVersionToggle /> : null}
						<CustomerProfileEditor company={company} />
						<CustomerComposeButton
							key={`compose-${company.id}`}
							primary
							recipients={company.contacts.map((contact) => ({
								primary: contact.id === company.primaryContactId,
								email: contact.email,
								name: contactDisplayName(contact) || null,
							}))}
						/>
						<CustomerListMore
							label={localizeUiText(language, "更多操作", "More actions")}
							icon={surface === "page" ? <OverflowMenuVertical /> : undefined}
						>
							{access.can("company", "merge") && recordAccess.can("merge") ? (
								<CustomerMergeDialog
									key={`merge-${company.id}`}
									company={company}
								/>
							) : null}
							<CustomerFollowingMembers
								key={`following-${company.id}`}
								companyId={company.id}
								onExited={leavePage}
							/>
							<CustomerPoolRelease
								key={company.id}
								companyId={company.id}
								onReleased={leavePage}
							/>
							<CustomerMailTrail companyId={company.id} showEntries={false} />
							<CustomerShareFollowing
								key={`share-${company.id}`}
								companyId={company.id}
								isLead={company.customerType === "LEAD"}
							/>
							<EnrichmentActions
								companyId={company.id}
								hasDomain={company.domain !== null}
							/>
							<RecordActions
								onDeleted={leavePage}
								record={{ kind: "company", id: company.id }}
								name={company.name}
								consequence={companyConsequence(company, t)}
							/>
						</CustomerListMore>
					</>
				) : null
			}
			stats={schedulesContent}
			tabs={orderCustomerDetailTabs(
				surface === "page"
					? tabs.filter((entry) => entry.value !== "contacts")
					: tabs,
			)}
			tab={surface === "page" && tab === "contacts" ? "overview" : tab}
			onTabChange={setTab}
		/>
	);
}

function CompanySummary({
	company,
	schedules = true,
}: {
	company: Company;
	schedules?: boolean;
}) {
	const { t, language } = useLanguage();
	const openRecord = useOpenRecord();
	const access = useAccess();
	const { setTab } = useRecordSheetView("activity");
	return (
		<>
			{schedules ? (
				<CustomerSummary
					title={t("customerWorkspace.summary")}
					fields={[
						{
							label: t("company.domain"),
							value:
								company.domain || company.website ? (
									<DomainLink
										domain={company.domain}
										website={company.website}
									/>
								) : null,
						},
						{ label: t("company.country"), value: company.country },
						{ label: t("company.industry"), value: company.industry },
						{
							label:
								language !== "en"
									? localizeUiText(language, "主营产品")
									: "Main products",
							value: company.mainProducts.length
								? company.mainProducts.map((item) => item.label).join("、")
								: null,
						},
						{
							label: t("company.productInterest"),
							value: company.productInterest,
						},
						{
							label: t("common.owner"),
							value: <OwnerCell owner={company.owner} />,
						},
					]}
				/>
			) : null}
			<CustomerContactCards
				title={`${t("detail.contacts")} (${company.contacts.length})`}
				action={
					access.can("contact", "create") ? (
						<CreateContactSheet
							companyId={company.id}
							companyName={company.name}
							icon
						/>
					) : undefined
				}
				contacts={company.contacts.map((contact) => ({
					id: contact.id,
					name: (
						<CustomerSummaryAction
							onClick={() => openRecord({ kind: "contact", id: contact.id })}
						>
							{contactDisplayName(contact) || contact.email || "—"}
						</CustomerSummaryAction>
					),
					badge:
						contact.id === company.primaryContactId ? (
							<Badge variant="tag">
								{localizeUiText(language, "主", "Primary")}
							</Badge>
						) : undefined,
					actions: (
						<CustomerComposeButton
							key={`compose-${contact.id}`}
							icon
							recipients={[
								{
									email: contact.email,
									name: contactDisplayName(contact) || null,
								},
							]}
						/>
					),
					fields: [
						{ label: t("contact.email"), value: contact.email },
						{
							label: localizeUiText(language, "职位", "Title"),
							value: contact.title,
						},
					],
				}))}
			/>
			{schedules ? (
				<RecordAgentInsight
					record={{ kind: "company", id: company.id }}
					onOpen={() => setTab("agent")}
				/>
			) : null}
			{schedules ? (
				<CustomerSchedules
					key={company.id}
					companyId={company.id}
					companyName={company.name}
				/>
			) : null}
		</>
	);
}

function CompanyOverview({
	company,
	showContacts,
	onAddContact,
	onViewContacts,
}: {
	company: Company;
	showContacts: boolean;
	onAddContact: () => void;
	onViewContacts: () => void;
}) {
	const { locale, language, t } = useLanguage();
	const openRecord = useOpenRecord();
	const access = useAccess();
	const primary = company.contacts.find(
		(contact) => contact.id === company.primaryContactId,
	);
	const previewContacts = primary ? [primary] : company.contacts.slice(0, 1);
	const permission = useRecordAccess("company", company.id);
	const trpc = useTRPC();
	const cache = useCrmCache();
	const localZone = customerTimeZone(company);
	const customerTypeOptions = buildCustomerTypeOptions(t);

	const users = useQuery(trpc.users.list.queryOptions());

	const duplicate = useCustomerDuplicateConfirmation<
		RouterInputs["companies"]["update"]
	>((input, duplicateConfirmation) =>
		update.mutate({ ...input, data: { ...input.data, duplicateConfirmation } }),
	);
	const update = useMutation(
		trpc.companies.update.mutationOptions({
			onSuccess: () => cache.company(company.id, { settle: "record" }),
			onError: (error, input) => {
				if (!duplicate.handle(error, input)) toast.error(error.message);
			},
		}),
	);

	const save = (data: Record<string, string | null>) =>
		update.mutate({ id: company.id, data });

	const isSaving = savingField(update);

	return (
		<DetailSheetBody>
			{duplicate.dialog}
			<DetailSheetSplit>
				<DetailSheetMain>
					{company.description ? (
						<DetailSheetSection title={t("detail.about")}>
							<DetailSheetProse>{company.description}</DetailSheetProse>
						</DetailSheetSection>
					) : null}

					{showContacts ? (
						<CustomerContactCards
							title={localizeUiText(
								language,
								primary ? "主要联系人信息" : "联系人信息",
								primary ? "Primary contact" : "Contact information",
							)}
							action={
								<>
									<Button variant="link" size="sm" onClick={onViewContacts}>
										{localizeUiText(language, "全部联系人", "All contacts")} (
										{company.contacts.length})
									</Button>
									<Button
										variant="ghost"
										size="icon-sm"
										disabled={!access.can("contact", "create")}
										onClick={onAddContact}
										aria-label={localizeUiText(
											language,
											"添加联系人",
											"Add contact",
										)}
									>
										<Icon icon={Add} />
									</Button>
								</>
							}
							empty={t("detail.noContacts")}
							contacts={previewContacts.map((contact) => ({
								id: contact.id,
								name: (
									<Button
										variant="link"
										size="sm"
										onClick={() =>
											openRecord({ kind: "contact", id: contact.id })
										}
									>
										{contactDisplayName(contact) || contact.email || "—"}
									</Button>
								),
								badge:
									contact.id === company.primaryContactId ? (
										<Badge variant="tag">
											{localizeUiText(language, "主", "Primary")}
										</Badge>
									) : undefined,
								actions: (
									<>
										<CustomerComposeButton
											icon
											recipients={[
												{
													email: contact.email,
													name: contactDisplayName(contact) || null,
												},
											]}
										/>
										<ContactQuickMenu
											companyId={company.id}
											contactId={contact.id}
											isPrimary={contact.id === company.primaryContactId}
											canUpdate={permission.can("update")}
											disabledReason={permission.reason}
											onOpen={() =>
												openRecord({ kind: "contact", id: contact.id })
											}
										/>
									</>
								),
								fields: [
									{ label: t("contact.email"), value: contact.email },
									{
										label: localizeUiText(language, "职位", "Title"),
										value: contact.title,
									},
								],
							}))}
						/>
					) : null}
				</DetailSheetMain>

				<DetailSheetRail>
					<DetailSheetSection
						collapsible
						title={localizeUiText(
							language,
							"公司常用信息",
							"Company information",
						)}
					>
						<DetailSheetProperties columns={2}>
							<CustomerPoolGroupField
								companyId={company.id}
								group={company.poolGroup}
							/>
							<CustomerFieldGate
								field={"shortName"}
								object="company"
								action="update"
							>
								<InlineField
									disabled={!permission.can("update")}
									disabledReason={permission.reason}
									label={
										language !== "en"
											? localizeUiText(language, "公司简称")
											: "Short name"
									}
									value={company.shortName}
									saving={isSaving("shortName")}
									onSave={(shortName) => save({ shortName })}
								/>
							</CustomerFieldGate>
							<CustomerFieldGate
								field={"customerNumber"}
								object="company"
								action="update"
							>
								<InlineField
									disabled={!permission.can("update")}
									disabledReason={permission.reason}
									label={
										language !== "en"
											? localizeUiText(language, "客户编号")
											: "Customer number"
									}
									value={company.customerNumber}
									saving={isSaving("customerNumber")}
									onSave={(customerNumber) => save({ customerNumber })}
								/>
							</CustomerFieldGate>
							<CustomerFieldGate
								field={"name"}
								object="company"
								action="update"
							>
								<InlineField
									disabled={!permission.can("update")}
									disabledReason={permission.reason}
									label={t("company.name")}
									value={company.name}
									saving={isSaving("name")}
									onSave={(name) => name && save({ name })}
								/>
							</CustomerFieldGate>
							<CustomerFieldGate
								field={"domain"}
								object="company"
								action="update"
							>
								<InlineField
									disabled={!permission.can("update")}
									disabledReason={permission.reason}
									label={t("company.domain")}
									value={company.domain}
									type="url"
									saving={isSaving("domain")}
									onSave={(domain) => save({ domain })}
								/>
							</CustomerFieldGate>
							<CustomerFieldGate
								field={"website"}
								object="company"
								action="update"
							>
								<InlineField
									disabled={!permission.can("update")}
									disabledReason={permission.reason}
									label={t("company.website")}
									value={company.website}
									type="url"
									saving={isSaving("website")}
									onSave={(website) => save({ website })}
								/>
							</CustomerFieldGate>
							<CustomerFieldGate
								field={"customerType"}
								object="company"
								action="update"
							>
								<InlineSelectField
									disabled={!permission.can("update")}
									disabledReason={permission.reason}
									label={
										language !== "en"
											? localizeUiText(language, "客户分类")
											: "Classification"
									}
									value={company.customerType}
									options={customerTypeOptions}
									onSave={(customerType) => save({ customerType })}
								/>
							</CustomerFieldGate>
							<CustomerFieldGate
								field={"businessType"}
								object="company"
								action="update"
							>
								<DetailSheetProperty
									label={
										language !== "en"
											? localizeUiText(language, "客户类型")
											: "Business type"
									}
								>
									<CustomerBusinessTypePicker
										value={company.businessType}
										disabled={!permission.can("update") || update.isPending}
										onChange={(value) =>
											save({ businessTypeId: value?.id ?? null })
										}
									/>
								</DetailSheetProperty>
							</CustomerFieldGate>
							<CustomerFieldGate
								field={"customerStage"}
								object="company"
								action="update"
							>
								<DetailSheetProperty
									label={
										language !== "en"
											? localizeUiText(language, "客户阶段")
											: "Customer stage"
									}
								>
									<CustomerStagePicker
										value={company.customerStage}
										disabled={!permission.can("update") || update.isPending}
										onChange={(value) =>
											save({ customerStageId: value?.id ?? null })
										}
									/>
								</DetailSheetProperty>
							</CustomerFieldGate>
							<DetailSheetProperty
								label={
									language !== "en"
										? localizeUiText(language, "客户分组")
										: "Customer groups"
								}
							>
								<CustomerFieldGate field="customerGroups" object="company">
									<CustomerGroupEditor
										companyId={company.id}
										groups={company.groups}
									/>
								</CustomerFieldGate>
							</DetailSheetProperty>
							<DetailSheetProperty
								label={
									language !== "en"
										? localizeUiText(language, "资源共享")
										: "Resource sharing"
								}
							>
								<CustomerResourceSharing
									key={company.id}
									companyId={company.id}
								/>
							</DetailSheetProperty>
							<CustomerFieldGate
								field={"customerStarRating"}
								object="company"
								action="update"
							>
								<DetailSheetProperty
									label={
										language !== "en"
											? localizeUiText(language, "客户星级")
											: "Customer rating"
									}
								>
									<StarRating
										label={
											language !== "en"
												? localizeUiText(language, "客户星级")
												: "Customer rating"
										}
										value={company.customerStarRating}
										disabled={!permission.can("update") || update.isPending}
										onValueChange={(customerStarRating) =>
											update.mutate({
												id: company.id,
												data: { customerStarRating },
											})
										}
									/>
								</DetailSheetProperty>
							</CustomerFieldGate>
							<DetailSheetProperty
								label={
									language !== "en"
										? localizeUiText(language, "客户标签")
										: "Customer tags"
								}
							>
								<CustomerFieldGate field="customerTags" object="company">
									<CustomerTagEditor
										companyId={company.id}
										tags={company.tags}
										display="chips"
									/>
								</CustomerFieldGate>
							</DetailSheetProperty>
							<CustomerFieldGate
								field={"leadSource"}
								object="company"
								action="update"
							>
								<DetailSheetProperty label={t("company.leadSource")}>
									<CustomerSourcePicker
										target={
											company.customerType === "LEAD" ? "LEAD" : "CUSTOMER"
										}
										value={company.leadSource}
										preserveCurrent
										commitOnBlur
										disabled={
											!permission.can("update") || isSaving("leadSource")
										}
										onChange={(leadSource) => save({ leadSource })}
									/>
									{company.additionalLeadSources?.length ? (
										<p className="mt-1 text-sm text-muted-foreground">
											{company.additionalLeadSources.join("、")}
										</p>
									) : null}
								</DetailSheetProperty>
							</CustomerFieldGate>
						</DetailSheetProperties>
					</DetailSheetSection>
					<DetailSheetSection
						collapsible
						defaultOpen={false}
						title={localizeUiText(
							language,
							"公司其他信息",
							"Additional company information",
						)}
					>
						<DetailSheetProperties columns={2}>
							<CustomerFieldGate
								field={"purchaseIntent"}
								object="company"
								action="update"
							>
								<InlineSelectField
									disabled={
										!permission.can("update") || isSaving("purchaseIntent")
									}
									disabledReason={permission.reason}
									label={
										language !== "en"
											? localizeUiText(language, "采购意向")
											: "Purchase intent"
									}
									value={company.purchaseIntent ?? UNASSIGNED}
									options={[
										{
											value: UNASSIGNED,
											label:
												language !== "en"
													? localizeUiText(language, "未设置")
													: "Not set",
										},
										...customerPurchaseIntentOptions(language),
									]}
									onSave={(value) =>
										value === UNASSIGNED
											? save({ purchaseIntent: null })
											: isCustomerPurchaseIntent(value)
												? save({ purchaseIntent: value })
												: Promise.resolve()
									}
								/>
							</CustomerFieldGate>
							<CustomerFieldGate
								field={"annualPurchaseBand"}
								object="company"
								action="update"
							>
								<InlineSelectField
									disabled={
										!permission.can("update") || isSaving("annualPurchaseBand")
									}
									disabledReason={permission.reason}
									label={
										language !== "en"
											? localizeUiText(language, "年采购额")
											: "Annual purchases"
									}
									value={company.annualPurchaseBand ?? UNASSIGNED}
									options={[
										{
											value: UNASSIGNED,
											label:
												language !== "en"
													? localizeUiText(language, "未设置")
													: "Not set",
										},
										...customerAnnualPurchaseOptions(language),
									]}
									onSave={(value) =>
										value === UNASSIGNED
											? save({ annualPurchaseBand: null })
											: isCustomerAnnualPurchaseBand(value)
												? save({ annualPurchaseBand: value })
												: Promise.resolve()
									}
								/>
							</CustomerFieldGate>
							<CustomerFieldGate
								field={"mainProductCategoryIds"}
								object="company"
								action="update"
							>
								<DetailSheetProperty
									label={
										language !== "en"
											? localizeUiText(language, "主营产品")
											: "Main products"
									}
								>
									<CustomerMainProductsField
										companyId={company.id}
										values={company.mainProductCategoryIds}
										selections={company.mainProducts}
									/>
								</DetailSheetProperty>
							</CustomerFieldGate>
							<CustomerFieldGate
								field={"productInterest"}
								object="company"
								action="update"
							>
								<InlineField
									disabled={!permission.can("update")}
									disabledReason={permission.reason}
									label={t("company.productInterest")}
									value={company.productInterest}
									saving={isSaving("productInterest")}
									onSave={(productInterest) => save({ productInterest })}
								/>
							</CustomerFieldGate>
							<CustomerFieldGate
								field={"targetMarkets"}
								object="company"
								action="update"
							>
								<InlineField
									disabled={!permission.can("update")}
									disabledReason={permission.reason}
									label={t("company.targetMarkets")}
									value={company.targetMarkets}
									saving={isSaving("targetMarkets")}
									onSave={(targetMarkets) => save({ targetMarkets })}
								/>
							</CustomerFieldGate>
							<CustomerFieldGate
								field={"phone"}
								object="company"
								action="update"
							>
								<InlineField
									disabled={!permission.can("update")}
									disabledReason={permission.reason}
									label={t("common.phone")}
									value={company.phone}
									type="tel"
									saving={isSaving("phone")}
									onSave={(phone) => save({ phone })}
								/>
							</CustomerFieldGate>
							<CustomerFieldGate field={"fax"} object="company" action="update">
								<InlineField
									disabled={!permission.can("update")}
									disabledReason={permission.reason}
									label={
										language !== "en" ? localizeUiText(language, "传真") : "Fax"
									}
									value={company.fax}
									type="tel"
									saving={isSaving("fax")}
									onSave={(fax) => save({ fax })}
								/>
							</CustomerFieldGate>
							<CustomerFieldGate
								field={"email"}
								object="company"
								action="update"
							>
								<InlineField
									disabled={!permission.can("update")}
									disabledReason={permission.reason}
									label={t("common.email")}
									value={company.email}
									type="email"
									saving={isSaving("email")}
									onSave={(email) => save({ email })}
								/>
							</CustomerFieldGate>
							<CustomerFieldGate
								field={"city"}
								object="company"
								action="update"
							>
								<InlineField
									disabled={!permission.can("update")}
									disabledReason={permission.reason}
									label={t("company.city")}
									value={company.city}
									saving={isSaving("city")}
									onSave={(city) => save({ city })}
								/>
							</CustomerFieldGate>
							<CustomerFieldGate
								field={"country"}
								object="company"
								action="update"
							>
								<InlineField
									disabled={!permission.can("update")}
									disabledReason={permission.reason}
									label={t("company.country")}
									value={company.country}
									saving={isSaving("country")}
									onSave={(country) => save({ country })}
								/>
							</CustomerFieldGate>
							<CustomerFieldGate
								field={"timezone"}
								object="company"
								action="update"
							>
								<InlineSelectField
									disabled={!permission.can("update")}
									disabledReason={permission.reason}
									label={t("company.timezone")}
									value={company.timezone ?? UNASSIGNED}
									options={[
										{ value: UNASSIGNED, label: t("common.unassigned") },
										...timezoneOptions(),
									]}
									onSave={(timezone) =>
										save({
											timezone: timezone === UNASSIGNED ? null : timezone,
										})
									}
								/>
							</CustomerFieldGate>
							{localZone ? (
								<DetailSheetProperty label={t("company.localTime")}>
									<span className="tabular-nums">
										{buyerLocalTime(localZone.timeZone, locale)}
										{localZone.inferred ? t("company.localTimeInferred") : ""}
									</span>
								</DetailSheetProperty>
							) : null}
						</DetailSheetProperties>
						<CompanyAddressField
							key={`${company.id}:${company.address ?? ""}`}
							companyId={company.id}
							address={company.address}
						/>
					</DetailSheetSection>
					<DetailSheetSection
						collapsible
						title={localizeUiText(
							language,
							"跟进信息",
							"Follow-up information",
						)}
					>
						<DetailSheetProperties columns={2}>
							<CustomerFieldGate
								field={"owner"}
								object="company"
								action="update"
							>
								<InlineSelectField
									disabled={
										!permission.can("update") || !permission.can("assign")
									}
									disabledReason={permission.reason}
									label={t("common.owner")}
									value={company.owner?.id ?? UNASSIGNED}
									options={[
										{ value: UNASSIGNED, label: t("common.unassigned") },
										...(users.data ?? []).map((user) => ({
											value: user.id,
											label: user.name,
										})),
									]}
									onSave={(ownerId) =>
										save({ ownerId: ownerId === UNASSIGNED ? null : ownerId })
									}
								/>
							</CustomerFieldGate>
						</DetailSheetProperties>
					</DetailSheetSection>
					<DetailSheetSection
						collapsible
						defaultOpen={false}
						title={localizeUiText(language, "系统信息", "System information")}
					>
						<DetailSheetProperties columns={2}>
							<DetailSheetProperty
								label={localizeUiText(language, "创建时间", "Created at")}
							>
								{new Intl.DateTimeFormat(locale, {
									dateStyle: "medium",
									timeStyle: "short",
								}).format(new Date(company.createdAt))}
							</DetailSheetProperty>
							<DetailSheetProperty
								label={localizeUiText(language, "创建来源", "Record source")}
							>
								{company.source || "—"}
							</DetailSheetProperty>
						</DetailSheetProperties>
					</DetailSheetSection>

					<DetailSheetPending
						fields={pendingFields(company).map((key) => t(key))}
						running={isEnriching(company.enrichmentStatus, company.queued)}
					/>

					{hasCompanyLinks(company) ? (
						<DetailSheetSection title={t("detail.links")}>
							<CompanySocials company={company} />
						</DetailSheetSection>
					) : null}
				</DetailSheetRail>
			</DetailSheetSplit>
		</DetailSheetBody>
	);
}

function CompanyContacts({
	company,
	adding,
	onAdd,
	onDone,
}: {
	company: Company;
	adding: boolean;
	onAdd: () => void;
	onDone: () => void;
}) {
	const { t } = useLanguage();
	const contactColumns = [
		{ srLabel: t("contact.primary"), width: "w-10", className: "pl-5" },
		{ header: t("contact.name"), width: "w-[28%]" },
		{ header: t("contact.titleField"), width: "w-[24%]" },
		{ header: t("contact.email"), width: "w-[26%]" },
		{ header: t("contact.owner"), width: "w-[22%]" },
	];
	const trpc = useTRPC();
	const cache = useCrmCache();
	const openRecord = useOpenRecord();

	const setPrimary = useMutation(
		trpc.companies.setPrimaryContact.mutationOptions({
			onSuccess: () => cache.company(company.id),
			onError: (error) => toast.error(error.message),
		}),
	);

	const form = adding ? (
		<QuickAddContact
			companyId={company.id}
			ownerId={company.owner?.id ?? null}
			onDone={onDone}
		/>
	) : null;

	if (company.contacts.length === 0) {
		return (
			<>
				{form}
				{adding ? null : (
					<DetailSheetEmpty
						icon={UserMultiple}
						title={t("detail.noContacts")}
						description={t("company.noContactsDescription", {
							name: company.name,
						})}
						action={
							<Button variant="outline" size="sm" onClick={onAdd}>
								<Icon icon={Add} data-icon="inline-start" />
								{t("contact.add")}
							</Button>
						}
					/>
				)}
			</>
		);
	}

	return (
		<>
			{form}
			<SimpleTable variant="panel" columns={contactColumns}>
				{company.contacts.map((contact) => {
					const isPrimary = contact.id === company.primaryContactId;
					return (
						<SimpleTableRow
							key={contact.id}
							clickable
							onClick={() => openRecord({ kind: "contact", id: contact.id })}
						>
							<TableCell className="w-10 py-2.5 pl-5">
								<Tooltip>
									<TooltipTrigger asChild>
										<Button
											variant="ghost"
											size="icon-xs"
											aria-pressed={isPrimary}
											disabled={isPrimary || setPrimary.isPending}
											onClick={(event) => {
												event.stopPropagation();
												setPrimary.mutate({
													companyId: company.id,
													contactId: contact.id,
												});
											}}
										>
											<Icon icon={isPrimary ? StarFilled : Star} />
											<span className="sr-only">
												{isPrimary
													? t("contact.primary")
													: t("contact.makePrimary")}
											</span>
										</Button>
									</TooltipTrigger>
									<TooltipContent>
										{isPrimary
											? t("contact.primary")
											: t("contact.makePrimary")}
									</TooltipContent>
								</Tooltip>
							</TableCell>
							<TableCell className="truncate px-3 py-2.5 font-medium">
								<span className="flex min-w-0 items-center gap-2">
									<PersonAvatar
										src={contact.imageUrl}
										name={contactDisplayName(contact)}
										email={contact.email}
										size="sm"
									/>
									<span className="truncate">
										{contactDisplayName(contact) || "—"}
									</span>
								</span>
							</TableCell>
							<TableCell className="truncate px-3 py-2.5">
								{contact.title ?? <EmptyCellValue />}
							</TableCell>
							<TableCell className="truncate px-3 py-2.5 text-muted-foreground">
								{contact.email ?? <EmptyCellValue />}
							</TableCell>
							<TableCell className="px-3 py-2.5">
								<OwnerCell owner={contact.owner} />
							</TableCell>
						</SimpleTableRow>
					);
				})}

				<AddRow
					label={t("contact.add")}
					columns={contactColumns.length}
					onClick={onAdd}
				/>
			</SimpleTable>
		</>
	);
}

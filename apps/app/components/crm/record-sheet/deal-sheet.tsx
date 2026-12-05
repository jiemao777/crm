"use client";

import Email from "@carbon/icons-react/es/Email";
import Information from "@carbon/icons-react/es/Information";
import UserMultiple from "@carbon/icons-react/es/UserMultiple";
import { contactDisplayName } from "@crm/db/contact-display-name";
import { Badge } from "@crm/ui/components/badge";
import {
	CustomerSummary,
	CustomerSummaryAction,
} from "@crm/ui/components/customer-workspace";
import {
	DealHealthScore,
	DealLinkedMailLink,
	DealLinkedMailList,
} from "@crm/ui/components/deal-workspace";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
} from "@crm/ui/components/empty";
import { EmptyCellValue } from "@crm/ui/components/empty-cell";
import {
	EntityLogo,
	type EntityLogoTone,
} from "@crm/ui/components/entity-logo";
import { FormGrid } from "@crm/ui/components/form-layout";
import { PersonAvatar } from "@crm/ui/components/person-avatar";
import {
	RecordOverview,
	RecordOverviewSection,
	RecordSummaryEditor,
	RecordSummaryRow,
} from "@crm/ui/components/record-overview";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { formatMoney } from "@crm/ui/lib/format";
import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { AgentPanel } from "@/components/crm/agent-panel";
import { CustomerSourcePicker } from "@/components/crm/customer-source-picker";
import { DealStageIndicator } from "@/components/crm/deal-stage";
import {
	InlineDateField,
	InlineField,
	InlineSelectField,
	savingField,
} from "@/components/crm/inline-field";
import { InlinePickerField } from "@/components/crm/inline-picker-field";
import { OwnerCell } from "@/components/crm/owner-cell";
import { DealStageMenu } from "@/components/crm/stage-change";
import { StageStepper } from "@/components/crm/stage-stepper";
import { Timeline } from "@/components/crm/timeline/timeline";
import {
	DetailSheetBody,
	DetailSheetEmpty,
	DetailSheetProperties,
	DetailSheetProperty,
	DetailSheetSection,
	type DetailSheetTab,
} from "@/components/detail-sheet";
import { useLanguage } from "@/lib/i18n";
import { formatRelativeTime } from "@/lib/i18n-core";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";
import { OrdersPanel } from "./orders-panel";
import { QuotationPanel } from "./quotation-panel";
import { RecordActions } from "./record-actions";
import { RecordSheetFrame } from "./record-parts";
import {
	useOpenRecord,
	useRecordOrderFocus,
	useRecordSheetView,
} from "./record-stack";
import { SamplesPanel } from "./samples-panel";

type Deal = RouterOutputs["deals"]["byId"];

export function DealSheet({ dealId }: { dealId: string }) {
	const { t } = useLanguage();
	const trpc = useTRPC();
	const openRecord = useOpenRecord();
	const workspaceUrl = useWorkspaceUrl();
	const { tab, setTab } = useRecordSheetView("overview");
	const focusOrderId = useRecordOrderFocus();

	const query = useQuery(trpc.deals.byId.queryOptions({ id: dealId }));
	const deal = query.data;
	const focusOrders = useQuery({
		...trpc.deals.orders.queryOptions({ id: dealId }),
		enabled: Boolean(focusOrderId),
	});
	const focusOrder = focusOrderId
		? (focusOrders.data?.find((order) => order.id === focusOrderId) ?? null)
		: null;
	const title = focusOrder
		? [focusOrder.orderNumber, focusOrder.orderName].filter(Boolean).join(" · ")
		: (deal?.name ?? t("deal.inquiry"));
	const readOnly = deal?.company.poolState === "PUBLIC";
	const locked = (content: ReactNode) =>
		readOnly ? (
			<fieldset disabled className="contents">
				<p className="px-4 pt-4 text-muted-foreground text-sm">
					{t("deal.publicPoolReadOnly")}
				</p>
				{content}
			</fieldset>
		) : (
			content
		);

	const tabs: DetailSheetTab[] = deal
		? [
				{
					value: "overview",
					label: t("detail.overview"),
					content: locked(<DealOverview deal={deal} />),
				},
				{
					value: "contacts",
					label: t("detail.contacts"),
					count: deal.contacts.length,
					content: locked(<DealContacts deal={deal} />),
				},
				{
					value: "mail",
					label: "关联邮件",
					count: deal.emailThreads.length,
					content: deal.emailThreads.length ? (
						<DetailSheetBody>
							<DetailSheetSection title={"关联邮件"}>
								<DealLinkedMailList>
									{deal.emailThreads.map((thread) => (
										<DealLinkedMailLink key={thread.id}>
											<Link
												href={workspaceUrl(
													`/mail?thread=${encodeURIComponent(thread.id)}`,
												)}
											>
												<Email aria-hidden="true" />
												<span className="min-w-0 break-words">
													{thread.subject || "无主题"}
												</span>
											</Link>
										</DealLinkedMailLink>
									))}
								</DealLinkedMailList>
							</DetailSheetSection>
						</DetailSheetBody>
					) : (
						<DetailSheetEmpty
							icon={Email}
							title={"暂无可查看的关联邮件"}
							description={t("deal.linkedMailDescription")}
						/>
					),
				},
				{
					value: "quotations",
					label: t("detail.quotations"),
					count: deal.quotations.length,
					content: locked(<QuotationPanel inquiry={deal} />),
				},
				{
					value: "samples",
					label: t("detail.samples"),
					content: locked(<SamplesPanel dealId={deal.id} />),
				},
				{
					value: "orders",
					label: t("detail.orders"),
					content: locked(
						<OrdersPanel
							key={`orders-${focusOrderId ?? "none"}`}
							dealId={deal.id}
							companyId={deal.company.id}
							dealName={deal.name}
							initialOrderId={focusOrderId}
							readOnly={readOnly}
						/>,
					),
				},
				{
					value: "activity",
					label: t("detail.activity"),
					content: locked(<Timeline anchor={{ dealId: deal.id }} />),
				},
				{
					value: "agent",
					label: t("detail.agent"),
					content: <AgentPanel record={{ kind: "deal", id: deal.id }} />,
					keepMounted: true,
				},
			]
		: [];

	return (
		<RecordSheetFrame
			sidebar={deal ? <DealSummary deal={deal} /> : null}
			loading={query.isPending}
			error={query.error?.message ?? null}
			title={title}
			description={
				deal ? (
					readOnly ? (
						<span className="text-foreground">{deal.company.name}</span>
					) : (
						<button
							type="button"
							onClick={() =>
								openRecord({ kind: "company", id: deal.company.id })
							}
							className="text-foreground underline-offset-2 hover:underline"
						>
							{deal.company.name}
						</button>
					)
				) : undefined
			}
			media={
				deal ? (
					<EntityLogo
						src={deal.company.iconUrl}
						darkSrc={deal.company.iconDarkUrl}
						tone={deal.company.iconTone as EntityLogoTone | null | undefined}
						name={deal.company.name}
						size="lg"
					/>
				) : null
			}
			actions={
				deal && readOnly ? (
					<Badge variant="outline">{t("deal.publicPool")}</Badge>
				) : deal ? (
					<>
						<DealStageMenu
							dealId={deal.id}
							stage={deal.stage}
							variant="control"
						/>
						<RecordActions
							record={{ kind: "deal", id: deal.id }}
							name={deal.name}
							consequence={t("delete.inquiry", {
								company: deal.company.name,
								count: deal.contacts.length,
							})}
						/>
					</>
				) : null
			}
			tabs={tabs}
			tab={tab}
			onTabChange={setTab}
		/>
	);
}

function DealSummary({ deal }: { deal: Deal }) {
	const { language, locale, t } = useLanguage();
	const openRecord = useOpenRecord();
	return (
		<CustomerSummary
			title={t("deal.inquiry")}
			fields={[
				{ label: t("deal.no"), value: deal.inquiryNo },
				{
					label: t("deal.customer"),
					value:
						deal.company.poolState === "PUBLIC" ? (
							deal.company.name
						) : (
							<CustomerSummaryAction
								onClick={() =>
									openRecord({ kind: "company", id: deal.company.id })
								}
							>
								{deal.company.name}
							</CustomerSummaryAction>
						),
				},
				{
					label: t("deal.stage"),
					value: <DealStageIndicator stage={deal.stage} variant="badge" />,
				},
				{
					label: t("deal.amount"),
					value:
						deal.amountCents === null
							? null
							: formatMoney(deal.amountCents, deal.currency),
				},
				{
					label: t("deal.expectedOrder"),
					value: deal.expectedOrderDate
						? new Intl.DateTimeFormat(locale, {
								month: "short",
								day: "numeric",
								year: "numeric",
							}).format(new Date(`${deal.expectedOrderDate}T00:00:00`))
						: null,
				},
				{ label: t("deal.owner"), value: <OwnerCell owner={deal.owner} /> },
				{
					label: t("deal.inStage"),
					value: formatRelativeTime(deal.stageChangedAt, language),
				},
				{ label: t("deal.product"), value: deal.productSummary },
				{ label: t("deal.quantity"), value: deal.quantity },
			]}
		/>
	);
}

function DealOverview({ deal }: { deal: Deal }) {
	const permission = useAccess();
	const { language, locale, t } = useLanguage();
	const dateFormat = new Intl.DateTimeFormat(locale, {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
	const trpc = useTRPC();
	const cache = useCrmCache();

	const users = useQuery(trpc.users.list.queryOptions());
	const companies = useQuery(trpc.companies.options.queryOptions({ q: "" }));

	const update = useMutation(
		trpc.deals.update.mutationOptions({
			onSuccess: () => cache.deal(deal.id, { settle: "record" }),
			onError: (error) => toast.error(error.message),
		}),
	);

	const save = (data: Parameters<typeof update.mutate>[0]["data"]) =>
		update.mutate({ id: deal.id, data });

	const isSaving = savingField(update);
	const forecast = deal.forecastContextManual ?? deal.forecastContext;
	const readOnly =
		deal.company.poolState === "PUBLIC" || !permission.can("company", "update");

	return (
		<DetailSheetBody>
			<RecordOverview>
				<RecordOverviewSection title={t("deal.inquiryStage")}>
					<StageStepper
						dealId={deal.id}
						stage={deal.stage}
						disabled={readOnly}
					/>

					{deal.closedReason ? (
						<DetailSheetProperties>
							<DetailSheetProperty label={t("deal.closedAt")}>
								{deal.closedAt ? (
									dateFormat.format(new Date(deal.closedAt))
								) : (
									<EmptyCellValue />
								)}
							</DetailSheetProperty>
							<DetailSheetProperty label={t("deal.closedReason")} wide>
								{deal.closedReason}
							</DetailSheetProperty>
						</DetailSheetProperties>
					) : null}
				</RecordOverviewSection>
				{deal.score === null && !deal.scoreSummary && !forecast ? (
					<RecordOverviewSection compact>
						<RecordSummaryRow>
							<Empty size="compact">
								<EmptyHeader>
									<EmptyMedia variant="icon">
										<Information aria-hidden="true" />
									</EmptyMedia>
									<EmptyDescription>暂无健康度评分和进展摘要</EmptyDescription>
								</EmptyHeader>
							</Empty>
							{!readOnly ? (
								<RecordSummaryEditor label="补充进展摘要">
									<InlineField
										presentation="text"
										disabled={readOnly}
										label={t("deal.forecastOverride")}
										value={deal.forecastContextManual}
										saving={isSaving("forecastContextManual")}
										onSave={(forecastContextManual) =>
											save({
												forecastContextManual: forecastContextManual || null,
											})
										}
									/>
								</RecordSummaryEditor>
							) : null}
						</RecordSummaryRow>
					</RecordOverviewSection>
				) : (
					<>
						<RecordOverviewSection title={t("deal.health")}>
							{deal.score === null ? (
								<p className="text-muted-foreground text-sm">
									{t("deal.noScore")}
								</p>
							) : (
								<div className="flex flex-col gap-1.5">
									<div className="flex items-baseline gap-1.5">
										<DealHealthScore score={deal.score} />
										{deal.scoredAt ? (
											<span className="ml-auto text-muted-foreground text-xs">
												{formatRelativeTime(deal.scoredAt, language)}
											</span>
										) : null}
									</div>
									{deal.scoreSummary ? (
										<p className="text-muted-foreground text-sm/6">
											{deal.scoreSummary}
										</p>
									) : null}
								</div>
							)}
						</RecordOverviewSection>
						<RecordOverviewSection title={t("deal.forecast")}>
							{forecast ? (
								<div className="flex flex-col gap-1.5">
									<p className="whitespace-pre-wrap text-sm/6">{forecast}</p>
									<div className="flex items-center gap-2">
										{deal.forecastContextManual ? (
											<Badge variant="secondary">{t("deal.manual")}</Badge>
										) : deal.forecastUpdatedAt ? (
											<span className="text-muted-foreground text-xs">
												{formatRelativeTime(deal.forecastUpdatedAt, language)}
											</span>
										) : null}
									</div>
								</div>
							) : (
								<p className="text-muted-foreground text-sm">
									{t("deal.noForecast")}
								</p>
							)}
							<DetailSheetProperties>
								<InlineField
									presentation="text"
									disabled={readOnly}
									label={t("deal.forecastOverride")}
									value={deal.forecastContextManual}
									saving={isSaving("forecastContextManual")}
									onSave={(forecastContextManual) =>
										save({
											forecastContextManual: forecastContextManual || null,
										})
									}
								/>
							</DetailSheetProperties>
						</RecordOverviewSection>
					</>
				)}
				<RecordOverviewSection title="基本信息">
					<FormGrid>
						<InlineField
							presentation="text"
							disabled={readOnly}
							label={t("common.name")}
							value={deal.name}
							saving={isSaving("name")}
							onSave={(name) => name && save({ name })}
						/>
						<InlinePickerField
							label={t("company.leadSource")}
							value={deal.leadSource}
							disabled={readOnly}
							saving={isSaving("leadSource")}
						>
							{({ id, finish }) => (
								<CustomerSourcePicker
									id={id}
									target="DEAL"
									value={deal.leadSource}
									preserveCurrent
									commitOnBlur
									disabled={
										!permission.can("company", "update") ||
										isSaving("leadSource")
									}
									onChange={(leadSource) => save({ leadSource })}
									onEditingEnd={finish}
								/>
							)}
						</InlinePickerField>
						{!readOnly ? (
							<InlineField
								presentation="text"
								disabled={readOnly}
								label={t("deal.amount")}
								value={
									deal.amountCents === null
										? null
										: String(deal.amountCents / 100)
								}
								placeholder="例如：24000"
								saving={isSaving("amountCents")}
								onSave={(next) => {
									if (next === "") return save({ amountCents: null });
									const parsed = Number.parseFloat(next);
									if (!Number.isFinite(parsed) || parsed < 0) {
										toast.error(t("deal.invalidAmount"));
										return;
									}
									save({ amountCents: Math.round(parsed * 100) });
								}}
								render={(value) =>
									formatMoney(Math.round(Number(value) * 100), deal.currency)
								}
							/>
						) : null}
						<InlineField
							presentation="text"
							disabled={readOnly}
							label={t("deal.currency")}
							value={deal.currency}
							saving={isSaving("currency")}
							onSave={(currency) => {
								if (currency.length !== 3) {
									toast.error(t("deal.invalidCurrency"));
									return;
								}
								save({ currency: currency.toUpperCase() });
							}}
						/>
						{!readOnly ? (
							<InlineField
								presentation="text"
								disabled={readOnly}
								label={t("deal.product")}
								value={deal.productSummary}
								placeholder="输入产品或分类"
								saving={isSaving("productSummary")}
								onSave={(productSummary) => save({ productSummary })}
							/>
						) : null}
						{!readOnly ? (
							<InlineField
								presentation="text"
								disabled={readOnly}
								label={t("deal.quantity")}
								value={deal.quantity}
								placeholder="例如：500"
								saving={isSaving("quantity")}
								onSave={(quantity) => save({ quantity })}
							/>
						) : null}
						{!readOnly ? (
							<InlineDateField
								presentation="text"
								disabled={readOnly}
								label={t("deal.expectedOrder")}
								value={deal.expectedOrderDate}
								saving={isSaving("expectedOrderDate")}
								onSave={(next) => save({ expectedOrderDate: next || null })}
							/>
						) : null}
						{!readOnly ? (
							<InlineSelectField
								presentation="text"
								disabled={readOnly}
								label={t("common.company")}
								value={deal.company.id}
								displayValue={deal.company.name}
								options={(companies.data ?? []).map((company) => ({
									value: company.id,
									label: company.name,
								}))}
								onSave={(companyId) => save({ companyId })}
							/>
						) : null}
						{!readOnly ? (
							<InlineSelectField
								presentation="text"
								disabled={readOnly}
								label={t("common.owner")}
								value={deal.owner.id}
								displayValue={deal.owner.name}
								options={(users.data ?? []).map((user) => ({
									value: user.id,
									label: user.name,
								}))}
								onSave={(ownerId) => save({ ownerId })}
							/>
						) : null}
					</FormGrid>
				</RecordOverviewSection>
				<RecordOverviewSection title="贸易条款">
					<FormGrid>
						<InlineSelectField
							presentation="text"
							disabled={readOnly}
							label={t("deal.incoterm")}
							value={deal.incoterm ?? "NONE"}
							displayValue={deal.incoterm === "OTHER" ? "其他" : deal.incoterm}
							options={[
								{ value: "NONE", label: t("common.notSet") },
								...(
									["EXW", "FOB", "CFR", "CIF", "DAP", "DDP", "OTHER"] as const
								).map((value) => ({
									value,
									label: value === "OTHER" ? "其他" : value,
								})),
							]}
							onSave={(incoterm) =>
								save({
									incoterm: incoterm === "NONE" ? null : (incoterm as never),
								})
							}
						/>
						<InlineField
							presentation="text"
							disabled={readOnly}
							label={t("deal.destination")}
							value={deal.destinationPort}
							placeholder="输入港口或目的地"
							saving={isSaving("destinationPort")}
							onSave={(destinationPort) => save({ destinationPort })}
						/>
						<InlineField
							presentation="text"
							disabled={readOnly}
							label={t("deal.paymentTerms")}
							value={deal.paymentTerms}
							placeholder="例如：30% 电汇定金"
							saving={isSaving("paymentTerms")}
							onSave={(paymentTerms) => save({ paymentTerms })}
						/>
					</FormGrid>
				</RecordOverviewSection>
			</RecordOverview>
		</DetailSheetBody>
	);
}

function DealContacts({ deal }: { deal: Deal }) {
	const { t } = useLanguage();
	const contactColumns = [
		{ header: t("contact.name"), width: "w-[30%]", className: "pl-5" },
		{ header: t("deal.role"), width: "w-[20%]" },
		{ header: t("contact.titleField"), width: "w-[25%]" },
		{ header: t("contact.email"), width: "w-[25%]" },
	];
	const openRecord = useOpenRecord();

	if (deal.contacts.length === 0) {
		return (
			<DetailSheetEmpty
				icon={UserMultiple}
				title={t("deal.noContacts")}
				description={t("deal.noContactsDescription", {
					name: deal.company.name,
				})}
			/>
		);
	}

	return (
		<SimpleTable variant="panel" columns={contactColumns}>
			{deal.contacts.map((contact) => (
				<SimpleTableRow
					key={contact.id}
					clickable
					onClick={() => openRecord({ kind: "contact", id: contact.id })}
				>
					<TableCell className="truncate py-2.5 pr-3 pl-5 font-medium">
						<span className="flex min-w-0 items-center gap-2">
							<PersonAvatar
								src={contact.imageUrl}
								name={contactDisplayName(contact)}
								email={contact.email}
								size="sm"
							/>
							<span className="truncate">
								{contactDisplayName(contact) || <EmptyCellValue />}
							</span>
						</span>
					</TableCell>
					<TableCell className="truncate px-3 py-2.5">
						{contact.role ?? <EmptyCellValue />}
					</TableCell>
					<TableCell className="truncate px-3 py-2.5 text-muted-foreground">
						{contact.title ?? <EmptyCellValue />}
					</TableCell>
					<TableCell className="truncate px-3 py-2.5 text-muted-foreground">
						{contact.email ?? <EmptyCellValue />}
					</TableCell>
				</SimpleTableRow>
			))}
		</SimpleTable>
	);
}

"use client";

import Star from "@carbon/icons-react/es/Star";
import {
	Accordion,
	AccordionContent,
	AccordionItem,
	AccordionTrigger,
} from "@crm/ui/components/accordion";
import { Button } from "@crm/ui/components/button";
import { CustomerSummary } from "@crm/ui/components/customer-workspace";
import { EmptyCellValue } from "@crm/ui/components/empty-cell";
import {
	EntityLogo,
	type EntityLogoTone,
} from "@crm/ui/components/entity-logo";
import { Icon } from "@crm/ui/components/icon";
import { PersonAvatar } from "@crm/ui/components/person-avatar";
import { StatusIndicator } from "@crm/ui/components/status-indicator";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AgentPanel } from "@/components/crm/agent-panel";
import { contactName } from "@/components/crm/contact-name";
import { CustomFieldsPanel } from "@/components/crm/custom-fields-panel";
import { CustomerComposeButton } from "@/components/crm/customer-compose-button";
import { useCustomerDuplicateConfirmation } from "@/components/crm/customer-duplicate-confirmation";
import { ContactEnrichmentAction } from "@/components/crm/enrichment-actions";
import {
	ENRICHMENT_POLL_MS,
	EnrichmentIndicator,
	isEnriching,
} from "@/components/crm/enrichment-status";
import {
	FactSuggestion,
	factsByField,
	provenanceFor,
} from "@/components/crm/facts";
import {
	InlineField,
	InlineSelectField,
	savingField,
} from "@/components/crm/inline-field";
import { OwnerCell } from "@/components/crm/owner-cell";
import { RecordAgentInsight } from "@/components/crm/record-agent-insight";
import { ContactSocials, hasContactLinks } from "@/components/crm/social-links";
import { Timeline } from "@/components/crm/timeline/timeline";
import {
	DetailSheetBody,
	DetailSheetProperties,
	DetailSheetProperty,
	DetailSheetProse,
	DetailSheetSection,
	DetailSheetStat,
	DetailSheetStats,
	type DetailSheetTab,
} from "@/components/detail-sheet";
import { useLanguage } from "@/lib/i18n";
import { formatRelativeTime } from "@/lib/i18n-core";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterInputs, RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useRecordAccess } from "@/lib/use-access";
import {
	CustomerFieldGate,
	useCustomerFields,
} from "@/lib/use-customer-fields";
import { BuiltinFieldNotice } from "../customer-builtin-field-inputs";
import { ContactNotesField } from "./contact-notes-field";
import { RecordActions } from "./record-actions";
import { MetaLine, RecordSheetFrame } from "./record-parts";
import { useOpenRecord, useRecordSheetView } from "./record-stack";

type Contact = RouterOutputs["contacts"]["byId"];

const NONE = "none";

export function ContactSheet({ contactId }: { contactId: string }) {
	const { t, language } = useLanguage();
	const trpc = useTRPC();
	const cache = useCrmCache();
	const queryClient = useQueryClient();
	const permission = useRecordAccess("contact", contactId);
	const { tab, setTab } = useRecordSheetView("activity");

	const query = useQuery({
		...trpc.contacts.byId.queryOptions({ id: contactId }),
		refetchInterval: (current) => {
			const record = current.state.data;
			return record && isEnriching(record.enrichmentStatus, record.queued)
				? ENRICHMENT_POLL_MS
				: false;
		},
	});
	const contact =
		query.isError || !permission.can("read") ? undefined : query.data;

	const setPrimary = useMutation(
		trpc.companies.setPrimaryContact.mutationOptions({
			onSuccess: async () => {
				await cache.contact(contactId);
				toast.success(t("contact.primaryUpdated"));
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	const tabs: DetailSheetTab[] = contact
		? [
				{
					value: "overview",
					label: t("detail.overview"),
					content: <ContactOverview contact={contact} />,
				},
				{
					value: "activity",
					label: t("detail.activity"),
					content: <Timeline anchor={{ contactId: contact.id }} />,
				},
				{
					value: "custom-fields",
					label:
						language !== "en"
							? localizeUiText(language, "自定义字段")
							: "Custom fields",
					content: <CustomFieldsPanel target="CONTACT" id={contact.id} />,
				},
				{
					value: "agent",
					label: t("detail.agent"),
					content: <AgentPanel record={{ kind: "contact", id: contact.id }} />,
					keepMounted: true,
				},
			]
		: [];

	return (
		<RecordSheetFrame
			sidebar={
				contact ? (
					<div className="flex flex-col gap-4">
						<CustomerSummary
							title={t("customerWorkspace.summary")}
							fields={[
								{
									label: t("contact.company"),
									value: contact.company ? (
										<CompanyStat company={contact.company} />
									) : null,
								},
								{ label: t("contact.titleField"), value: contact.title },
								{
									label: t("contact.email"),
									value: contact.email ? (
										<a href={`mailto:${contact.email}`}>{contact.email}</a>
									) : null,
								},
								{
									label: t("contact.phone"),
									value: contact.phone ? (
										<a href={`tel:${contact.phone}`}>{contact.phone}</a>
									) : null,
								},
								{
									label: t("contact.owner"),
									value: <OwnerCell owner={contact.owner} />,
								},
							]}
						/>
						<RecordAgentInsight
							record={{ kind: "contact", id: contact.id }}
							brief={contact.brief}
							onOpen={() => setTab("agent")}
						/>
					</div>
				) : null
			}
			loading={query.isPending}
			error={
				query.error?.message ??
				(query.data && !permission.can("read") ? permission.reason : null)
			}
			onRetry={() =>
				void Promise.all([
					query.refetch(),
					queryClient.refetchQueries({
						queryKey: trpc.access.recordPermissions.queryKey({
							resource: "contact",
							recordId: contactId,
						}),
						exact: true,
					}),
				])
			}
			title={
				contact
					? contactName(contact) || t("contact.title")
					: t("contact.title")
			}
			description={
				contact ? (
					<MetaLine parts={[contact.title, contact.company?.name]} />
				) : undefined
			}
			note={
				contact ? (
					<>
						{contact.isPrimaryContact ? (
							<StatusIndicator
								tone="success"
								label={t("contact.primaryAt", {
									company: contact.company?.name ?? t("contact.thisCompany"),
								})}
							/>
						) : null}
						{contact.enrichmentStatus !== "COMPLETE" ? (
							<EnrichmentIndicator
								status={contact.enrichmentStatus}
								queued={contact.queued}
								title={contact.enrichmentError}
							/>
						) : null}
					</>
				) : null
			}
			media={
				<PersonAvatar
					src={contact?.imageUrl}
					name={contact ? contactName(contact) : "?"}
					email={contact?.email}
					size="lg"
				/>
			}
			actions={
				contact ? (
					<>
						<ContactEnrichmentAction contactId={contact.id} />
						<CustomerComposeButton
							key={`compose-${contact.id}`}
							recipients={[
								{ email: contact.email, name: contactName(contact) || null },
							]}
						/>
						{contact.company && !contact.isPrimaryContact ? (
							<Button
								variant="outline"
								size="sm"
								disabled={setPrimary.isPending}
								onClick={() =>
									setPrimary.mutate({
										companyId: contact.company?.id ?? "",
										contactId: contact.id,
									})
								}
							>
								<Icon icon={Star} data-icon="inline-start" />
								<span className="hidden sm:inline">
									{t("contact.makePrimary")}
								</span>
							</Button>
						) : null}
						<RecordActions
							record={{ kind: "contact", id: contact.id }}
							name={contactName(contact)}
							consequence={[
								t("delete.contact"),
								contact.email
									? t("delete.contactEmail", { email: contact.email })
									: "",
							]
								.filter(Boolean)
								.join(" ")}
						/>
					</>
				) : null
			}
			stats={
				contact ? (
					<DetailSheetStats>
						<DetailSheetStat label={t("contact.company")}>
							{contact.company ? (
								<CompanyStat company={contact.company} />
							) : (
								<EmptyCellValue />
							)}
						</DetailSheetStat>
						<DetailSheetStat label={t("contact.email")}>
							{contact.email ? (
								<a
									href={`mailto:${contact.email}`}
									className="underline-offset-2 hover:underline"
								>
									{contact.email}
								</a>
							) : (
								<EmptyCellValue />
							)}
						</DetailSheetStat>
						<DetailSheetStat label={t("contact.phone")}>
							{contact.phone ? (
								<a
									href={`tel:${contact.phone}`}
									className="underline-offset-2 hover:underline"
								>
									{contact.phone}
								</a>
							) : (
								<EmptyCellValue />
							)}
						</DetailSheetStat>
						<DetailSheetStat label={t("contact.owner")}>
							<OwnerCell owner={contact.owner} />
						</DetailSheetStat>
					</DetailSheetStats>
				) : null
			}
			tabs={tabs}
			tab={tab}
			onTabChange={setTab}
		/>
	);
}

function CompanyStat({
	company,
}: {
	company: NonNullable<Contact["company"]>;
}) {
	const openRecord = useOpenRecord();

	return (
		<button
			type="button"
			onClick={() => openRecord({ kind: "company", id: company.id })}
			className="flex min-w-0 items-center gap-2 underline-offset-2 hover:underline"
		>
			<EntityLogo
				src={company.iconUrl}
				darkSrc={company.iconDarkUrl}
				tone={company.iconTone as EntityLogoTone | null | undefined}
				name={company.name}
				size="xs"
			/>
			<span className="truncate">{company.name}</span>
		</button>
	);
}

function ContactOverview({ contact }: { contact: Contact }) {
	const fields = useCustomerFields();
	const { t, language } = useLanguage();
	const permission = useRecordAccess("contact", contact.id);
	const trpc = useTRPC();
	const cache = useCrmCache();

	const users = useQuery(trpc.users.list.queryOptions());
	const companies = useQuery(trpc.companies.options.queryOptions({ q: "" }));

	const { applied, proposed } = factsByField(contact.facts);

	const agentProps = (field: string) => {
		const fact = applied.get(field);
		const suggestion = proposed.get(field);
		return {
			provenance: fact ? provenanceFor(fact) : undefined,
			suggestion: suggestion ? (
				<FactSuggestion fact={suggestion} contactId={contact.id} />
			) : undefined,
		};
	};

	const duplicate = useCustomerDuplicateConfirmation<
		RouterInputs["contacts"]["update"]
	>((input, duplicateConfirmation) =>
		update.mutate({ ...input, data: { ...input.data, duplicateConfirmation } }),
	);
	const update = useMutation(
		trpc.contacts.update.mutationOptions({
			onSuccess: () => cache.contact(contact.id, { settle: "record" }),
			onError: (error, input) => {
				if (!duplicate.handle(error, input)) toast.error(error.message);
			},
		}),
	);

	const save = (data: Record<string, string | null>) =>
		update.mutate({ id: contact.id, data });

	const isSaving = savingField(update);

	return (
		<DetailSheetBody>
			{duplicate.dialog}
			<DetailSheetSection title={t("detail.details")}>
				<DetailSheetProperties>
					{fields.can("contact.seniority") && contact.seniority ? (
						<DetailSheetProperty label={t("contact.seniority")}>
							{contact.seniority}
						</DetailSheetProperty>
					) : null}
					{fields.can("contact.birthday") && contact.birthday ? (
						<DetailSheetProperty
							label={localizeUiText(language, "生日", "Birthday")}
						>
							{new Date(contact.birthday).toISOString().slice(0, 10)}
						</DetailSheetProperty>
					) : null}
					<CustomerFieldGate
						field="contact.nickname"
						object={
							contact.company?.poolState === "PUBLIC"
								? "customer_pool"
								: "company"
						}
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={t("contact.nickname")}
							value={contact.nickname}
							saving={isSaving("nickname")}
							onSave={(nickname) => save({ nickname })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="contact.facebookUrl"
						object={
							contact.company?.poolState === "PUBLIC"
								? "customer_pool"
								: "company"
						}
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label="Facebook"
							value={contact.facebookUrl}
							type="url"
							saving={isSaving("facebookUrl")}
							onSave={(facebookUrl) => save({ facebookUrl })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="contact.gender"
						object={
							contact.company?.poolState === "PUBLIC"
								? "customer_pool"
								: "company"
						}
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={
								language !== "en" ? localizeUiText(language, "性别") : "Gender"
							}
							value={contact.gender}
							saving={isSaving("gender")}
							onSave={(gender) => save({ gender })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="contact.firstName"
						object={
							contact.company?.poolState === "PUBLIC"
								? "customer_pool"
								: "company"
						}
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={t("contact.firstName")}
							value={contact.firstName}
							saving={isSaving("firstName")}
							onSave={(firstName) => firstName && save({ firstName })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="contact.lastName"
						object={
							contact.company?.poolState === "PUBLIC"
								? "customer_pool"
								: "company"
						}
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={t("contact.lastName")}
							value={contact.lastName}
							saving={isSaving("lastName")}
							onSave={(lastName) => save({ lastName })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="contact.title"
						object={
							contact.company?.poolState === "PUBLIC"
								? "customer_pool"
								: "company"
						}
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={t("contact.titleField")}
							value={contact.title}
							placeholder="Head of Security"
							saving={isSaving("title")}
							onSave={(title) => save({ title })}
							{...agentProps("title")}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="contact.email"
						object={
							contact.company?.poolState === "PUBLIC"
								? "customer_pool"
								: "company"
						}
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={t("contact.email")}
							value={contact.email}
							type="email"
							saving={isSaving("email")}
							onSave={(email) => save({ email })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="contact.phone"
						object={
							contact.company?.poolState === "PUBLIC"
								? "customer_pool"
								: "company"
						}
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label={t("contact.phone")}
							value={contact.phone}
							type="tel"
							saving={isSaving("phone")}
							onSave={(phone) => save({ phone })}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="contact.linkedinUrl"
						object={
							contact.company?.poolState === "PUBLIC"
								? "customer_pool"
								: "company"
						}
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label="LinkedIn"
							value={contact.linkedinUrl}
							type="url"
							saving={isSaving("linkedinUrl")}
							onSave={(linkedinUrl) => save({ linkedinUrl })}
							{...agentProps("linkedinUrl")}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="contact.twitterUrl"
						object={
							contact.company?.poolState === "PUBLIC"
								? "customer_pool"
								: "company"
						}
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label="X"
							value={contact.twitterUrl}
							type="url"
							saving={isSaving("twitterUrl")}
							onSave={(twitterUrl) => save({ twitterUrl })}
							{...agentProps("twitterUrl")}
						/>
					</CustomerFieldGate>
					<CustomerFieldGate
						field="contact.githubUrl"
						object={
							contact.company?.poolState === "PUBLIC"
								? "customer_pool"
								: "company"
						}
						action="update"
					>
						<InlineField
							disabled={!permission.can("update")}
							disabledReason={permission.reason}
							label="GitHub"
							value={contact.githubUrl}
							type="url"
							saving={isSaving("githubUrl")}
							onSave={(githubUrl) => save({ githubUrl })}
							{...agentProps("githubUrl")}
						/>
					</CustomerFieldGate>
					<InlineSelectField
						disabled={!permission.can("update")}
						disabledReason={permission.reason}
						label={t("contact.company")}
						value={contact.company?.id ?? NONE}
						options={[
							{ value: NONE, label: t("common.noCompany") },
							...(companies.data ?? []).map((company) => ({
								value: company.id,
								label: company.name,
							})),
						]}
						onSave={(companyId) =>
							save({ companyId: companyId === NONE ? null : companyId })
						}
					/>
					<InlineSelectField
						disabled={!permission.can("update") || !permission.can("assign")}
						disabledReason={permission.reason}
						label={t("contact.owner")}
						value={contact.owner?.id ?? NONE}
						options={[
							{ value: NONE, label: t("common.unassigned") },
							...(users.data ?? []).map((user) => ({
								value: user.id,
								label: user.name,
							})),
						]}
						onSave={(ownerId) =>
							save({ ownerId: ownerId === NONE ? null : ownerId })
						}
					/>
				</DetailSheetProperties>
				<BuiltinFieldNotice
					fields={fields.missingBuiltin("contact", contact)}
					editing
				/>
				<CustomerFieldGate
					field="contact.notes"
					object={
						contact.company?.poolState === "PUBLIC"
							? "customer_pool"
							: "company"
					}
					action="update"
				>
					<ContactNotesField
						key={`${contact.id}:${contact.notes ?? ""}`}
						contactId={contact.id}
						notes={contact.notes}
					/>
				</CustomerFieldGate>
			</DetailSheetSection>

			{contact.brief ? <Background brief={contact.brief} /> : null}

			<WeKnowThem
				relationship={contact.relationship}
				contactName={contactName(contact)}
			/>

			{hasContactLinks(contact) ? (
				<DetailSheetSection title={t("detail.links")}>
					<ContactSocials contact={contact} />
				</DetailSheetSection>
			) : null}
		</DetailSheetBody>
	);
}

function Background({ brief }: { brief: NonNullable<Contact["brief"]> }) {
	const { locale, t } = useLanguage();
	const dateFormat = new Intl.DateTimeFormat(locale, {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
	const sections = brief.sections;
	const previous = sections.previousRoles ?? [];

	const lines = [
		{ label: t("contact.currentRole"), value: sections.currentRole },
		{ label: t("contact.tenure"), value: sections.tenure },
		{ label: t("contact.seniority"), value: sections.seniority },
		{ label: t("contact.function"), value: sections.function },
		{ label: t("contact.based"), value: sections.location },
	].filter((line) => Boolean(line.value));

	return (
		<DetailSheetSection
			title={t("detail.background")}
			action={
				<span className="text-muted-foreground text-xs">
					{brief.sourceUrl ? (
						<a
							href={brief.sourceUrl}
							target="_blank"
							rel="noreferrer noopener"
							className="underline-offset-2 hover:underline"
						>
							{t("detail.source")}
						</a>
					) : null}
					{brief.sourceUrl ? " · " : null}
					{dateFormat.format(new Date(brief.refreshedAt))}
				</span>
			}
		>
			<DetailSheetProse>{brief.narrative}</DetailSheetProse>

			<DetailSheetProperties>
				{lines.map((line) => (
					<DetailSheetProperty key={line.label} label={line.label}>
						{line.value}
					</DetailSheetProperty>
				))}

				{previous.length > 0 ? (
					<DetailSheetProperty label={t("contact.previously")} wide>
						<PreviousRoles roles={previous} />
					</DetailSheetProperty>
				) : null}
			</DetailSheetProperties>
		</DetailSheetSection>
	);
}

function PreviousRoles({ roles }: { roles: string[] }) {
	const { t } = useLanguage();
	return (
		<Accordion type="single" collapsible>
			<AccordionItem value="previous">
				<AccordionTrigger variant="subtle">
					{t("contact.roles", { count: roles.length })}
				</AccordionTrigger>
				<AccordionContent>
					<ul className="space-y-1">
						{roles.map((role) => (
							<li key={role}>{role}</li>
						))}
					</ul>
				</AccordionContent>
			</AccordionItem>
		</Accordion>
	);
}

function WeKnowThem({
	relationship,
	contactName: name,
}: {
	relationship: Contact["relationship"];
	contactName: string;
}) {
	const { language, locale, t } = useLanguage();
	const dateFormat = new Intl.DateTimeFormat(locale, {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
	const { emails, meetings, lastReplyAt, nextMeeting, colleagues } =
		relationship;

	if (emails === 0 && meetings === 0 && colleagues.length === 0) return null;

	const first = name.split(" ")[0] ?? name;

	return (
		<DetailSheetSection title={t("contact.weKnowThem")}>
			<DetailSheetProperties>
				{emails > 0 ? (
					<DetailSheetProperty label={t("contact.emails")}>
						<span className="tabular-nums">{emails}</span>
						<span className="text-muted-foreground">
							{" · "}
							{lastReplyAt
								? t("contact.lastReply", {
										time: formatRelativeTime(lastReplyAt, language),
									})
								: t("contact.neverReplied", { name: first })}
						</span>
					</DetailSheetProperty>
				) : null}

				{meetings > 0 ? (
					<DetailSheetProperty label={t("contact.meetings")}>
						<span className="tabular-nums">{meetings}</span>
					</DetailSheetProperty>
				) : null}

				{nextMeeting ? (
					<DetailSheetProperty label={t("contact.nextMeeting")} wide>
						{nextMeeting.title ?? t("contact.meeting")}
						<span className="text-muted-foreground">
							{" · "}
							{dateFormat.format(new Date(nextMeeting.startsAt))}
						</span>
					</DetailSheetProperty>
				) : null}

				{colleagues.length > 0 ? (
					<DetailSheetProperty label={t("contact.alsoHere")} wide>
						<Colleagues colleagues={colleagues} />
					</DetailSheetProperty>
				) : null}
			</DetailSheetProperties>
		</DetailSheetSection>
	);
}

function Colleagues({
	colleagues,
}: {
	colleagues: Contact["relationship"]["colleagues"];
}) {
	const openRecord = useOpenRecord();

	return (
		<span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
			{colleagues.map((colleague) => (
				<button
					key={colleague.id}
					type="button"
					onClick={() => openRecord({ kind: "contact", id: colleague.id })}
					className="min-w-0 truncate underline-offset-2 hover:underline"
				>
					{colleague.name}
					{colleague.title ? (
						<span className="text-muted-foreground"> ({colleague.title})</span>
					) : null}
				</button>
			))}
		</span>
	);
}

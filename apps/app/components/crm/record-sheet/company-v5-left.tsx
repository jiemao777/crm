"use client";

import ArrowRight from "@carbon/icons-react/es/ArrowRight";
import Copy from "@carbon/icons-react/es/Copy";
import MagicWand from "@carbon/icons-react/es/MagicWand";
import { contactDisplayName } from "@crm/db/contact-display-name";
import { isClosedInquiryStage } from "@crm/db/deal-stage";
import { DealStage } from "@crm/db/enums";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import {
	CustomerContactCards,
	CustomerSummaryAction,
} from "@crm/ui/components/customer-workspace";
import { Icon } from "@crm/ui/components/icon";
import {
	StatusIndicator,
	type StatusTone,
} from "@crm/ui/components/status-indicator";
import { formatMoney } from "@crm/ui/lib/format";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CreateContactSheet } from "@/app/(app)/[slug]/contacts/create-contact-sheet";
import { CustomerAnalysisCard } from "@/components/crm/customer-analysis-card";
import { CustomerComposeButton } from "@/components/crm/customer-compose-button";
import {
	classifyCustomerWorkingHours,
	type CustomerWorkingHoursStatus,
} from "@/lib/customer-detail-version";
import { useLanguage } from "@/lib/i18n";
import { buyerLocalTime } from "@/lib/timezones";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { useOpenRecord } from "./record-stack";

type Company = RouterOutputs["companies"]["byId"];

const WORKING_HOURS_TONE: Record<CustomerWorkingHoursStatus, StatusTone> = {
	working: "success",
	ending: "warning",
	off: "neutral",
};

export function CompanyV5TimezonePill({
	timeZone,
	locale,
	inferred = false,
}: {
	timeZone: string;
	locale: string;
	inferred?: boolean;
}) {
	const { language, t } = useLanguage();
	const now = new Date();
	const { status, label } = classifyCustomerWorkingHours(timeZone, now);

	return (
		<Badge variant="secondary" className="h-auto gap-1.5 py-1 font-normal">
			<span className="tabular-nums">
				{localizeUiText(language, "当地", "Local")}{" "}
				{buyerLocalTime(timeZone, locale, now)}
			</span>
			<span aria-hidden="true" className="text-muted-foreground">
				·
			</span>
			<StatusIndicator
				size="sm"
				tone={WORKING_HOURS_TONE[status]}
				label={label}
			/>
			{inferred ? (
				<span className="text-muted-foreground">
					{t("company.localTimeInferred")}
				</span>
			) : null}
		</Badge>
	);
}

export function CompanyV5TradeStrip({ company }: { company: Company }) {
	const { language, locale } = useLanguage();
	const currency =
		company.deals.find((deal) => deal.currency)?.currency ?? "usd";
	const wonAmountCents = company.deals
		.filter((deal) => deal.stage === DealStage.WON)
		.reduce((total, deal) => total + (deal.amountCents ?? 0), 0);
	const openDealCount = company.deals.filter(
		(deal) => !isClosedInquiryStage(deal.stage),
	).length;
	const createdAt = new Date(company.createdAt).getTime();
	const daysOnFile = Number.isFinite(createdAt)
		? Math.max(1, Math.floor((Date.now() - createdAt) / 86_400_000))
		: 0;
	const metrics = [
		{
			label: localizeUiText(language, "累计成交", "Closed"),
			value: formatMoney(wonAmountCents, currency, locale),
		},
		{
			label: localizeUiText(language, "进行中商机", "Open deals"),
			value: String(openDealCount),
		},
		{
			label: localizeUiText(language, "建档天数", "Days on file"),
			value: localizeUiText(
				language,
				`${daysOnFile} 天`,
				`${daysOnFile} days`,
			),
		},
	];

	return (
		<dl
			aria-label={localizeUiText(language, "交易概况", "Trade overview")}
			className="grid grid-cols-3 divide-x rounded-md border bg-muted/30"
		>
			{metrics.map((metric) => (
				<div
					key={metric.label}
					className="flex min-w-0 flex-col gap-0.5 px-3 py-2"
				>
					<dt className="truncate text-muted-foreground text-xs">
						{metric.label}
					</dt>
					<dd className="truncate font-semibold text-sm tabular-nums">
						{metric.value}
					</dd>
				</div>
			))}
		</dl>
	);
}

function CopyEmailButton({ email }: { email: string }) {
	const { language } = useLanguage();
	const [copied, setCopied] = useState(false);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

	useEffect(
		() => () => {
			if (timer.current) clearTimeout(timer.current);
		},
		[],
	);

	const failed = () =>
		toast.error(
			localizeUiText(
				language,
				"复制失败，请手动选择邮箱",
				"Could not copy. Select the email manually.",
			),
		);

	const copy = async () => {
		const clipboard = navigator.clipboard;
		if (!clipboard) {
			failed();
			return;
		}
		try {
			await clipboard.writeText(email);
			setCopied(true);
			toast.success(localizeUiText(language, "邮箱已复制", "Email copied"));
			if (timer.current) clearTimeout(timer.current);
			timer.current = setTimeout(() => setCopied(false), 1600);
		} catch {
			failed();
		}
	};

	return (
		<Button
			type="button"
			variant="ghost"
			size="xs"
			title={localizeUiText(language, "复制邮箱", "Copy email")}
			onClick={() => void copy()}
		>
			<Icon icon={Copy} />
			<span aria-live="polite">
				{localizeUiText(
					language,
					copied ? "已复制" : "复制",
					copied ? "Copied" : "Copy",
				)}
			</span>
		</Button>
	);
}

export function CompanyV5ContactsCard({ company }: { company: Company }) {
	const { t, language } = useLanguage();
	const access = useAccess();
	const openRecord = useOpenRecord();

	return (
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
			empty={t("detail.noContacts")}
			contacts={company.contacts.map((contact) => {
				const primary = contact.id === company.primaryContactId;
				return {
					id: contact.id,
					name: (
						<CustomerSummaryAction
							onClick={() => openRecord({ kind: "contact", id: contact.id })}
						>
							{contactDisplayName(contact) || contact.email || "—"}
						</CustomerSummaryAction>
					),
					badge: (
						<>
							{primary ? (
								<Badge variant="tag">
									{localizeUiText(language, "主联系人", "Primary")}
								</Badge>
							) : null}
							{contact.title ? (
								<Badge
									variant="secondary"
									className="max-w-32"
									title={contact.title}
								>
									<span className="truncate">{contact.title}</span>
								</Badge>
							) : null}
						</>
					),
					actions: (
						<CustomerComposeButton
							icon
							recipients={[
								{
									email: contact.email,
									name: contactDisplayName(contact) || null,
									primary,
								},
							]}
						/>
					),
					fields: [
						{
							label: t("contact.email"),
							value: contact.email ? (
								<div className="flex min-w-0 items-center gap-1">
									<span className="truncate">{contact.email}</span>
									<CopyEmailButton email={contact.email} />
								</div>
							) : null,
						},
						{
							label: localizeUiText(language, "职位", "Title"),
							value: contact.title,
						},
					],
				};
			})}
		/>
	);
}

export function CompanyV5AnalysisCard({
	company,
	openAssistant,
	openResearch,
}: {
	company: Company;
	openAssistant: () => void;
	openResearch: () => void;
}) {
	const { language } = useLanguage();
	const hasDeals = company.deals.length > 0;
	const openNext = hasDeals ? openAssistant : openResearch;

	return (
		<div className="flex flex-col gap-2">
			<CustomerAnalysisCard
				companyId={company.id}
				openAssistant={openAssistant}
			/>
			<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/40 px-3 py-2">
				<p className="min-w-0 text-muted-foreground text-xs">
					{hasDeals
						? localizeUiText(
								language,
								"结合往来记录与交易，让 AI 给出下一步跟进建议。",
								"Use correspondence and deals to get the next step.",
							)
						: localizeUiText(
								language,
								"还没有商机往来，先用 AI 了解这家客户。",
								"No deals yet. Research this customer with AI first.",
							)}
				</p>
				<Button size="sm" variant="outline" onClick={openNext}>
					<Icon
						icon={hasDeals ? ArrowRight : MagicWand}
						data-icon="inline-start"
					/>
					{hasDeals
						? localizeUiText(language, "打开 AI 助手", "Open AI assistant")
						: localizeUiText(language, "开始 AI 背调", "Start AI research")}
				</Button>
			</div>
		</div>
	);
}

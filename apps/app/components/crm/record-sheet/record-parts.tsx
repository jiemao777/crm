"use client";

import { Button } from "@crm/ui/components/button";
import {
	CustomerRecordPageHeader,
	CustomerRecordProfileCard,
} from "@crm/ui/components/customer-record-page-header";
import { CustomerDetailLayout } from "@crm/ui/components/customer-workspace";
import { EmptyCellValue } from "@crm/ui/components/empty-cell";
import { Spinner } from "@crm/ui/components/spinner";
import { formatMoney } from "@crm/ui/lib/format";
import { type ReactNode, useEffect } from "react";
import {
	DetailSheetHeader,
	type DetailSheetTab,
	DetailSheetTabs,
} from "@/components/detail-sheet";
import { useLanguage } from "@/lib/i18n";
import { useRecordStack } from "./record-stack";

export function RecordSheetFrame({
	loading,
	error,
	title,
	description,
	note,
	media,
	actions,
	stats,
	sidebar,
	tabs,
	tab,
	onTabChange,
	surface = "sheet",
	onRetry,
	pageTitle,
	titleAction,
	profile,
	meta,
}: {
	loading: boolean;
	error: string | null;
	title: string;
	description?: ReactNode;
	note?: ReactNode;
	media?: ReactNode;
	actions?: ReactNode;
	stats?: ReactNode;
	sidebar?: ReactNode;
	tabs: DetailSheetTab[];
	tab: string;
	onTabChange: (tab: string) => void;
	surface?: "sheet" | "page";
	onRetry?: () => void;
	pageTitle?: string;
	titleAction?: ReactNode;
	profile?: ReactNode;
	meta?: { id: string; content: ReactNode }[];
}) {
	const { t } = useLanguage();
	const { stack, close, closeAll } = useRecordStack();
	useEffect(() => {
		if (error) console.error("Record load failed", error);
	}, [error]);

	return (
		<>
			{surface === "page" ? (
				<CustomerRecordPageHeader
					title={pageTitle ?? title}
					actions={actions}
				/>
			) : (
				<DetailSheetHeader
					compact={Boolean(pageTitle)}
					media={media}
					title={title}
					description={description}
					note={note}
					actions={actions}
					summary={profile}
					onBack={stack.length > 1 ? close : undefined}
					onClose={closeAll}
				/>
			)}

			{loading ? (
				<div className="flex min-h-0 flex-1 items-center justify-center">
					<Spinner />
				</div>
			) : error ? (
				<div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 p-6 text-center">
					<p className="font-medium text-sm">{t("detail.loadError")}</p>
					<p className="text-muted-foreground text-xs">
						记录不存在，或当前账号没有读取权限。
					</p>
					{onRetry ? (
						<Button variant="outline" onClick={onRetry}>
							{t("common.retry")}
						</Button>
					) : null}
				</div>
			) : (
				<CustomerDetailLayout
					surface={surface}
					sidebar={sidebar}
					profile={
						surface === "page" ? (
							<CustomerRecordProfileCard
								media={media}
								title={title}
								titleAction={titleAction}
								description={description}
								meta={meta}
								note={note}
							>
								{profile}
							</CustomerRecordProfileCard>
						) : undefined
					}
					summaryLabel={t("customerWorkspace.summary")}
				>
					{stats}
					<DetailSheetTabs
						scrollControls={Boolean(pageTitle)}
						tabs={tabs}
						value={tab}
						onValueChange={onTabChange}
					/>
				</CustomerDetailLayout>
			)}
		</>
	);
}

export function DealAmount({
	amountCents,
	currency,
}: {
	amountCents: number | null;
	currency: string;
}) {
	if (amountCents === null) return <EmptyCellValue />;
	return (
		<span className="tabular-nums">{formatMoney(amountCents, currency)}</span>
	);
}

export function MetaLine({
	lead,
	parts,
}: {
	lead?: ReactNode;
	parts: (string | null | undefined)[];
}) {
	const seen = new Set<string>();
	const rest: string[] = [];

	for (const part of parts) {
		const value = part?.trim();
		if (!value) continue;

		const key = value.toLowerCase();
		if (seen.has(key)) continue;

		seen.add(key);
		rest.push(value);
	}

	return (
		<>
			{lead}
			{rest.map((part, index) => (
				<span key={part}>
					{index === 0 && !lead ? null : " · "}
					{part}
				</span>
			))}
		</>
	);
}

export function DomainLink({
	domain,
	website,
}: {
	domain: string | null;
	website: string | null;
}) {
	const href = website ?? (domain ? `https://${domain}` : null);
	const label = domain ?? website;
	if (!href || !label) return null;

	let url: URL;
	try {
		url = new URL(href);
	} catch {
		return null;
	}
	if (url.protocol !== "https:" && url.protocol !== "http:") return null;

	return (
		<a
			href={url.href}
			target="_blank"
			rel="noreferrer noopener"
			onClick={(event) => event.stopPropagation()}
			className="text-foreground underline-offset-2 hover:underline"
		>
			{label}
		</a>
	);
}

"use client";

import Email from "@carbon/icons-react/es/Email";
import {
	Command,
	CommandDialog,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@crm/ui/components/command";
import {
	EntityLogo,
	type EntityLogoTone,
} from "@crm/ui/components/entity-logo";
import { PersonAvatar } from "@crm/ui/components/person-avatar";
import { useMountEffect } from "@crm/ui/hooks/use-mount-effect";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { parseAsBoolean, useQueryState } from "nuqs";
import { useState } from "react";
import { useOpenRecord } from "@/components/crm/record-sheet/record-stack";
import { type TranslationKey, useLanguage } from "@/lib/i18n";
import {
	onQuickSearchRequest,
	type QuickSearchKind,
	quickSearchKinds,
	quickSearchPaths,
} from "@/lib/quick-search";
import { useTRPC } from "@/lib/trpc/client";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

const GROUP_LABEL = {
	company: "company.title",
	contact: "contact.title",
	deal: "deal.title",
	supplier: "nav.supplierList",
	salesOrder: "order.title",
	purchaseOrder: "nav.purchaseOrders",
	shipment: "nav.shipments",
	paymentRequest: "nav.paymentRequests",
	receipt: "nav.receipts",
} as const satisfies Record<string, TranslationKey>;

export function useOpenSearchResult() {
	const openRecord = useOpenRecord();
	const router = useRouter();
	const url = useWorkspaceUrl();
	return (kind: QuickSearchKind, id: string) => {
		if (kind === "company" || kind === "contact" || kind === "deal")
			openRecord({ kind, id });
		else
			router.push(url(`${quickSearchPaths[kind]}/${encodeURIComponent(id)}`));
	};
}

export function QuickSwitcher() {
	const { t } = useLanguage();
	const openResult = useOpenSearchResult();
	const searchMail = useMailSearch();

	const [open, setOpen] = useQueryState("k", parseAsBoolean.withDefault(false));
	const [query, setQuery] = useState("");
	const [kind, setKind] = useState<QuickSearchKind | null>(null);

	useMountEffect(() => {
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "k" && (event.metaKey || event.ctrlKey)) {
				event.preventDefault();
				setKind(null);
				void setOpen((current) => (current ? null : true));
			}
		};

		document.addEventListener("keydown", onKeyDown);
		const stopListening = onQuickSearchRequest((request) => {
			setQuery(request.text);
			setKind(request.kind);
			void setOpen(true);
		});
		return () => {
			document.removeEventListener("keydown", onKeyDown);
			stopListening();
		};
	});

	const go = (kind: QuickSearchKind, id: string) => {
		setQuery("");
		void setOpen(null);
		openResult(kind, id);
	};

	return (
		<CommandDialog
			open={open}
			onOpenChange={(next) => setOpen(next || null)}
			title={t("search.title")}
			description={t("search.description")}
		>
			<Command shouldFilter={false}>
				<CommandInput
					placeholder={t("search.placeholder")}
					value={query}
					onValueChange={setQuery}
				/>
				<CommandList>
					<QuickSearchResults
						query={query}
						kind={kind}
						onPick={go}
						onMail={
							kind
								? undefined
								: (text) => {
										setQuery("");
										void setOpen(null).then(() => searchMail(text));
									}
						}
					/>
				</CommandList>
			</Command>
		</CommandDialog>
	);
}

export function useMailSearch() {
	const router = useRouter();
	const workspaceUrl = useWorkspaceUrl();
	return (text: string) => {
		const params = new URLSearchParams({ folder: "all" });
		if (text.trim()) params.set("q", text.trim());
		router.push(`${workspaceUrl("/mail")}?${params}`);
	};
}

export function QuickSearchResults({
	query,
	kind,
	onPick,
	onMail,
}: {
	query: string;
	kind: QuickSearchKind | null;
	onPick: (kind: QuickSearchKind, id: string) => void;
	onMail?: (text: string) => void;
}) {
	const { t } = useLanguage();
	const trpc = useTRPC();
	const text = query.trim();
	const results = useQuery({
		...trpc.search.quick.queryOptions({ q: text }),
		enabled: text.length >= 2,
		placeholderData: (previous) => previous,
	});
	const hits = text.length >= 2 ? (results.data?.hits ?? []) : [];

	return (
		<>
			<CommandEmpty>
				{text.length < 2
					? t("search.minimum")
					: results.isFetching
						? t("common.loading")
						: t("search.noMatch")}
			</CommandEmpty>

			{onMail && text ? (
				<CommandGroup heading={t("search.mail")}>
					<CommandItem value="mail" onSelect={() => onMail(text)}>
						<Email className="text-muted-foreground" />
						<span className="truncate">
							{t("search.inMail", { query: text })}
						</span>
					</CommandItem>
				</CommandGroup>
			) : null}

			{quickSearchKinds(kind).map((kind) => {
				const group = hits.filter((hit) => hit.kind === kind);
				if (group.length === 0) return null;

				return (
					<CommandGroup key={kind} heading={t(GROUP_LABEL[kind])}>
						{group.map((hit) => (
							<CommandItem
								key={`${hit.kind}:${hit.id}`}
								value={`${hit.kind}:${hit.id}`}
								onSelect={() => onPick(kind, hit.id)}
							>
								{hit.kind === "contact" ? (
									<PersonAvatar src={hit.imageUrl} name={hit.label} size="sm" />
								) : (
									<EntityLogo
										src={hit.iconUrl}
										darkSrc={hit.iconDarkUrl}
										tone={hit.iconTone as EntityLogoTone | null | undefined}
										name={hit.label}
										size="sm"
									/>
								)}
								<span className="flex min-w-0 flex-col">
									<span className="truncate">{hit.label}</span>
									{hit.detail ? (
										<span className="truncate text-muted-foreground text-xs">
											{hit.detail}
										</span>
									) : null}
								</span>
							</CommandItem>
						))}
					</CommandGroup>
				);
			})}
		</>
	);
}

"use client";

import { type AccessResource, grantScopes } from "@crm/db/access-policy";
import { Button } from "@crm/ui/components/button";
import {
	WorkspaceRail,
	WorkspaceRailLink,
} from "@crm/ui/components/customer-workspace";
import {
	CustomersRailIcon,
	InquiriesRailIcon,
	MailRailIcon,
	SettingsRailIcon,
	SuppliersRailIcon,
	WorkbenchRailIcon,
} from "@crm/ui/components/rail-icons";
import {
	Sheet,
	SheetContent,
	SheetHeader,
	SheetTitle,
} from "@crm/ui/components/sheet";
import {
	WorkspaceMobileNav,
	WorkspaceMobileNavGroup,
	WorkspaceRailMenu,
	WorkspaceRailMenuGroup,
	WorkspaceRailMenuLink,
} from "@crm/ui/components/workspace-rail-menu";
import { FilePenLine } from "lucide-react";
import { usePdfCapabilities } from "@/components/pdf-editor/pdf-tool-client";
import { useQuery } from "@tanstack/react-query";
import { usePathname, useSearchParams } from "next/navigation";
import { type ComponentType, Fragment } from "react";
import { IntentLink as Link } from "@/components/intent-link";
import { useMobileNav } from "@/components/mobile-nav";
import { customerNavigation } from "@/lib/customer-navigation";
import { type TranslationKey, useLanguage } from "@/lib/i18n";
import {
	activeRail,
	administrationEntryActive,
	administrationNavigation,
	dealsNavigation,
	visibleRailItems,
	supplierNavigation,
	websiteInquiryNavigation,
} from "@/lib/main-navigation";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

type RailIcon = ComponentType<{ className?: string }>;

const ICONS: Partial<Record<TranslationKey, RailIcon>> = {
	"nav.overview": WorkbenchRailIcon,
	"nav.mailbox": MailRailIcon,
	"nav.customers": CustomersRailIcon,
	"nav.deals": InquiriesRailIcon,
	"nav.suppliers": SuppliersRailIcon,
	"nav.pdfTools": FilePenLine,
	"nav.administration": SettingsRailIcon,
};

type RailItemView = {
	title: TranslationKey;
	href: string;
	icon: RailIcon;
	active: boolean;
	prefetch?: boolean;
};

type MenuEntry = {
	href: string;
	label: string;
	group?: string;
	tab?: string;
};

function RailLink({ item }: { item: RailItemView }) {
	const { t } = useLanguage();
	return (
		<WorkspaceRailLink active={item.active}>
			<Link
				href={item.href}
				prefetch={item.prefetch}
				aria-current={item.active ? "page" : undefined}
				transitionTypes={["nav-lateral"]}
			>
				<item.icon />
				<span>{t(item.title)}</span>
			</Link>
		</WorkspaceRailLink>
	);
}

function MobileRailLink({
	item,
	onNavigate,
}: {
	item: RailItemView;
	onNavigate: () => void;
}) {
	const { t } = useLanguage();
	return (
		<Button
			asChild
			variant={item.active ? "default" : "ghost"}
			className="min-h-11 w-full justify-start gap-3"
		>
			<Link
				href={item.href}
				prefetch={item.prefetch}
				aria-current={item.active ? "page" : undefined}
				onClick={onNavigate}
			>
				<item.icon />
				<span>{t(item.title)}</span>
			</Link>
		</Button>
	);
}

export function AppIconRail() {
	const pathname = usePathname();
	const searchParams = useSearchParams();
	const queryTab = searchParams.get("tab");
	const { t, language } = useLanguage();
	const access = useAccess();
	const capabilities = usePdfCapabilities();
	const workspaceUrl = useWorkspaceUrl();
	const trpc = useTRPC();
	const workspace = useQuery(trpc.workspace.get.queryOptions());
	const { open, setOpen } = useMobileNav();
	const isAdmin = ["owner", "admin"].includes(
		access.permission?.systemRole ?? "",
	);
	const active = activeRail(pathname, workspaceUrl);
	const readable = (resource: AccessResource) =>
		grantScopes(access.permission?.grants ?? [], resource, "read").length > 0;

	const menus: Partial<Record<TranslationKey, MenuEntry[]>> = {
		"nav.mailbox": websiteInquiryNavigation(
			access.can("website_inquiry", "read"),
		)?.map((entry) => ({ href: entry.href, label: t(entry.title) })),
		"nav.customers": customerNavigation(access.can).map((entry) => ({
			href: entry.href,
			label: language === "en" ? entry.en : localizeUiText(language, entry.zh),
		})),
		"nav.deals": dealsNavigation(
			readable("receipt"),
			readable("finance_report"),
			access.can("sales_order", "read") ||
				access.can("company", "read") ||
				access.can("customer_pool", "read"),
			access.can("product", "read"),
			access.can("company", "read") || access.can("customer_pool", "read"),
		).map((entry) => ({
			href: entry.href,
			label: t(entry.title),
		})),
		"nav.suppliers": supplierNavigation(workspace.data?.menuItems).map((entry) => ({
			href: entry.href,
			label: t(entry.title),
		})),
		"nav.administration": administrationNavigation(access.can, isAdmin).map(
			(entry, index, entries) => ({
				href: entry.href,
				label: t(entry.title),
				group:
					entry.group && entry.group !== entries[index - 1]?.group
						? t(entry.group)
						: undefined,
				tab: entry.tab,
			}),
		),
	};

	const items: RailItemView[] = visibleRailItems(
		capabilities.data?.enabled === true,
	)
		.map((item) => ({
			title: item.title,
			href: workspaceUrl(
				item.title === "nav.suppliers" || item.title === "nav.deals"
					? (menus[item.title]?.[0]?.href ?? item.href)
					: item.href,
			),
			icon: ICONS[item.title] ?? SettingsRailIcon,
			active: active === item.title,
			prefetch: item.title === "nav.mailbox" ? false : undefined,
		}))
		.filter((item) => (menus[item.title]?.length ?? 1) > 0);

	const entryHref = (entry: MenuEntry) =>
		entry.tab
			? `${workspaceUrl(entry.href)}?tab=${entry.tab}`
			: workspaceUrl(entry.href);
	const entryActive = (entry: MenuEntry) =>
		administrationEntryActive(
			entry,
			pathname.slice(workspaceUrl("/").length) || "/",
			queryTab,
		);
	const entryKey = (entry: MenuEntry) => `${entry.href}#${entry.tab ?? ""}`;

	return (
		<>
			<WorkspaceRail aria-label={t("nav.primary")}>
				{items.map((item) => {
					const entries = menus[item.title];
					if (!entries) {
						return <RailLink key={item.href} item={item} />;
					}
					return (
						<WorkspaceRailMenu
							key={item.href}
							label={t(item.title)}
							active={item.active}
							link={
								<Link
									href={item.href}
									aria-current={item.active ? "page" : undefined}
									transitionTypes={["nav-lateral"]}
								>
									<item.icon />
									<span>{t(item.title)}</span>
								</Link>
							}
						>
							{entries.map((entry) => (
								<Fragment key={entryKey(entry)}>
									{entry.group ? (
										<WorkspaceRailMenuGroup label={entry.group} />
									) : null}
									<WorkspaceRailMenuLink active={entryActive(entry)}>
										<Link href={entryHref(entry)}>{entry.label}</Link>
									</WorkspaceRailMenuLink>
								</Fragment>
							))}
						</WorkspaceRailMenu>
					);
				})}
			</WorkspaceRail>

			<Sheet open={open} onOpenChange={setOpen}>
				<SheetContent
					side="left"
					className="w-64 gap-0 p-0"
					closeLabel={t("common.close")}
				>
					<SheetHeader>
						<SheetTitle>{t("nav.navigation")}</SheetTitle>
					</SheetHeader>
					<WorkspaceMobileNav label={t("nav.primary")}>
						{items.map((item) => (
							<WorkspaceMobileNavGroup
								key={item.href}
								active={item.active}
								label={t(item.title)}
								link={
									<MobileRailLink
										item={item}
										onNavigate={() => setOpen(false)}
									/>
								}
							>
								{menus[item.title]?.map((entry) => (
									<Fragment key={entryKey(entry)}>
										{entry.group ? (
											<WorkspaceRailMenuGroup label={entry.group} mobile />
										) : null}
										<WorkspaceRailMenuLink mobile active={entryActive(entry)}>
											<Link
												href={entryHref(entry)}
												onClick={() => setOpen(false)}
											>
												{entry.label}
											</Link>
										</WorkspaceRailMenuLink>
									</Fragment>
								))}
							</WorkspaceMobileNavGroup>
						))}
					</WorkspaceMobileNav>
				</SheetContent>
			</Sheet>
		</>
	);
}

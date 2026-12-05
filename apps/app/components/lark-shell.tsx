"use client";

import Asleep from "@carbon/icons-react/es/Asleep";
import Light from "@carbon/icons-react/es/Light";
import Logout from "@carbon/icons-react/es/Logout";
import Menu from "@carbon/icons-react/es/Menu";
import Settings from "@carbon/icons-react/es/Settings";
import { signOut } from "@crm/auth/client";
import { type AccessResource, grantScopes } from "@crm/db/access-policy";
import { Avatar, AvatarFallback, AvatarImage } from "@crm/ui/components/avatar";
import { Button } from "@crm/ui/components/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@crm/ui/components/dropdown-menu";
import { IngchoWordmark } from "@crm/ui/components/ingcho-wordmark";
import {
	Popover,
	PopoverAnchor,
	PopoverContent,
} from "@crm/ui/components/popover";
import {
	Sheet,
	SheetContent,
	SheetHeader,
	SheetTitle,
} from "@crm/ui/components/sheet";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@crm/ui/components/tooltip";
import { WorkspaceBrand } from "@crm/ui/components/workspace-brand";
import { WorkspaceMobileNavGroup } from "@crm/ui/components/workspace-rail-menu";
import { useMountEffect } from "@crm/ui/hooks/use-mount-effect";
import { cn } from "@crm/ui/lib/utils";
import { useQuery } from "@tanstack/react-query";
import {
	BriefcaseBusiness,
	ChevronRight,
	House,
	Mail,
	PanelLeftClose,
	PanelLeftOpen,
	Settings2,
	Truck,
	UsersRound,
} from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";
import { useTheme } from "next-themes";
import {
	type ComponentType,
	Fragment,
	type KeyboardEvent,
	type PointerEvent,
	type ReactNode,
	useId,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import { toast } from "sonner";
import {
	HeaderSearch,
	HeaderSearchButton,
	initials,
	MessagesAction,
	QuickCreateMenu,
	workspaceLabel,
} from "@/components/app-header";
import { AppearanceMenu } from "@/components/appearance-menu";
import { GlobalChatButton } from "@/components/global-chat";
import { IntentLink as Link } from "@/components/intent-link";
import { LanguageMenu } from "@/components/language-menu";
import { useMobileNav } from "@/components/mobile-nav";
import { FeedbackAction } from "@/components/system-feedback";
import { customerNavigation } from "@/lib/customer-navigation";
import { type TranslationKey, useLanguage } from "@/lib/i18n";
import {
	activeRail,
	administrationEntryActive,
	administrationNavigation,
	dealsNavigation,
	personalSettingsHome,
	railItems,
	supplierNavigation,
	websiteInquiryNavigation,
} from "@/lib/main-navigation";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

type User = { name: string; email: string; image: string | null };
type NavIcon = ComponentType<{ className?: string }>;

type SubEntry = {
	href: string;
	label: string;
	group?: string;
	tab?: string;
};

type NavItem = {
	title: TranslationKey;
	href: string;
	icon: NavIcon;
	active: boolean;
	prefetch?: boolean;
	entries?: SubEntry[];
};

const ICONS: Partial<Record<TranslationKey, NavIcon>> = {
	"nav.overview": House,
	"nav.mailbox": Mail,
	"nav.customers": UsersRound,
	"nav.deals": BriefcaseBusiness,
	"nav.suppliers": Truck,
	"nav.administration": Settings2,
};

const COLLAPSED_KEY = "crm-lark-sidebar-collapsed";
const COLLAPSED_EVENT = "crm-lark-sidebar-collapsed-change";

function subscribeCollapsed(onChange: () => void) {
	window.addEventListener(COLLAPSED_EVENT, onChange);
	window.addEventListener("storage", onChange);
	return () => {
		window.removeEventListener(COLLAPSED_EVENT, onChange);
		window.removeEventListener("storage", onChange);
	};
}

function readCollapsed() {
	try {
		return localStorage.getItem(COLLAPSED_KEY) === "1";
	} catch {
		return false;
	}
}

function writeCollapsed(value: boolean) {
	try {
		localStorage.setItem(COLLAPSED_KEY, value ? "1" : "0");
	} catch {}
	window.dispatchEvent(new Event(COLLAPSED_EVENT));
}

function useSidebarCollapsed() {
	return useSyncExternalStore(subscribeCollapsed, readCollapsed, () => false);
}

function useNavigationModel() {
	const pathname = usePathname();
	const searchParams = useSearchParams();
	const queryTab = searchParams.get("tab");
	const { t, language } = useLanguage();
	const access = useAccess();
	const workspaceUrl = useWorkspaceUrl();
	const isAdmin = ["owner", "admin"].includes(
		access.permission?.systemRole ?? "",
	);
	const active = activeRail(pathname, workspaceUrl);
	const readable = (resource: AccessResource) =>
		grantScopes(access.permission?.grants ?? [], resource, "read").length > 0;

	const menus: Partial<Record<TranslationKey, SubEntry[]>> = {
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
		).map((entry) => ({ href: entry.href, label: t(entry.title) })),
		"nav.suppliers": supplierNavigation({
			suppliers: access.can("supplier", "read"),
			purchaseOrders: readable("purchase_order"),
			shipments: readable("shipment"),
			paymentRequests:
				readable("payment_request") || readable("supplier_payment"),
			payables: readable("finance_report"),
			logistics: readable("logistics"),
		}).map((entry) => ({ href: entry.href, label: t(entry.title) })),
		"nav.administration": administrationNavigation(access.can, isAdmin).map(
			(entry) => ({
				href: entry.href,
				label: t(entry.title),
				group: entry.group ? t(entry.group) : undefined,
				tab: entry.tab,
			}),
		),
	};

	const items: NavItem[] = railItems
		.map((item) => ({
			title: item.title,
			href: workspaceUrl(
				item.title === "nav.suppliers" || item.title === "nav.deals"
					? (menus[item.title]?.[0]?.href ?? item.href)
					: item.href,
			),
			icon: ICONS[item.title] ?? Settings2,
			active: active === item.title,
			prefetch: item.title === "nav.mailbox" ? false : undefined,
			entries: menus[item.title],
		}))
		.filter((item) => (item.entries?.length ?? 1) > 0);

	const entryHref = (entry: SubEntry) =>
		entry.tab
			? `${workspaceUrl(entry.href)}?tab=${entry.tab}`
			: workspaceUrl(entry.href);
	const entryActive = (entry: SubEntry) =>
		administrationEntryActive(
			entry,
			pathname.slice(workspaceUrl("/").length) || "/",
			queryTab,
		);
	const entryKey = (entry: SubEntry) => `${entry.href}#${entry.tab ?? ""}`;

	return { items, entryHref, entryActive, entryKey, t };
}

type NavigationModel = ReturnType<typeof useNavigationModel>;

function SubLink({
	entry,
	model,
	onNavigate,
}: {
	entry: SubEntry;
	model: NavigationModel;
	onNavigate?: () => void;
}) {
	const active = model.entryActive(entry);
	return (
		<Link
			href={model.entryHref(entry)}
			aria-current={active ? "page" : undefined}
			onClick={onNavigate}
			className={cn(
				"flex min-h-10 items-center rounded-md px-3 py-2 text-sm/5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
				"max-md:min-h-11",
				entry.group && "scroll-mt-10",
				active
					? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
					: "hover:bg-muted hover:text-foreground",
				!active && (entry.group ? "text-foreground" : "text-muted-foreground"),
			)}
		>
			<span className="min-w-0 break-words">{entry.label}</span>
		</Link>
	);
}

function SubLinks({
	entries,
	model,
	onNavigate,
}: {
	entries: SubEntry[];
	model: NavigationModel;
	onNavigate?: () => void;
}) {
	const groups = new Map<string | undefined, SubEntry[]>();
	for (const entry of entries) {
		const group = groups.get(entry.group);
		if (group) group.push(entry);
		else groups.set(entry.group, [entry]);
	}

	return Array.from(groups, ([label, items]) => {
		const links = items.map((entry) => (
			<SubLink
				key={model.entryKey(entry)}
				entry={entry}
				model={model}
				onNavigate={onNavigate}
			/>
		));
		if (!label) return <Fragment key="ungrouped">{links}</Fragment>;
		return (
			<section
				key={label}
				aria-label={label}
				className="shrink-0 [&+section]:mt-2 [&+section]:border-t [&+section]:border-border [&+section]:pt-3"
			>
				<h3 className="sticky top-0 z-10 rounded-md bg-muted px-2.5 py-1.5 text-[15px]/5 font-semibold text-foreground">
					{label}
				</h3>
				<div className="mt-1 flex flex-col gap-0.5 pl-3">{links}</div>
			</section>
		);
	});
}

type FlyoutAction = "enter" | "leave" | "open" | "close";

function SidebarItem({
	item,
	model,
	collapsed,
	open,
	changeFlyout,
}: {
	item: NavItem;
	model: NavigationModel;
	collapsed: boolean;
	open: boolean;
	changeFlyout: (title: TranslationKey, action: FlyoutAction) => void;
}) {
	const panelId = useId();
	const row = useRef<HTMLDivElement>(null);
	const panel = useRef<HTMLDivElement>(null);
	const opener = useRef<HTMLElement | null>(null);
	const focusOnOpen = useRef(false);
	const label = model.t(item.title);
	const hasEntries = Boolean(item.entries?.length);
	const close = () => changeFlyout(item.title, "close");

	function openFromControl(control: HTMLElement) {
		opener.current = control;
		focusOnOpen.current = true;
		changeFlyout(item.title, "open");
		if (open) panel.current?.querySelector("a")?.focus();
	}

	function openWithArrow(event: KeyboardEvent<HTMLElement>) {
		if (
			hasEntries &&
			(event.key === "ArrowRight" || event.key === "ArrowDown")
		) {
			event.preventDefault();
			openFromControl(event.currentTarget);
		}
	}

	function enter(event: PointerEvent) {
		if (event.pointerType !== "mouse") return;
		if (!open) focusOnOpen.current = false;
		changeFlyout(item.title, "enter");
	}

	function leave(event: PointerEvent) {
		if (
			event.pointerType === "mouse" &&
			!panel.current?.contains(document.activeElement)
		)
			changeFlyout(item.title, "leave");
	}

	const link = (
		<Link
			href={item.href}
			prefetch={item.prefetch}
			aria-label={collapsed ? label : undefined}
			aria-current={item.active ? "page" : undefined}
			onClick={close}
			onKeyDown={openWithArrow}
			transitionTypes={["nav-lateral"]}
			className={cn(
				"flex h-full min-w-0 flex-1 items-center rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-5 [&_svg]:shrink-0",
				collapsed ? "justify-center" : "gap-3 pr-1 pl-3 text-base/6",
				item.active && "font-medium",
			)}
		>
			<item.icon />
			{collapsed ? null : <span className="truncate">{label}</span>}
		</Link>
	);
	const rowClass = cn(
		"relative flex shrink-0 items-center rounded-lg transition-colors",
		collapsed ? "mx-auto size-11 justify-center" : "h-12",
		item.active
			? "bg-sidebar-accent text-sidebar-accent-foreground"
			: "text-sidebar-foreground hover:bg-muted",
		open && !item.active && "bg-muted",
	);
	const marker =
		item.active && !collapsed ? (
			<span
				aria-hidden="true"
				className="pointer-events-none absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-primary"
			/>
		) : null;

	if (!hasEntries) {
		return (
			<div className={rowClass}>
				{marker}
				{collapsed ? (
					<Tooltip>
						<TooltipTrigger asChild>{link}</TooltipTrigger>
						<TooltipContent side="right" sideOffset={8}>
							{label}
						</TooltipContent>
					</Tooltip>
				) : (
					link
				)}
			</div>
		);
	}

	return (
		<Popover
			open={open}
			onOpenChange={(next) => {
				if (!next) close();
			}}
		>
			<PopoverAnchor asChild>
				<div
					ref={row}
					className={rowClass}
					onPointerEnter={enter}
					onPointerLeave={leave}
				>
					{marker}
					{collapsed ? null : link}
					<button
						type="button"
						aria-label={label}
						aria-haspopup="dialog"
						aria-expanded={open}
						aria-controls={open ? panelId : undefined}
						onKeyDown={openWithArrow}
						onClick={(event) => {
							if (
								open &&
								focusOnOpen.current &&
								opener.current === event.currentTarget
							)
								close();
							else openFromControl(event.currentTarget);
						}}
						className={cn(
							"flex shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring",
							collapsed
								? "size-full [&_svg]:size-5"
								: "mr-1 size-9 text-muted-foreground hover:bg-background/60 [&_svg]:size-4",
						)}
					>
						{collapsed ? <item.icon /> : <ChevronRight />}
					</button>
				</div>
			</PopoverAnchor>
			<PopoverContent
				id={panelId}
				ref={panel}
				aria-label={label}
				side="right"
				align="start"
				sideOffset={4}
				collisionPadding={8}
				className="hidden max-h-[var(--radix-popover-content-available-height)] w-56 gap-1 overflow-y-auto p-2 md:flex"
				onPointerEnter={enter}
				onPointerLeave={leave}
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					if (focusOnOpen.current) panel.current?.querySelector("a")?.focus();
				}}
				onEscapeKeyDown={() => {
					if (panel.current?.contains(document.activeElement))
						(opener.current ?? row.current?.querySelector("button"))?.focus();
				}}
				onCloseAutoFocus={(event) => event.preventDefault()}
				onInteractOutside={(event) => {
					if (
						event.target instanceof Node &&
						row.current?.contains(event.target)
					)
						event.preventDefault();
				}}
			>
				{collapsed ? (
					<Link
						href={item.href}
						onClick={close}
						className="flex min-h-10 items-center rounded-md px-3 text-base/6 font-semibold outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
					>
						{label}
					</Link>
				) : null}
				<SubLinks
					entries={item.entries ?? []}
					model={model}
					onNavigate={close}
				/>
			</PopoverContent>
		</Popover>
	);
}

function SidebarAccount({
	user,
	collapsed,
}: {
	user: User;
	collapsed: boolean;
}) {
	const url = useWorkspaceUrl();
	const { resolvedTheme, setTheme } = useTheme();
	const isDark = resolvedTheme === "dark";
	const { t } = useLanguage();

	async function handleSignOut() {
		const { error } = await signOut();
		if (error) {
			toast.error(error.message ?? t("header.signOutFailed"));
			return;
		}
		window.location.assign("/sign-in");
	}

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<button
					type="button"
					aria-label={t("header.accountMenu")}
					className={cn(
						"flex items-center gap-2.5 rounded-lg outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
						collapsed
							? "mx-auto size-10 justify-center"
							: "w-full p-2 text-left",
					)}
				>
					<Avatar className="size-8 shrink-0">
						{user.image && <AvatarImage alt={user.name} src={user.image} />}
						<AvatarFallback className="text-xs">
							{initials(user.name)}
						</AvatarFallback>
					</Avatar>
					{collapsed ? null : (
						<span className="flex min-w-0 flex-1 flex-col">
							<span className="truncate text-[13px] font-medium leading-4">
								{user.name}
							</span>
							<span className="truncate text-xs text-muted-foreground">
								{user.email}
							</span>
						</span>
					)}
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				side={collapsed ? "right" : "top"}
				align="start"
				className="min-w-56"
			>
				<DropdownMenuLabel className="min-w-0 truncate">
					{user.email}
				</DropdownMenuLabel>
				<DropdownMenuSeparator />
				<DropdownMenuItem asChild>
					<Link href={url(personalSettingsHome)}>
						<Settings />
						{t("settings.personal")}
					</Link>
				</DropdownMenuItem>
				<DropdownMenuItem
					onSelect={(event) => {
						event.preventDefault();
						setTheme(isDark ? "light" : "dark");
					}}
				>
					{isDark ? <Light /> : <Asleep />}
					{isDark ? t("header.lightMode") : t("header.darkMode")}
				</DropdownMenuItem>
				<DropdownMenuSeparator />
				<DropdownMenuItem
					onClick={() => {
						handleSignOut().catch(() => toast.error(t("header.signOutFailed")));
					}}
				>
					<Logout />
					{t("header.signOut")}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

function SidebarBrand({
	ingchoBrand,
	collapsed,
}: {
	ingchoBrand: boolean;
	collapsed: boolean;
}) {
	const trpc = useTRPC();
	const { t } = useLanguage();
	const workspaceUrl = useWorkspaceUrl();
	const workspace = useQuery(trpc.workspace.get.queryOptions());
	const label = workspaceLabel(workspace.data?.name);
	const monogram = label.trim().charAt(0).toUpperCase() || "P";

	if (collapsed) {
		return (
			<button
				type="button"
				aria-label="展开侧边栏"
				onClick={() => writeCollapsed(false)}
				className="mx-auto flex size-9 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-[18px]"
			>
				<PanelLeftOpen />
			</button>
		);
	}

	return (
		<>
			<WorkspaceBrand
				href={workspaceUrl()}
				aria-label={t("header.homepage")}
				wordmark={
					ingchoBrand ? (
						<IngchoWordmark />
					) : (
						<span className="flex min-w-0 items-center gap-2">
							<span className="flex size-[26px] shrink-0 items-center justify-center rounded-[8px] bg-primary text-sm font-bold text-primary-foreground">
								{monogram}
							</span>
							<span className="truncate font-bold tracking-tight">{label}</span>
						</span>
					)
				}
			>
				{label}
			</WorkspaceBrand>
			<button
				type="button"
				aria-label="收起侧边栏"
				onClick={() => writeCollapsed(true)}
				className="flex size-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-[18px]"
			>
				<PanelLeftClose />
			</button>
		</>
	);
}

function Sidebar({
	ingchoBrand,
	user,
	model,
}: {
	ingchoBrand: boolean;
	user: User;
	model: NavigationModel;
}) {
	const collapsed = useSidebarCollapsed();
	const [flyout, setFlyout] = useState<TranslationKey | null>(null);
	const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
	useMountEffect(() => () => {
		if (timer.current !== null) clearTimeout(timer.current);
	});

	function changeFlyout(title: TranslationKey, action: FlyoutAction) {
		if (timer.current !== null) clearTimeout(timer.current);
		const show = action === "enter" || action === "open";
		const apply = () => {
			timer.current = null;
			setFlyout((current) =>
				show ? title : current === title ? null : current,
			);
		};
		if (
			action === "leave" ||
			(action === "enter" && flyout !== null && flyout !== title)
		)
			timer.current = setTimeout(apply, 170);
		else apply();
	}

	return (
		<aside
			data-slot="lark-sidebar"
			data-collapsed={collapsed || undefined}
			className={cn(
				"hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 md:flex",
				collapsed ? "w-16" : "w-56",
			)}
		>
			<div
				className={cn(
					"flex h-[52px] shrink-0 items-center border-b border-sidebar-border/60",
					collapsed ? "justify-center px-2" : "justify-between px-3",
				)}
			>
				<SidebarBrand ingchoBrand={ingchoBrand} collapsed={collapsed} />
			</div>
			<nav
				aria-label={model.t("nav.primary")}
				className={cn(
					"flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto py-4",
					collapsed ? "px-2" : "px-3",
				)}
			>
				{model.items.map((item) => (
					<SidebarItem
						key={item.title}
						item={item}
						model={model}
						collapsed={collapsed}
						open={flyout === item.title}
						changeFlyout={changeFlyout}
					/>
				))}
			</nav>
			<div
				className={cn(
					"shrink-0 border-t border-sidebar-border/60",
					collapsed ? "p-2" : "p-2.5",
				)}
			>
				<SidebarAccount user={user} collapsed={collapsed} />
			</div>
		</aside>
	);
}

function MobileDrawer({ model }: { model: NavigationModel }) {
	const { open, setOpen } = useMobileNav();
	const { t } = useLanguage();
	return (
		<Sheet open={open} onOpenChange={setOpen}>
			<SheetContent
				side="left"
				className="w-64 gap-0 p-0"
				closeLabel={t("common.close")}
			>
				<SheetHeader>
					<SheetTitle>{t("nav.navigation")}</SheetTitle>
				</SheetHeader>
				<nav
					aria-label={t("nav.primary")}
					className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-3"
				>
					{model.items.map((item) => (
						<WorkspaceMobileNavGroup
							key={item.title}
							active={item.active}
							label={t(item.title)}
							link={
								<Link
									href={item.href}
									prefetch={item.prefetch}
									aria-current={item.active ? "page" : undefined}
									onClick={() => setOpen(false)}
									className={cn(
										"flex min-h-12 items-center gap-3 rounded-lg px-3 text-base/6 outline-none focus-visible:ring-2 focus-visible:ring-ring [&_svg]:size-5 [&_svg]:shrink-0",
										item.active
											? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
											: "hover:bg-muted",
									)}
								>
									<item.icon />
									<span>{t(item.title)}</span>
								</Link>
							}
						>
							{item.entries && item.entries.length > 0 ? (
								<SubLinks
									entries={item.entries}
									model={model}
									onNavigate={() => setOpen(false)}
								/>
							) : null}
						</WorkspaceMobileNavGroup>
					))}
				</nav>
			</SheetContent>
		</Sheet>
	);
}

type LiveFxResponse = {
	usdCny: number | null;
	eurCny: number | null;
	updatedAt: string | null;
};

function formatFx(value: number) {
	return value.toFixed(3);
}

function HeaderExchangeRates() {
	const trpc = useTRPC();
	const workspaceUrl = useWorkspaceUrl();
	const { language } = useLanguage();
	const zh = language !== "en";

	const customRates = useQuery({
		...trpc.exchangeRates.list.queryOptions({ page: 1 }),
		staleTime: 5 * 60 * 1000,
		retry: false,
	});

	const liveRates = useQuery({
		queryKey: ["header-live-exchange-rates"],
		queryFn: async (): Promise<LiveFxResponse | null> => {
			const res = await fetch("/api/exchange-rates", {
				credentials: "same-origin",
			});
			if (!res.ok) return null;
			return (await res.json()) as LiveFxResponse;
		},
		staleTime: 30 * 60 * 1000,
		retry: false,
	});

	const customUsd = customRates.data?.latest.USD;
	const customEur = customRates.data?.latest.EUR;
	const usdValue = customUsd
		? Number(customUsd) / 100
		: (liveRates.data?.usdCny ?? null);
	const eurValue = customEur
		? Number(customEur) / 100
		: (liveRates.data?.eurCny ?? null);

	if (usdValue === null && eurValue === null) return null;

	const hasCustom = Boolean(customUsd || customEur);
	const tip = zh
		? hasCustom
			? "当前展示企业汇率设置（点击前往维护）"
			: "参考市场汇率（点击前往配置企业汇率）"
		: hasCustom
			? "Workspace exchange rates (click to manage)"
			: "Reference market FX rates (click to configure)";

	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<Link
					href={workspaceUrl("/settings/exchange-rates")}
					className="hidden items-center gap-1.5 rounded-full border border-info/50 bg-info/20 px-2.5 py-1 text-xs text-foreground tabular-nums transition hover:border-info/70 hover:bg-info/25 xl:inline-flex"
				>
					{usdValue !== null ? (
						<span>
							USD{" "}
							<strong className="font-semibold">
								{formatFx(usdValue)}
							</strong>
						</span>
					) : null}
					{usdValue !== null && eurValue !== null ? (
						<span className="text-muted-foreground" aria-hidden="true">|</span>
					) : null}
					{eurValue !== null ? (
						<span>
							EUR{" "}
							<strong className="font-semibold">
								{formatFx(eurValue)}
							</strong>
						</span>
					) : null}
				</Link>
			</TooltipTrigger>
			<TooltipContent>{tip}</TooltipContent>
		</Tooltip>
	);
}

export function LarkShell({
	user,
	ingchoBrand,
	children,
}: {
	user: User;
	ingchoBrand: boolean;
	children: ReactNode;
}) {
	const model = useNavigationModel();
	const { setOpen } = useMobileNav();
	const { t } = useLanguage();
	const trpc = useTRPC();
	const workspace = useQuery(trpc.workspace.get.queryOptions());
	const workspaceUrl = useWorkspaceUrl();

	return (
		<div data-slot="lark-shell" className="flex min-h-0 min-w-0 flex-1">
			<Sidebar ingchoBrand={ingchoBrand} user={user} model={model} />
			<MobileDrawer model={model} />
			<div className="flex min-w-0 flex-1 flex-col">
				<header
					data-slot="workspace-header"
					className="flex h-[52px] shrink-0 items-center gap-3 border-b border-header-border bg-card px-3 text-card-foreground md:px-4 [view-transition-name:app-header]"
				>
					<div className="flex min-w-0 items-center gap-1 md:hidden">
						<Button
							variant="ghost"
							size="icon"
							aria-label={t("header.openNavigation")}
							onClick={() => setOpen(true)}
						>
							<Menu />
						</Button>
						<WorkspaceBrand
							href={workspaceUrl()}
							aria-label={t("header.homepage")}
							wordmark={ingchoBrand ? <IngchoWordmark /> : undefined}
						>
							{workspaceLabel(workspace.data?.name)}
						</WorkspaceBrand>
					</div>
					<HeaderSearch lark />
					<div id="app-header-actions" className="min-w-0 flex-1" />
					<div className="ml-auto flex shrink-0 items-center gap-0.5 md:gap-1">
						<HeaderExchangeRates />
						<HeaderSearchButton />
						<QuickCreateMenu />
						<MessagesAction />
						<FeedbackAction />
						<GlobalChatButton />
						<AppearanceMenu />
						<LanguageMenu />
					</div>
				</header>
				<div className="flex min-h-0 flex-1">{children}</div>
			</div>
		</div>
	);
}

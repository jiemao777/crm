"use client";

import Add from "@carbon/icons-react/es/Add";
import Asleep from "@carbon/icons-react/es/Asleep";
import Light from "@carbon/icons-react/es/Light";
import Logout from "@carbon/icons-react/es/Logout";
import Menu from "@carbon/icons-react/es/Menu";
import Notification from "@carbon/icons-react/es/Notification";
import Search from "@carbon/icons-react/es/Search";
import Settings from "@carbon/icons-react/es/Settings";
import UserAvatar from "@carbon/icons-react/es/UserAvatar";
import { signOut } from "@crm/auth/client";
import {
	GlobalSearchBar,
	TopBarAction,
	TopBarActionContent,
} from "@crm/ui/components/app-top-bar";
import { Avatar, AvatarFallback, AvatarImage } from "@crm/ui/components/avatar";
import { Button } from "@crm/ui/components/button";
import { WorkspaceHeader } from "@crm/ui/components/customer-workspace";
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
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { Separator } from "@crm/ui/components/separator";
import { WorkspaceBrand } from "@crm/ui/components/workspace-brand";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useState } from "react";
import { toast } from "sonner";
import { AppearanceMenu } from "@/components/appearance-menu";
import {
	QuickSearchResults,
	useOpenSearchResult,
} from "@/components/crm/quick-switcher";
import { GlobalChatButton } from "@/components/global-chat";
import { IntentLink as Link } from "@/components/intent-link";
import { LanguageMenu } from "@/components/language-menu";
import { useMobileNav } from "@/components/mobile-nav";
import {
	FEEDBACK_STATUS_LABELS,
	FeedbackAction,
	openFeedbackPanel,
} from "@/components/system-feedback";
import { useLanguage } from "@/lib/i18n";
import { personalSettingsHome } from "@/lib/main-navigation";
import { type QuickSearchKind, requestQuickSearch } from "@/lib/quick-search";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

type User = { name: string; email: string; image: string | null };

/**
 * The workspace arrives named `CRM` until somebody types something else — the
 * deliberate placeholder — so appending the product name to it read "CRM CRM".
 * A workspace genuinely called "Acme CRM" has the same problem, which is why
 * this tests the name rather than comparing it to the default.
 */
export function workspaceLabel(name: string | undefined): string {
	const trimmed = name?.trim();

	if (!trimmed) return "CRM";

	return /\bcrm$/i.test(trimmed) ? trimmed : `${trimmed} CRM`;
}

export function AppHeader({
	user,
	ingchoBrand,
}: {
	user: User;
	ingchoBrand: boolean;
}) {
	const { setOpen: setMobileNavOpen } = useMobileNav();
	const { t } = useLanguage();
	const trpc = useTRPC();
	const workspaceUrl = useWorkspaceUrl();
	const workspace = useQuery(trpc.workspace.get.queryOptions());
	const label = workspaceLabel(workspace.data?.name);

	async function handleSignOut() {
		const { error } = await signOut();

		if (error) {
			toast.error(error.message ?? t("header.signOutFailed"));
			return;
		}

		window.location.assign("/sign-in");
	}

	return (
		<WorkspaceHeader>
			<div className="flex min-w-0 items-center gap-1">
				<Button
					variant="ghost"
					size="icon"
					className="md:hidden"
					aria-label={t("header.openNavigation")}
					onClick={() => setMobileNavOpen(true)}
				>
					<Menu />
				</Button>
				<WorkspaceBrand
					href={workspaceUrl()}
					aria-label={t("header.homepage")}
					wordmark={ingchoBrand ? <IngchoWordmark /> : undefined}
				>
					{label}
				</WorkspaceBrand>
			</div>

			<HeaderSearch />

			<div id="app-header-actions" className="min-w-0 flex-1" />

			<div className="ml-auto flex shrink-0 items-center gap-0.5 md:gap-1">
				<HeaderSearchButton />
				<QuickCreateMenu />
				<MessagesAction />
				<FeedbackAction />
				<GlobalChatButton />
				<AppearanceMenu />
				<LanguageMenu />
				<UserMenu
					user={user}
					onSignOut={() => {
						handleSignOut().catch(() => toast.error(t("header.signOutFailed")));
					}}
				/>
			</div>
		</WorkspaceHeader>
	);
}

const SEARCH_CATEGORIES: {
	value: "all" | "mail" | "subordinates" | QuickSearchKind;
	zh: string;
	en: string;
}[] = [
	{ value: "all", zh: "全部", en: "All" },
	{ value: "mail", zh: "邮件", en: "Mail" },
	{ value: "subordinates", zh: "下属邮件", en: "Team mail" },
	{ value: "company", zh: "客户", en: "Customers" },
	{ value: "contact", zh: "联系人", en: "Contacts" },
	{ value: "salesOrder", zh: "销售订单", en: "Sales orders" },
	{ value: "supplier", zh: "供应商", en: "Suppliers" },
	{ value: "purchaseOrder", zh: "采购订单", en: "Purchase orders" },
	{ value: "shipment", zh: "出运单", en: "Shipments" },
	{ value: "paymentRequest", zh: "请款单", en: "Payment requests" },
	{ value: "receipt", zh: "收款单", en: "Receipts" },
];

export function HeaderSearch({ lark = false }: { lark?: boolean } = {}) {
	const { language } = useLanguage();
	const pathname = usePathname();
	const router = useRouter();
	const workspaceUrl = useWorkspaceUrl();
	const openResult = useOpenSearchResult();
	const [choice, setCategory] = useState<{
		pathname: string;
		value: "all" | "mail" | "subordinates" | QuickSearchKind;
	} | null>(null);
	const category =
		choice?.pathname === pathname
			? choice.value
			: pathname.includes("/mail/subordinates")
				? "subordinates"
				: pathname.includes("/mail")
					? "mail"
					: "all";
	const isMail = category === "mail" || category === "subordinates";
	function mailSearch(text: string, advanced = false) {
		const params = new URLSearchParams({ folder: "all" });
		if (text.trim()) params.set("q", text.trim());
		if (advanced) params.set("mailSearch", "true");
		router.push(
			`${workspaceUrl(category === "subordinates" ? "/mail/subordinates" : "/mail")}?${params}`,
		);
	}
	return (
		<GlobalSearchBar
			commitOnly={isMail}
			advancedLabel={localizeUiText(language, "高级搜索", "Advanced search")}
			onAdvanced={isMail ? (text) => mailSearch(text, true) : undefined}
			categories={SEARCH_CATEGORIES.map((option) => ({
				value: option.value,
				label: localizeUiText(language, option.zh, option.en),
			}))}
			category={category}
			onCategoryChange={(value) =>
				setCategory({
					pathname,
					value:
						SEARCH_CATEGORIES.find((option) => option.value === value)?.value ??
						"all",
				})
			}
			categoryLabel={localizeUiText(language, "搜索类别", "Search category")}
			placeholder={localizeUiText(
				language,
				lark && category === "all"
					? "搜索客户、联系人、单据或邮件…"
					: "请输入搜索关键字",
				lark && category === "all"
					? "Search customers, contacts, trade records or mail…"
					: "Enter a search keyword",
			)}
			submitLabel={localizeUiText(language, "搜索", "Search")}
			onSearch={(text) =>
				category === "mail" || category === "subordinates"
					? mailSearch(text)
					: requestQuickSearch({
							text,
							kind: category === "all" ? null : category,
						})
			}
			results={
				isMail
					? undefined
					: (text, close) => (
							<QuickSearchResults
								query={text}
								kind={category === "all" ? null : category}
								onPick={(kind, id) => {
									close();
									openResult(kind, id);
								}}
								onMail={
									category === "all"
										? (value) => {
												close();
												mailSearch(value);
											}
										: undefined
								}
							/>
						)
			}
		/>
	);
}

export function HeaderSearchButton() {
	const { language } = useLanguage();
	const label = localizeUiText(language, "搜索", "Search");
	return (
		<TopBarAction
			variant="icon"
			className="md:hidden"
			aria-label={label}
			onClick={() => requestQuickSearch({ text: "", kind: null })}
		>
			<Search />
		</TopBarAction>
	);
}

const CREATE_ENTRIES = [
	{
		resource: "company",
		href: "/companies?new=true",
		zh: "新建客户",
		en: "New customer",
	},
	{
		resource: "contact",
		href: "/contacts?new=true",
		zh: "新建联系人",
		en: "New contact",
	},
] as const;

export function QuickCreateMenu() {
	const { language } = useLanguage();
	const access = useAccess();
	const workspaceUrl = useWorkspaceUrl();
	const entries = CREATE_ENTRIES.filter((entry) =>
		access.can(entry.resource, "create"),
	);
	if (entries.length === 0) return null;
	const label = localizeUiText(language, "新建", "Create");
	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<TopBarAction variant="icon" aria-label={label}>
					<Add />
				</TopBarAction>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end">
				{entries.map((entry) => (
					<DropdownMenuItem key={entry.href} asChild>
						<Link href={workspaceUrl(entry.href)}>
							{localizeUiText(language, entry.zh, entry.en)}
						</Link>
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

export function MessagesAction() {
	const { language } = useLanguage();
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const workspaceUrl = useWorkspaceUrl();
	const [open, setOpen] = useState(false);
	const summary = useQuery({
		...trpc.mailWork.summary.queryOptions(),
		refetchInterval: 60000,
		retry: false,
	});
	const feedbackSummary = useQuery({
		...trpc.feedback.unreadSummary.queryOptions(),
		refetchInterval: 60000,
		retry: false,
	});
	const inquirySummary = useQuery({
		...trpc.websiteInquiry.unreadSummary.queryOptions(),
		refetchInterval: 60000,
		retry: false,
	});
	const markInquiryRead = useMutation(
		trpc.websiteInquiry.markReminderRead.mutationOptions({
			onSettled: () =>
				queryClient.invalidateQueries(
					trpc.websiteInquiry.unreadSummary.queryFilter(),
				),
		}),
	);
	const markAllRead = useMutation({
		...trpc.feedback.markAllRead.mutationOptions(),
		onSuccess: () => {
			void queryClient.invalidateQueries({
				queryKey: trpc.feedback.unreadSummary.queryKey(),
			});
			void queryClient.invalidateQueries({
				queryKey: trpc.feedback.list.queryKey(),
			});
		},
	});
	const mailCount = summary.isSuccess
		? summary.data.needsReply + summary.data.due
		: 0;
	const feedbackCount = feedbackSummary.isSuccess
		? feedbackSummary.data.count
		: 0;
	const totalCount =
		mailCount + feedbackCount + (inquirySummary.data?.count ?? 0);
	const badge = totalCount > 0 ? totalCount : undefined;
	const label = localizeUiText(language, "消息", "Messages");
	const items = feedbackSummary.data?.items ?? [];
	const isOwner = feedbackSummary.data?.isOwner ?? false;
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<TopBarAction
					aria-label={
						badge
							? localizeUiText(
									language,
									{ parts: ["消息，", " 项待处理"], values: [badge] },
									`Messages, ${badge} to handle`,
								)
							: label
					}
				>
					<TopBarActionContent
						icon={<Notification />}
						label={label}
						badge={badge}
					/>
				</TopBarAction>
			</PopoverTrigger>
			<PopoverContent align="end" className="w-80 p-0">
				<div className="flex items-center justify-between px-3 py-2.5">
					<span className="text-sm font-medium">消息提醒</span>
					{feedbackCount > 0 ? (
						<Button
							type="button"
							variant="ghost"
							size="sm"
							className="h-6 px-2 text-xs"
							disabled={markAllRead.isPending}
							onClick={() => markAllRead.mutate()}
						>
							反馈全部已读
						</Button>
					) : null}
				</div>
				<Separator />
				<div className="p-2">
					<Link
						href={workspaceUrl("/mail?queue=all")}
						onClick={() => setOpen(false)}
						className="flex items-center justify-between rounded-md px-2.5 py-2 text-xs hover:bg-accent"
					>
						<span>待处理邮件</span>
						<span className="font-medium text-muted-foreground">
							{mailCount > 0 ? `${mailCount} 封待处理` : "前往查看"}
						</span>
					</Link>
				</div>
				<Separator />
				{!!inquirySummary.data?.items.length && (
					<>
						<div className="p-2">
							<div className="px-2.5 py-1 text-xs text-muted-foreground">
								官网询盘超时
							</div>
							<div className="max-h-48 space-y-1 overflow-y-auto">
								{inquirySummary.data.items.map(
									({ messageId, version, revision, title }) => (
										<Link
											key={messageId}
											href={workspaceUrl(
												`/mail/inquiries?reminder=${encodeURIComponent(messageId)}`,
											)}
											onClick={() => {
												markInquiryRead.mutate({
													messageId,
													version,
													revision,
												});
												setOpen(false);
											}}
											className="block truncate rounded-md px-2.5 py-2 text-xs hover:bg-accent"
										>
											{title || "查看超时询盘"}
										</Link>
									),
								)}
							</div>
						</div>
						<Separator />
					</>
				)}
				<div className="p-2">
					<div className="flex items-center justify-between px-2.5 py-1 text-xs text-muted-foreground">
						<span>系统反馈通知</span>
						<button
							type="button"
							className="text-primary hover:underline"
							onClick={() => {
								setOpen(false);
								openFeedbackPanel({
									tab: isOwner ? "all" : "mine",
									selectedId: null,
								});
							}}
						>
							{isOwner ? "全部反馈" : "我的反馈"}
						</button>
					</div>
					{items.length === 0 ? (
						<p className="px-2.5 py-3 text-center text-xs text-muted-foreground">
							暂无未读反馈通知
						</p>
					) : (
						<div className="mt-1 max-h-64 space-y-1 overflow-y-auto">
							{items.map((item) => (
								<button
									key={item.id}
									type="button"
									onClick={() => {
										setOpen(false);
										openFeedbackPanel({
											tab: isOwner ? "all" : "mine",
											selectedId: item.id,
										});
									}}
									className="flex w-full flex-col gap-0.5 rounded-md px-2.5 py-2 text-left text-xs hover:bg-accent"
								>
									<span className="truncate font-medium text-foreground">
										{item.title}
									</span>
									<span className="text-muted-foreground">
										{item.kind === "new_feedback"
											? `${item.authorName} 提交了新反馈`
											: `反馈状态已更新：${FEEDBACK_STATUS_LABELS[item.status]}`}
									</span>
								</button>
							))}
						</div>
					)}
				</div>
			</PopoverContent>
		</Popover>
	);
}

function UserMenu({ user, onSignOut }: { user: User; onSignOut: () => void }) {
	const url = useWorkspaceUrl();
	const { resolvedTheme, setTheme } = useTheme();
	const isDark = resolvedTheme === "dark";
	const { t } = useLanguage();

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					variant="ghost"
					size="icon"
					aria-label={t("header.accountMenu")}
					className="hover:bg-transparent aria-expanded:bg-transparent dark:hover:bg-transparent"
				>
					<Avatar className="size-7">
						{user.image && <AvatarImage alt={user.name} src={user.image} />}
						<AvatarFallback className="text-xs">
							{initials(user.name)}
						</AvatarFallback>
					</Avatar>
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="end" className="min-w-56">
				<DropdownMenuLabel className="flex items-center gap-2">
					<UserAvatar />
					<span className="min-w-0 truncate">{user.email}</span>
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
				<DropdownMenuItem onClick={onSignOut}>
					<Logout />
					{t("header.signOut")}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}

export function initials(name: string): string {
	return (
		name
			.split(" ")
			.map((part) => part[0])
			.filter(Boolean)
			.slice(0, 2)
			.join("")
			.toUpperCase() || "?"
	);
}

"use client";

import { grantScopes } from "@crm/db/access-policy";
import { contactDisplayName } from "@crm/db/contact-display-name";
import {
	type MailDocument,
	plainMailDocument,
	readMailDocument,
} from "@crm/db/mail-content";
import {
	defaultMailPreferences,
	type MailPreferences,
} from "@crm/db/mail-preferences";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@crm/ui/components/dropdown-menu";
import { Empty, EmptyDescription, EmptyHeader } from "@crm/ui/components/empty";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
} from "@crm/ui/components/input-group";
import { MailCategoryNav } from "@crm/ui/components/mail-category-nav";
import { MailConversationItem } from "@crm/ui/components/mail-conversation-item";
import { MailDateDivider } from "@crm/ui/components/mail-date-divider";
import { MailListAttachments } from "@crm/ui/components/mail-list-attachments";
import { MailListContent } from "@crm/ui/components/mail-list-content";
import { MailListRow, MailStarButton } from "@crm/ui/components/mail-list-row";
import { MailThreadMarkers } from "@crm/ui/components/mail-reading-context";
import { MailReplyActions } from "@crm/ui/components/mail-reply-actions";
import { MailSplitResizer } from "@crm/ui/components/mail-split-resizer";
import {
	MailAttachmentSurface,
	MailConnectionNotice,
	MailListState,
} from "@crm/ui/components/mail-state";
import { MailWorkspace } from "@crm/ui/components/mail-workspace";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Spinner } from "@crm/ui/components/spinner";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@crm/ui/components/tooltip";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import { useMailWideLayout } from "@crm/ui/hooks/use-mail-wide-layout";
import { useUiStyle } from "@crm/ui/hooks/use-ui-style";
import { mailFileAttachments } from "@crm/ui/lib/email-html";
import { mailCorrespondent } from "@crm/ui/lib/mail-correspondent";
import { mailListCorrespondentParts } from "@crm/ui/lib/mail-list-correspondent";
import { cn } from "@crm/ui/lib/utils";
import {
	type UseQueryOptions,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import {
	Archive,
	ArrowLeft,
	ChevronDown,
	ChevronLeft,
	ChevronRight,
	ExternalLink,
	FileText,
	Folder,
	Inbox,
	Info,
	Mail,
	MailOpen,
	Menu,
	MoreHorizontal,
	MoreVertical,
	PanelRight,
	Paperclip,
	Pin,
	Plus,
	RefreshCw,
	Search,
	Send,
	Settings,
	SlidersHorizontal,
	Star,
	Tag,
	Trash2,
	Undo2,
	UserRound,
	UserRoundPlus,
} from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
	parseAsBoolean,
	parseAsInteger,
	parseAsString,
	parseAsStringLiteral,
	useQueryState,
	useQueryStates,
} from "nuqs";
import {
	type CSSProperties,
	Fragment,
	type MouseEvent,
	useCallback,
	useRef,
	useState,
} from "react";
import { toast } from "sonner";
import {
	AttachmentPreview,
	type AttachmentPreviewItem,
} from "@/components/attachment-preview";
import { CustomerDocumentMailArchive } from "@/components/crm/customer-document-mail-archive";
import {
	MailQuotationPanel,
	type QuotePanelTarget,
} from "@/components/quotations/mail-quotation-panel";
import type { MailQuoteReply } from "@/components/quotations/requote-workbench";
import { useLanguage } from "@/lib/i18n";
import { composeFromDraft } from "@/lib/mail-compose-draft";
import { mailCustomerSourceText } from "@/lib/mail-customer-source";
import { mailDateGroups } from "@/lib/mail-date-groups";
import { mailFolderLabel as folderLabel } from "@/lib/mail-folder-label";
import { mailListInput as buildMailListInput } from "@/lib/mail-list-input";
import {
	mailQuotationCustomer,
	mailReadingHref,
} from "@/lib/mail-quotation-customer";
import {
	effectiveMailAttachmentFilter,
	emptyMailSearch,
	mailSearchDestination,
	mailSearchFilterUpdates,
	mailSearchParsers,
} from "@/lib/mail-search";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import type { RouterOutputs } from "@/lib/trpc/types";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceSlug, useWorkspaceUrl } from "@/lib/use-workspace-url";
import { CreateCompanySheet } from "../companies/create-company-sheet";
import type { ComposeDraft, ComposeHandle } from "./compose-dialog";
import { InquiryMailBar } from "./inquiries/inquiry-mail-bar";
import { MailAutomationDialog } from "./mail-automation-dialog";
import { MailContactCard } from "./mail-contact-card";
import { MailCustomerCreate } from "./mail-customer-create";
import { MailDisplaySettings } from "./mail-display-settings";
import { MailDistributionDialog } from "./mail-distribution-dialog";
import { MailFilters } from "./mail-filters";
import { MailImportDialog } from "./mail-import-dialog";
import { MailLibraryDialog } from "./mail-library-dialog";
import { MailListPages, MailSelectionBanner } from "./mail-list-selection";
import { MailNotificationPrompt } from "./mail-notification-prompt";
import { MailNotifications } from "./mail-notifications";
import { MailOrganizationDialog } from "./mail-organization-dialog";
import type { PendingMailData } from "./mail-pending-list";
import { MailPendingList } from "./mail-pending-list";
import {
	MailPendingMenu,
	MailPendingTime,
	type PendingMailItem,
} from "./mail-pending-menu";
import { MailExportLink, MailPurgeButton } from "./mail-purge";
import { MailReadAssist } from "./mail-read-assist";
import { MailReportDialog } from "./mail-report-dialog";
import { MailCorrespondence, MailSalesAnalysis } from "./mail-sales-assistant";
import { MailSalesGuide } from "./mail-sales-guide";
import { MailSearchDialog } from "./mail-search-dialog";
import { MailSelectionActions } from "./mail-selection-actions";
import { DeliveryBadge, MailFollowUpLinks, MailStatus } from "./mail-status";
import { MailSystemTagsDialog } from "./mail-system-tags-dialog";
import { MailToolbarHint } from "./mail-toolbar-hint";
import { MailWorkDetail, MailWorkQueue } from "./mail-work";
import { ManualLeadDialog, type ManualLeadPrefill } from "./manual-lead-dialog";
import { SendRecovery } from "./send-recovery";
import { SyncHealth } from "./sync-health";

const ComposeDialog = dynamic(() =>
	import("./compose-dialog").then((module) => module.ComposeDialog),
);
const MailCustomerPanel = dynamic(() =>
	import("./mail-customer-research").then((module) => module.MailCustomerPanel),
);
const TranslatedThreadMessage = dynamic(() =>
	import("./translated-thread-message").then(
		(module) => module.TranslatedThreadMessage,
	),
);

type MailView = "all" | "unread" | "starred";
type LinkView = "all" | "linked" | "unlinked";

const MAILBOX_POLL_INTERVAL_MS = 30_000;

function canonicalFolder(value: string): string {
	if (!value.trim()) return "inbox";
	const lower = value.toLowerCase();
	if (lower === "inbox" || value === "收件箱") return "inbox";
	if (lower === "sent" || value === "已发送邮件") return "sent";
	return value;
}

function formatBytes(bytes: number | null): string {
	if (!bytes) return "";
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type MailThread = RouterOutputs["google"]["thread"];

function MailMessageActions({
	messageId,
	tagIds,
	canTag,
	onChanged,
}: {
	messageId: string;
	tagIds: string[];
	canTag: boolean;
	onChanged: () => Promise<unknown>;
}) {
	const access = useAccess();
	const { language } = useLanguage();
	const [tagsOpen, setTagsOpen] = useState(false);
	const canExport = access.can("mail", "export");
	if (!canTag && !canExport) return null;
	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						size="icon-xs"
						variant="ghost"
						aria-label={localizeUiText(
							language,
							"邮件更多操作",
							"Message actions",
						)}
						title={localizeUiText(language, "更多", "More")}
					>
						<MoreVertical />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">
					{canTag ? (
						<DropdownMenuItem onSelect={() => setTagsOpen(true)}>
							{localizeUiText(language, "系统邮件标签", "System mail tags")}
						</DropdownMenuItem>
					) : null}
					{canExport ? (
						<DropdownMenuItem asChild>
							<MailExportLink messageId={messageId} />
						</DropdownMenuItem>
					) : null}
				</DropdownMenuContent>
			</DropdownMenu>
			{canTag ? (
				<MailSystemTagsDialog
					messageId={messageId}
					tagIds={tagIds}
					onChanged={onChanged}
					open={tagsOpen}
					onOpenChange={setTagsOpen}
				/>
			) : null}
		</>
	);
}

function MailMessageAttachments({
	message,
	canDownload,
	company,
	onImport,
}: {
	message: MailThread["messages"][number];
	onImport?: (id: string, filename: string) => void;
	canDownload: MailThread["canDownload"];
	company: MailThread["company"];
}) {
	const { language } = useLanguage();
	const files = mailFileAttachments(
		message.bodyHtml,
		message.attachments ?? [],
	);
	if (!files.length) return null;
	const previewItems: AttachmentPreviewItem[] = files.map((item) => ({
		pdfSource: { kind: "emailAttachment", documentId: item.id },
		filename: item.filename,
		mimeType: item.mimeType,
		url: `/api/mail/attachments/${encodeURIComponent(item.id)}`,
	}));
	return (
		<section data-slot="mail-message-attachments">
			<h3>
				{localizeUiText(
					language,
					{ parts: ["附件（", " 个）"], values: [files.length] },
					`Attachments (${files.length})`,
				)}
			</h3>
			<div data-slot="mail-attachment-list">
				{files.map((attachment, index) => (
					<MailAttachment
						key={attachment.id}
						attachment={attachment}
						onImport={onImport}
						canDownload={canDownload}
						company={company}
						previewItems={previewItems}
						index={index}
					/>
				))}
			</div>
		</section>
	);
}

function MailAttachment({
	attachment,
	canDownload = true,
	company,
	onImport,
	previewItems,
	index,
}: {
	canDownload?: boolean;
	onImport?: (id: string, filename: string) => void;
	company?: { id: string; poolState: "PRIVATE" | "PUBLIC" } | null;
	previewItems: readonly AttachmentPreviewItem[];
	index: number;
	attachment: {
		id: string;
		filename: string;
		mimeType: string | null;
		size: number | null;
	};
}) {
	const { t } = useLanguage();
	const url = `/api/mail/attachments/${encodeURIComponent(attachment.id)}`;

	if (!canDownload)
		return (
			<MailAttachmentSurface>
				<Paperclip className="size-3.5 shrink-0" />
				<span title="该邮箱未授权下载附件">
					{attachment.filename} · 仅查看邮件
				</span>
			</MailAttachmentSurface>
		);
	return (
		<MailAttachmentSurface>
			<Paperclip className="size-3.5 shrink-0" />
			{onImport && /\.(xlsx?|docx)$/i.test(attachment.filename) && (
				<Button
					variant="link"
					size="sm"
					onClick={() => onImport(attachment.id, attachment.filename)}
				>
					纳入报价库
				</Button>
			)}
			<AttachmentPreview
				filename={attachment.filename}
				mimeType={attachment.mimeType}
				url={url}
				items={previewItems}
				initialIndex={index}
				className="max-w-56 hover:text-foreground"
			/>
			{attachment.size ? (
				<span className="shrink-0 text-xs">{formatBytes(attachment.size)}</span>
			) : null}
			<a
				href={url}
				download={attachment.filename}
				className="shrink-0 rounded px-1 text-xs hover:bg-muted hover:text-foreground"
				title={t("common.download")}
			>
				{t("mail.saveAttachment")}
			</a>
			{company ? (
				<CustomerDocumentMailArchive
					companyId={company.id}
					publicPool={company.poolState === "PUBLIC"}
					attachment={attachment}
					canDownload={canDownload}
				/>
			) : null}
		</MailAttachmentSurface>
	);
}

export { composeFromDraft };

export function Mailbox() {
	const { uiStyle } = useUiStyle();
	const lark = uiStyle === "lark";
	const workspaceSlug = useWorkspaceSlug();
	const inlineCustomerActions =
		lark && (workspaceSlug === "pangoo" || workspaceSlug === "ingcho");
	const inlineCustomerFocus = useDialogReturnFocus();
	const [assistantTab, setAssistantTab] = useState<{
		threadId: string;
		tab: string;
	} | null>(null);
	const access = useAccess();
	const cache = useCrmCache();
	const [recoveryView, setRecoveryView] = useQueryState(
		"recovery",
		parseAsStringLiteral(["pending", "history", "failed"] as const),
	);
	const recoveryOpen = recoveryView !== null;
	function setRecoveryOpen(open: boolean) {
		void setRecoveryView(open ? (recoveryView ?? "pending") : null);
	}
	const [importOpen, setImportOpen] = useState(false);
	const [inlineCustomer, setInlineCustomer] = useState<{
		threadId: string;
		source: { messageId: string; email: string };
		name: string;
		email: string;
		text: string;
	} | null>(null);
	const [reporting, setReporting] = useState<{
		threadId: string;
		messages: { id: string; fromEmail: string }[];
	} | null>(null);
	const { language, locale, t } = useLanguage();
	const trpc = useTRPC();
	const workspaceUrl = useWorkspaceUrl();
	const queryClient = useQueryClient();
	const [folder, setFolder] = useQueryState(
		"folder",
		parseAsString.withDefault("inbox"),
	);
	const [mailPage, setMailPage] = useQueryState(
		"mailPage",
		parseAsInteger.withDefault(1),
	);
	const [mailOrigin] = useQueryStates({
		fromCustomer: parseAsString,
		customerMessage: parseAsString,
	});
	const [selectedMessage, setSelectedMessage] = useQueryState(
		"message",
		parseAsString,
	);
	const [search, setSearch] = useQueryState("q", parseAsString.withDefault(""));
	const [queue, setQueue] = useQueryState(
		"queue",
		parseAsStringLiteral(["all", "reply", "due"] as const),
	);
	const [pendingFilters, setPendingFilters] = useQueryStates({
		pendingView: parseAsStringLiteral([
			"needs",
			"scheduled",
			"done",
		] as const).withDefault("needs"),
		pendingAccount: parseAsString,
		pendingCustomers: parseAsBoolean.withDefault(false),
		pendingPage: parseAsInteger.withDefault(1),
		pendingSearch: parseAsString.withDefault(""),
	});
	const [advanced, setAdvanced] = useQueryStates(mailSearchParsers);
	const [globalSearchOpen, setGlobalSearchOpen] = useQueryState(
		"mailSearch",
		parseAsBoolean.withDefault(false),
	);
	const attachmentFilter = effectiveMailAttachmentFilter(
		advanced.attachmentFilter,
		advanced.hasAttachment,
	);
	const [selected, setSelected] = useQueryState("thread", parseAsString);
	const [view, setView] = useQueryState(
		"filter",
		parseAsString.withDefault("all"),
	);
	const [link, setLink] = useQueryState(
		"link",
		parseAsString.withDefault("all"),
	);
	const [category, setCategory] = useQueryState(
		"category",
		parseAsString.withDefault("all"),
	);
	const [correspondence, setCorrespondence] = useQueryState(
		"correspondence",
		parseAsStringLiteral([
			"all",
			"CUSTOMER",
			"COLLEAGUE",
			"ADDRESS_BOOK",
			"OTHER",
		] as const).withDefault("all"),
	);
	const [scope, setScope] = useQueryState(
		"scope",
		parseAsStringLiteral(["mine", "shared"] as const).withDefault("mine"),
	);
	const [mailboxAccountId, setMailboxAccountId] = useQueryState(
		"account",
		parseAsString,
	);
	const accounts = useQuery({
		...trpc.mailAccounts.list.queryOptions(),
		refetchInterval: MAILBOX_POLL_INTERVAL_MS,
	});
	const selectedAccount = accounts.data?.items.find(
		(account) => account.id === mailboxAccountId,
	);
	const syncingInboxHistory = accounts.data?.items.some(
		(account) =>
			account.initialInboxSync &&
			(!mailboxAccountId || account.id === mailboxAccountId),
	);
	const preferences = useQuery(
		trpc.mailSettings.preferences.queryOptions({
			mailboxAccountId: selectedAccount?.owned ? selectedAccount.id : undefined,
		}) as UseQueryOptions<{ effective: MailPreferences }>,
	);
	const mailPreferences =
		preferences.data?.effective ?? defaultMailPreferences();
	const timeFormat = new Intl.DateTimeFormat(locale, {
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
		timeZone: mailPreferences.timeZone,
	});
	const [automationOpen, setAutomationOpen] = useState(false);
	const [organizationView, setOrganizationView] = useState<{
		messageIds?: string[];
		mode?: "folder" | "labels";
	} | null>(null);
	const router = useRouter();
	const [readingView, setReadingView] = useQueryState(
		"reading",
		parseAsStringLiteral(["expanded"] as const),
	);
	const expandedReading = readingView === "expanded";
	const [foldersCollapsed, setFoldersCollapsed] = useState(false);
	const [listToolsOpen, setListToolsOpen] = useState(false);
	const [manualRatio, setListRatio] = useState<number | null>(null);
	const [columnsWidth, setColumnsWidth] = useState(0);
	const columnsRef = useRef<HTMLDivElement>(null);
	const measureColumns = useCallback(
		(node: HTMLDivElement | null) => {
			columnsRef.current = node;
			if (!node || !lark) return;
			const observer = new ResizeObserver(([entry]) => {
				if (entry) setColumnsWidth(entry.contentRect.width);
			});
			observer.observe(node);
			return () => {
				observer.disconnect();
				columnsRef.current = null;
			};
		},
		[lark],
	);
	const availableWidth = columnsWidth - (foldersCollapsed ? 0 : 200);
	const defaultRatio =
		lark && availableWidth > 0
			? Math.min(45, Math.max(24, 34000 / availableWidth))
			: 30;
	const listRatio = manualRatio ?? defaultRatio;
	const activeRowRef = useCallback((node: HTMLDivElement | null) => {
		node?.scrollIntoView({ block: "nearest" });
	}, []);
	const wideLayout = useMailWideLayout();
	const [customerPanelPreference, setCustomerPanelPreference] = useState<
		boolean | null
	>(null);
	const customerPanelOpen =
		customerPanelPreference ?? (wideLayout && (!lark || expandedReading));
	const [expandedFolders, setExpandedFolders] = useState<string[]>(["inbox"]);
	const selectionKey = JSON.stringify({
		folder,
		queue,
		search,
		advanced,
		view,
		link,
		category,
		correspondence,
		scope,
		mailboxAccountId,
		pendingFilters,
		mailPage,
		aggregate: mailPreferences.aggregateMail,
	});
	const [selectionState, setSelectionState] = useState<{
		key: string;
		ids: string[];
	}>({ key: selectionKey, ids: [] });
	const [allState, setAllState] = useState<{
		key: string;
		messageIds: string[];
		rowIds: string[];
		pendingRows: PendingMailData["rows"];
		pendingItems: PendingMailItem[];
	} | null>(null);
	const [selectingAll, setSelectingAll] = useState(false);
	const allSelection = allState?.key === selectionKey ? allState : null;
	const selection =
		selectionState.key === selectionKey ? selectionState.ids : [];
	function setSelection(next: string[] | ((current: string[]) => string[])) {
		setAllState(null);
		setSelectionState({
			key: selectionKey,
			ids: typeof next === "function" ? next(selection) : next,
		});
	}
	const [composeOpen, setComposeOpen] = useState(false);
	const [inlineCompose, setInlineCompose] = useState(false);
	const composeRef = useRef<ComposeHandle>(null);
	const changingState = useRef(false);
	const [composeDraft, setComposeDraft] = useState<ComposeDraft | null>(null);
	const [manualLead, setManualLead] = useState<ManualLeadPrefill | null>(null);

	const normalizedFolder = canonicalFolder(folder);
	const pendingMode = normalizedFolder === "pending" || queue === "all";
	const pendingAccount = pendingFilters.pendingAccount;
	const pendingInput = {
		view: pendingFilters.pendingView,
		customersOnly: pendingFilters.pendingCustomers,
		page: Math.max(1, pendingFilters.pendingPage),
		search: pendingFilters.pendingSearch,
		mailboxAccountId: pendingAccount ?? undefined,
	};
	const pendingList = useQuery({
		...trpc.mailWork.pendingList.queryOptions(pendingInput),
		enabled: pendingMode,
		refetchInterval: 15000,
	});
	const normalizedView: MailView =
		view === "unread" || view === "starred" ? view : "all";
	const normalizedLink: LinkView =
		link === "linked" || link === "unlinked" ? link : "all";
	const crmTrash = normalizedFolder === "crm-trash";
	const inbox = normalizedFolder === "inbox" && !pendingMode;
	const listRefreshInterval = inbox ? 15_000 : MAILBOX_POLL_INTERVAL_MS;

	const listInput = buildMailListInput(mailPreferences, {
		folder: normalizedFolder,
		mailboxAccountId: mailboxAccountId ?? undefined,
		scope,
		search,
		filters: { ...advanced, attachmentFilter },
		view: normalizedView,
		link: normalizedLink,
		correspondence,
		category,
	});
	const list = useQuery({
		...trpc.google.threads.queryOptions({
			...listInput,
			page: Math.max(1, mailPage),
		}),
		enabled:
			normalizedFolder !== "drafts" && !pendingMode && !preferences.isPending,
		refetchInterval:
			syncingInboxHistory && scope === "mine" ? 4_000 : listRefreshInterval,
		refetchOnWindowFocus: inbox ? "always" : true,
	});

	const counts = useQuery({
		...trpc.google.mailCounts.queryOptions({
			scope,
			mailboxAccountId: mailboxAccountId ?? undefined,
		}),
		enabled: !list.isPending || normalizedFolder === "drafts" || pendingMode,
		refetchInterval: listRefreshInterval,
		refetchOnWindowFocus: inbox ? "always" : true,
	});
	const drafts = useQuery({
		...trpc.google.drafts.queryOptions(),
		refetchInterval: MAILBOX_POLL_INTERVAL_MS,
		retry: false,
	});
	const visibleDrafts = drafts.isError ? [] : (drafts.data ?? []);
	const refreshDrafts = useMutation(
		trpc.google.refreshDrafts.mutationOptions({
			async onSuccess(result) {
				await drafts.refetch();
				if (!result.supported)
					toast.info(
						localizeUiText(
							language,
							"请先绑定自己的 Zoho 邮箱",
							"Connect your Zoho mailbox first",
						),
					);
				else if (result.conflicts)
					toast.warning(
						localizeUiText(
							language,
							"部分草稿在两端均有修改，已保留两个版本。",
							"Some drafts changed on both sides. Both versions were kept.",
						),
					);
				else if (result.failed)
					toast.warning(
						localizeUiText(
							language,
							"部分草稿同步未完成，请稍后重试。",
							"Some drafts did not sync. Try again later.",
						),
					);
				else
					toast.success(
						localizeUiText(language, "Zoho 草稿已同步", "Zoho drafts synced"),
					);
			},
			onError: () =>
				toast.error(
					localizeUiText(
						language,
						"无法同步 Zoho 草稿，请稍后重试。",
						"Zoho drafts could not be synced. Try again later.",
					),
				),
		}),
	);
	const connection = useQuery({
		...trpc.google.zohoStatus.queryOptions(),
		select: (status) => ({
			connected: status.connected,
			canSend: status.canSend,
			email: status.email,
			folders: status.folders,
		}),
	});
	const google = useQuery({
		...trpc.google.status.queryOptions(),
		select: (status) => ({
			connected: status.sources.some(
				(source) => source.source === "gmail" && source.connected,
			),
		}),
	});
	const thread = useQuery({
		...trpc.google.thread.queryOptions({
			threadId: selected ?? "",
			mailboxAccountId:
				(pendingMode ? pendingAccount : mailboxAccountId) ?? undefined,
			...(inlineCustomerActions || access.can("company", "read")
				? { includeCustomerActions: true }
				: {}),
		}),
		select: (data) => {
			const conversation = { ...data, conversationMessages: data.messages };
			return selectedMessage && !mailPreferences.aggregateMail && !pendingMode
				? {
						...conversation,
						subject:
							data.messages.find((message) => message.id === selectedMessage)
								?.subject ?? data.subject,
						messages: data.messages.filter(
							(message) => message.id === selectedMessage,
						),
					}
				: conversation;
		},
		enabled: Boolean(selected),
		refetchInterval: selected ? MAILBOX_POLL_INTERVAL_MS : false,
		refetchIntervalInBackground: Boolean(selected),
		retry: false,
	});

	const messageState = useMutation(
		trpc.google.bulkMessageState.mutationOptions({
			onSuccess: () => void invalidateMail(),
			onError: (error) => toast.error(error.message),
		}),
	);

	function invalidateMail() {
		return Promise.all([
			queryClient.invalidateQueries(trpc.dashboard.insights.pathFilter()),
			queryClient.invalidateQueries(trpc.mailWork.pathFilter()),
			queryClient.invalidateQueries({
				queryKey: trpc.google.threads.pathKey(),
			}),
			queryClient.invalidateQueries({
				queryKey: trpc.google.mailCounts.pathKey(),
			}),
			queryClient.invalidateQueries({ queryKey: trpc.google.thread.pathKey() }),
		]);
	}

	const refresh = useMutation(
		trpc.google.refreshMail.mutationOptions({
			onSuccess: async (result) => {
				if (result.complete) toast.success(t("mail.refreshed"));
				else toast.warning(t("mail.syncPending"));
				await Promise.all([
					invalidateMail(),
					cache.google(),
					cache.zoho(),
					cache.mailDelivery(),
				]);
			},
			onError: async (error) => {
				toast.error(error.message);
				await Promise.all([cache.google(), cache.zoho()]);
			},
		}),
	);
	const markRead = useMutation(
		trpc.google.markThreadRead.mutationOptions({
			onSuccess: () => void invalidateMail(),
			onError: (error) => toast.error(error.message),
		}),
	);
	const toggleStar = useMutation(
		trpc.google.toggleThreadStar.mutationOptions({
			onSuccess: () => void invalidateMail(),
			onError: (error) => toast.error(error.message),
		}),
	);
	const pinMessage = useMutation(
		trpc.google.setMessagePinned.mutationOptions({
			onSuccess: () => void invalidateMail(),
			onError: (error) => toast.error(error.message),
		}),
	);
	const undo = useMutation(
		trpc.google.undoMailState.mutationOptions({
			onSuccess: () => {
				toast.success(
					language !== "en" ? localizeUiText(language, "已撤销") : "Undone",
				);
				void invalidateMail();
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	function advanceReading(
		jump: "next" | "list",
		excluded = selected ? [selected] : [],
	) {
		if (!selected || !excluded.includes(selected)) return;
		const index = readingThreads.findIndex((entry) => entry.id === selected);
		const remaining = readingThreads.filter(
			(entry) => !excluded.includes(entry.id),
		);
		const next =
			jump === "next"
				? (remaining.find((entry) => readingThreads.indexOf(entry) > index) ??
					remaining.at(-1))
				: undefined;
		void setSelected(next?.id ?? null);
		if (next?.unread) markRead.mutate({ threadId: next.id, read: true });
	}
	const reportSpam = useMutation(
		trpc.mailOrganization.reportSpam.mutationOptions({
			onSuccess: async () => {
				if (reporting)
					advanceReading(mailPreferences.afterReport, [reporting.threadId]);
				setReporting(null);
				setSelection([]);
				await Promise.all([invalidateMail(), cache.mailOrganization()]);
				toast.success(
					language !== "en"
						? localizeUiText(language, "已处理个人垃圾邮件")
						: "Spam reported for your view",
				);
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const bulk = useMutation(
		trpc.google.bulkThreadStateUndoable.mutationOptions({
			onSuccess: (result, input) => {
				const token = result.undoToken;
				setSelection([]);
				if (
					selected &&
					input.threadIds.includes(selected) &&
					["trash", "archive", "restore", "unarchive"].includes(input.action)
				) {
					const jump =
						input.action === "trash"
							? mailPreferences.afterDelete
							: mailPreferences.afterMove;
					advanceReading(jump, input.threadIds);
				}
				toast.success(t("mail.updated", { count: result.updated }), {
					duration: 8000,
					action:
						token && access.can("mail", "delete")
							? {
									label:
										language !== "en"
											? localizeUiText(language, "撤销")
											: "Undo",
									onClick: () => undo.mutate({ token }),
								}
							: undefined,
				});
				void invalidateMail();
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	async function changeState(input: Parameters<typeof bulk.mutate>[0]) {
		if (changingState.current || bulk.isPending || undo.isPending) return;
		changingState.current = true;
		try {
			if (await leaveComposer()) {
				if (
					selectedMessage &&
					!mailPreferences.aggregateMail &&
					input.threadIds.length === 1 &&
					input.threadIds[0] === selected
				) {
					await messageState.mutateAsync({
						messageIds: [selectedMessage],
						action: input.action,
					});
					if (
						["trash", "archive", "restore", "unarchive"].includes(input.action)
					)
						await setSelected(null);
				} else await bulk.mutateAsync(input);
			}
		} catch {
		} finally {
			changingState.current = false;
		}
	}
	const createCustomer = useMutation(
		trpc.google.createCustomerFromThread.mutationOptions({
			onSuccess: (result) => {
				if (result.status === "created") {
					toast.success(t("mail.customerCreated"));
				} else if (result.status === "matched") {
					toast.success(t("mail.customerMatched"));
				} else if (result.status === "already-linked") {
					toast.info(t("mail.alreadyLinked"));
				} else {
					openManualLead(
						result.status === "unavailable" ? "unavailable" : "unidentified",
					);
				}
				void invalidateMail();
			},
			onError: (error) => toast.error(error.message),
		}),
	);
	const relink = useMutation(
		trpc.google.relinkUnmatched.mutationOptions({
			onSuccess: (result) => {
				toast.success(t("mail.relinked", { count: result.relinked }));
				void invalidateMail();
			},
			onError: (error) => toast.error(error.message),
		}),
	);

	const threads = list.data?.threads ?? [];
	const dateGroups = mailDateGroups(
		threads.map((entry) => new Date(entry.lastMessageAt)),
		new Date(),
		language,
		mailPreferences.timeZone,
	);
	const correspondent = mailCorrespondent(thread.data?.messages ?? []);
	const canIntakeMailCustomer = Boolean(
		thread.data?.canManage &&
			correspondent?.email &&
			!thread.data.company &&
			!thread.data.contact &&
			access.can("mail", "intake"),
	);
	const canCreateMailCustomer =
		canIntakeMailCustomer &&
		access.can("company", "create") &&
		access.can("contact", "create");
	const canCreateInlineCustomer =
		access.can("mail", "intake") &&
		access.can("company", "create") &&
		access.can("contact", "create");
	const readingMessage =
		thread.data?.messages.find((message) => message.id === selectedMessage) ??
		thread.data?.messages[0];
	const selectedThread =
		threads.find(
			(entry) =>
				entry.id === selected &&
				(!selectedMessage || entry.latest.id === selectedMessage),
		) ?? null;
	const detailStarred =
		selectedThread?.starred ??
		thread.data?.messages.some((message) => message.starred) ??
		false;
	const detailUnread =
		selectedThread?.unread ??
		thread.data?.messages.some((message) => !message.isRead) ??
		false;
	const anyConnected =
		connection.data?.connected ||
		google.data?.connected ||
		accounts.data?.items.some((account) => account.enabled && account.canRead);
	const hasOwnMailbox =
		connection.data?.connected ||
		google.data?.connected ||
		accounts.data?.items.some((account) => account.owned);
	const sendingMailboxes = useQuery({
		...trpc.access.mailboxes.queryOptions(),
		refetchInterval: 15000,
	});
	const canSend =
		((connection.data?.canSend ?? false) ||
			accounts.data?.items.some((entry) => entry.canSend) === true ||
			sendingMailboxes.data?.some((entry) => entry.canSend) === true) &&
		access.can("mail", "create");
	const disconnected =
		!anyConnected &&
		connection.isSuccess &&
		google.isSuccess &&
		accounts.isSuccess;
	const replyDisabledLink =
		(thread.data?.canReply ?? false) &&
		!canSend &&
		(!anyConnected || !hasOwnMailbox)
			? {
					href: workspaceUrl("/settings/mail-accounts"),
					label: localizeUiText(language, "去检查邮箱", "Check mailbox"),
				}
			: undefined;
	const identityCounts = counts.isError
		? []
		: (counts.data ?? []).filter((item) => item.kind === "IDENTITY");
	const folderCounts = counts.isError
		? []
		: (counts.data ?? []).filter((item) => item.kind !== "IDENTITY");
	const countByPath = new Map(folderCounts.map((item) => [item.path, item]));
	const providerFolderLabel = (value: string, kind?: string) =>
		countByPath.get(value)?.name || folderLabel(value, kind, t);
	const inboxCount = folderCounts.find((item) => item.kind === "INBOX")?.unread;
	const folderItems = [
		{
			value: "all",
			label: t("mail.allMail"),
			icon: Mail,
			count: countByPath.get("all")?.unread,
		},
		{ value: "inbox", label: t("mail.inbox"), icon: Inbox, count: inboxCount },
		{
			value: "pending",
			label: localizeUiText(language, "待处理邮件", "Pending mail"),
			icon: Inbox,
		},
		{ value: "sent", label: t("mail.sent"), icon: Send },
		{
			value: "bulk",
			label:
				language !== "en" ? localizeUiText(language, "群发箱") : "Bulk mailbox",
			icon: Send,
		},
		...folderCounts
			.filter((item) => item.kind === "OTHER")
			.map((item) => ({
				value: item.path,
				label: providerFolderLabel(item.path, item.kind),
				icon: Archive,
				count: countByPath.get(item.path)?.unread,
			})),
		{
			value: "drafts",
			label: t("mail.drafts"),
			icon: FileText,
			count: visibleDrafts.length,
		},
		{
			value: "crm-archive",
			label: folderLabel("crm-archive", undefined, t),
			icon: Archive,
			count: countByPath.get("crm-archive")?.unread,
		},
		{
			value: "crm-trash",
			label: folderLabel("crm-trash", undefined, t),
			icon: Trash2,
			count: countByPath.get("crm-trash")?.unread,
		},
	];

	const [forwarding, setForwarding] = useState<{
		id: string;
		attachments: { id: string; filename: string }[];
	} | null>(null);
	const [omitted, setOmitted] = useState<string[]>([]);
	const workOpen = queue === "reply" || queue === "due";
	const workFocus = queue ?? "all";
	const [syncOpen, setSyncOpen] = useState(false);
	const [libraryOpen, setLibraryOpen] = useState(false);
	function openCompose(initial: ComposeDraft | null, inline = false) {
		if (mailPreferences.composeInNewWindow && initial?.draftId) {
			const opened = window.open(
				`${window.location.pathname}/compose?draftId=${encodeURIComponent(initial.draftId)}`,
				"_blank",
				"popup,width=1100,height=850",
			);
			if (opened) return;
			toast.warning(
				language !== "en"
					? localizeUiText(language, "新窗口被浏览器阻止，已在当前页面打开。")
					: "The browser blocked the new window. Opened here instead.",
			);
		}
		setInlineCompose(inline);
		setComposeDraft(initial);
		setComposeOpen(true);
	}

	function openManualLead(reason: ManualLeadPrefill["reason"]) {
		if (!selected || !thread.data) return;
		const inbound = thread.data.messages.find(
			(message) => message.direction === "INBOUND",
		);
		const nameParts = (inbound?.fromName ?? "")
			.trim()
			.split(/\s+/)
			.filter(Boolean);
		setManualLead({
			threadId: selected,
			reason,
			email: inbound?.fromEmail ?? "",
			firstName: nameParts[0] ?? "",
			lastName: nameParts.length > 1 ? nameParts.slice(1).join(" ") : "",
		});
	}

	async function leaveComposer() {
		return !composeOpen || (await composeRef.current?.close()) === true;
	}

	async function openSavedDraft(draftId: string) {
		try {
			if (!(await leaveComposer())) return;
			const draft = await queryClient.fetchQuery(
				trpc.google.draft.queryOptions({ draftId }, { staleTime: 0 }),
			);
			if (draft.status === "SENDING") setRecoveryOpen(true);
			else openCompose(composeFromDraft(draft));
		} catch (error) {
			toast.error(error instanceof Error ? error.message : String(error));
		}
	}

	async function openCustomer(href: string) {
		if (await leaveComposer()) router.push(href);
	}

	function followCustomerLink(event: MouseEvent<HTMLAnchorElement>) {
		if (
			event.button !== 0 ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		)
			return;
		event.preventDefault();
		void openCustomer(event.currentTarget.href);
	}

	function renderMailCustomerAction(
		message: RouterOutputs["google"]["thread"]["messages"][number],
		address: string,
		name: string | null,
	) {
		const email = address.trim().toLowerCase();
		const threadId = thread.data?.id;
		const action = thread.data?.customerActions?.[message.id]?.[email];
		if (!inlineCustomerActions || !threadId || !action) return null;
		if (action.kind !== "create") {
			if (!access.can(action.kind, "read")) return null;
			const path = action.kind === "company" ? "companies" : "contacts";
			return (
				<Button variant="outline-primary" size="sm" asChild>
					<Link
						href={workspaceUrl(`/${path}/${action.id}`)}
						onClick={followCustomerLink}
						aria-label={t("mail.viewCustomerForAddress", { email: address })}
					>
						<UserRound aria-hidden="true" />
						{t("mail.viewCustomer")}
					</Link>
				</Button>
			);
		}
		if (!canCreateInlineCustomer) return null;
		return (
			<Button
				type="button"
				variant="outline-primary"
				size="sm"
				aria-label={t("mail.addCustomerForAddress", { email: address })}
				onClick={(event) => {
					inlineCustomerFocus.rememberTrigger(event.currentTarget);
					setInlineCustomer({
						threadId,
						source: { messageId: message.id, email },
						name: name || address,
						email,
						text: mailCustomerSourceText(
							[message],
							email,
							message.body || message.snippet || "",
						),
					});
				}}
			>
				<UserRoundPlus aria-hidden="true" />
				{t("company.addCustomer")}
			</Button>
		);
	}

	async function openFolder(next: string) {
		if (!(await leaveComposer())) return;
		if (next === "bulk") {
			setAutomationOpen(true);
			return;
		}
		void setMailPage(1);
		void setSelectedMessage(null);
		void setFolder(next);
		void setQueue(null);
		if (next !== "inbox") void setCorrespondence("all");
		void setSelected(null);
		setSelection([]);
	}
	async function updatePendingFilters(values: Partial<typeof pendingFilters>) {
		if (!(await leaveComposer())) return;
		setSelection([]);
		void setSelected(null);
		void setSelectedMessage(null);
		void setPendingFilters(values);
	}

	async function openThread(
		id: string,
		unread: boolean,
		trigger?: HTMLButtonElement,
		messageId?: string,
	) {
		if (id !== selected && !(await leaveComposer())) return;
		void setReadingView(null);
		await setSelectedMessage(messageId ?? null);
		await setSelected(id);
		trigger?.scrollIntoView({ block: "nearest" });
		if (unread) {
			if (messageId)
				messageState.mutate({ messageIds: [messageId], action: "read" });
			else markRead.mutate({ threadId: id, read: true });
		}
	}

	const readingThreads = pendingMode
		? (pendingList.data?.rows ?? []).map((row) => ({
				id: row.threadId,
				unread: !row.message.isRead,
				messageId: pendingAccount ? row.message.id : undefined,
			}))
		: threads.map((entry) => ({
				...entry,
				messageId: mailPreferences.aggregateMail ? undefined : entry.latest.id,
			}));
	const readingIndex = readingThreads.findIndex(
		(entry) =>
			entry.id === selected &&
			(!selectedMessage || entry.messageId === selectedMessage),
	);
	async function readAdjacent(direction: -1 | 1) {
		const next = readingThreads[readingIndex + direction];
		if (!next || !(await leaveComposer())) return;
		await openThread(next.id, next.unread, undefined, next.messageId);
	}

	function toggleSelection(id: string, checked: boolean) {
		setSelection((current) =>
			checked
				? [...new Set([...current, id])]
				: (allSelection
						? threads.map((entry) => entry.rowKey)
						: current
					).filter((value) => value !== id),
		);
	}

	function selectAll() {
		setSelection(
			allSelection || selection.length === threads.length
				? []
				: threads.map((entry) => entry.rowKey),
		);
	}

	const [quoteTarget, setQuoteTarget] = useState<QuotePanelTarget | null>(null);
	const startingCompose = useRef(false);
	const starter = useMutation(trpc.google.startCompose.mutationOptions());
	async function startMessage(
		mode: "NEW" | "REPLY" | "REPLY_ALL" | "FORWARD",
		messageId?: string,
		omitAttachmentIds: string[] = [],
		inlineReply = false,
		guideBody?: string,
		guideDocument?: MailDocument,
		quotationPrefill?: Parameters<MailQuoteReply>[0],
	) {
		if (startingCompose.current) return false;
		startingCompose.current = true;
		try {
			if (!(await leaveComposer())) return false;
			const result = await starter.mutateAsync({
				mode,
				mailboxAccountId:
					mode === "NEW" && selectedAccount?.canSend
						? selectedAccount.id
						: undefined,
				messageId,
				omitAttachmentIds,
				quotationPrefill,
			});
			const draft = composeFromDraft(result.draft);
			if (guideBody) {
				const original = readMailDocument(draft.editorDocument);
				const insertion = guideDocument ?? plainMailDocument(guideBody);
				draft.editorDocument = {
					...insertion,
					content: [
						...insertion.content,
						...(original?.content ?? plainMailDocument(draft.body).content),
					],
				};
				draft.body = `${guideBody}\n\n${draft.body}`;
			}
			openCompose(
				draft,
				inlineReply && (mode === "REPLY" || mode === "REPLY_ALL"),
			);
			for (const notice of result.notices) toast.warning(notice);
			return true;
		} catch (error) {
			toast.error(error instanceof Error ? error.message : String(error));
			return false;
		} finally {
			startingCompose.current = false;
			await cache.drafts();
		}
	}
	function replyToThread(
		mode: "reply" | "reply-all" | "forward",
		inlineReply = false,
	) {
		const last = readingMessage;
		if (!last || !thread.data?.canReply || !canSend || starter.isPending)
			return;
		if (mode === "forward") {
			setOmitted([]);
			setForwarding({ id: last.id, attachments: last.attachments });
		} else
			void startMessage(
				mode === "reply-all" ? "REPLY_ALL" : "REPLY",
				last.id,
				[],
				inlineReply,
			);
	}

	const readableAccounts =
		accounts.data?.items.filter(
			(account) =>
				account.canRead &&
				account.enabled &&
				account.owned === (scope === "mine"),
		) ?? [];
	async function openAccountFolder(
		accountId: string | null,
		nextFolder: string,
	) {
		if (!(await leaveComposer())) return;
		if (
			accountId &&
			!readableAccounts.some((account) => account.id === accountId)
		)
			return;
		void setMailboxAccountId(accountId);
		void setAdvanced({ mailboxAccountIds: null });
		void setSelected(null);
		void setFolder(nextFolder);
		if (nextFolder !== "inbox") void setCorrespondence("all");
		setSelection([]);
	}
	const mailFilters = (
		<MailFilters
			label={t("table.filters")}
			groups={[
				{
					id: "scope",
					label: t("mailSharing.mailScope"),
					value: scope,
					options: [
						{ value: "mine", label: t("mailSharing.mine") },
						{ value: "shared", label: t("mailSharing.shared") },
					],
					onValueChange: async (next) => {
						if (next !== "mine" && next !== "shared") return;
						if (!(await leaveComposer())) return;
						void setScope(next);
						void setMailboxAccountId(null);
						void setAdvanced({ mailboxAccountIds: null });
						void setSelected(null);
						setSelection([]);
					},
				},
				{
					id: "view",
					label: t("mail.viewFilter"),
					value: normalizedView,
					options: [
						{ value: "all", label: t("mail.all") },
						{ value: "unread", label: t("mail.unread") },
						{ value: "starred", label: t("mail.starred") },
					],
					onValueChange: (next) => {
						if (next) {
							void setView(next);
							setSelection([]);
						}
					},
				},
				{
					id: "link",
					label: t("mail.linkFilter"),
					value: normalizedLink,
					options: [
						{ value: "all", label: t("mail.allConversations") },
						{ value: "linked", label: t("mail.linked") },
						{ value: "unlinked", label: t("mail.unlinked") },
					],
					onValueChange: (next) => {
						if (next) {
							void setLink(next);
							setSelection([]);
						}
					},
				},
				{
					id: "category",
					label: t("mail.typeFilter"),
					value: category,
					options: [
						{ value: "all", label: t("mail.allTypes") },
						{ value: "INQUIRY", label: t("mail.inquiries") },
						{ value: "PROMOTION", label: t("mail.promotions") },
						{ value: "NOTIFICATION", label: t("mail.notifications") },
						{ value: "OTHER", label: t("mail.other") },
					],
					onValueChange: (next) => {
						if (next) {
							void setCategory(next);
							setSelection([]);
						}
					},
				},
			]}
			linkLabel={
				relink.isPending ? t("common.loading") : t("mail.linkToCustomers")
			}
			linkPending={relink.isPending}
			onLink={() => relink.mutate()}
		/>
	);
	const mailMoreActions = (
		<DropdownMenu>
			<MailToolbarHint>
				<DropdownMenuTrigger
					asChild
					aria-label={localizeUiText(
						language,
						"邮箱更多操作",
						"More mailbox actions",
					)}
				>
					<Button size="icon-sm" variant="ghost">
						<MoreHorizontal />
					</Button>
				</DropdownMenuTrigger>
			</MailToolbarHint>
			<DropdownMenuContent align="end">
				<DropdownMenuItem
					onSelect={() => {
						void setQueue("reply");
					}}
				>
					{language !== "en"
						? localizeUiText(language, "待回复")
						: "Needs reply"}
				</DropdownMenuItem>
				<DropdownMenuItem
					onSelect={() => {
						void setQueue("due");
					}}
				>
					{language !== "en"
						? localizeUiText(language, "跟进到期")
						: "Follow-up due"}
				</DropdownMenuItem>
				<DropdownMenuItem
					onSelect={() => {
						void openFolder("pending");
					}}
				>
					{t("mail.processingQueue")}
				</DropdownMenuItem>
				<DropdownMenuItem onSelect={() => setLibraryOpen(true)}>
					{t("mail.library")}
				</DropdownMenuItem>
				<DropdownMenuItem onSelect={() => setAutomationOpen(true)}>
					{language !== "en"
						? localizeUiText(language, "发送队列与追踪")
						: "Send queue and tracking"}
				</DropdownMenuItem>
				{access.can("mail", "update") ? (
					<DropdownMenuItem onSelect={() => setImportOpen(true)}>
						{language !== "en"
							? localizeUiText(language, "导入历史邮件")
							: "Import historical mail"}
					</DropdownMenuItem>
				) : null}
				<DropdownMenuItem onSelect={() => setOrganizationView({})}>
					{language !== "en"
						? localizeUiText(language, "个人文件夹与组合搜索")
						: "Personal folders and search"}
				</DropdownMenuItem>
				<DropdownMenuItem asChild>
					<Link href={workspaceUrl("/settings/mail")}>
						{language !== "en"
							? localizeUiText(language, "邮件设置")
							: "Mail settings"}
					</Link>
				</DropdownMenuItem>
				{access.permission?.enabled &&
				grantScopes(access.permission.grants, "mail", "read").includes(
					"managed_department_tree",
				) ? (
					<DropdownMenuItem asChild>
						<Link href={workspaceUrl("/mail/subordinates")}>
							{language !== "en"
								? localizeUiText(language, "下属邮件")
								: "Team mail"}
						</Link>
					</DropdownMenuItem>
				) : null}
				<DropdownMenuItem onSelect={() => setRecoveryOpen(true)}>
					{t("mail.recovery")}
				</DropdownMenuItem>
				<DropdownMenuItem onSelect={() => setSyncOpen(true)}>
					{t("mail.syncStatus")}
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
	const pendingSelection =
		allSelection?.pendingRows ??
		pendingList.data?.rows.filter((row) => selection.includes(row.threadId)) ??
		[];
	const selectionCount = allSelection?.rowIds.length ?? selection.length;
	async function selectAllMatches() {
		if (selectingAll) return;
		setSelectingAll(true);
		try {
			const key = selectionKey;
			if (pendingMode) {
				const data = await queryClient.fetchQuery(
					trpc.mailWork.pendingSelection.queryOptions(
						{ ...pendingInput, page: 1 },
						{ staleTime: 0 },
					),
				);
				setAllState({
					key,
					rowIds: data.rows.map((row) => row.threadId),
					messageIds: data.rows.map((row) => row.message.id),
					pendingRows: data.rows,
					pendingItems: [],
				});
			} else {
				const data = await queryClient.fetchQuery(
					trpc.google.mailSelection.queryOptions(
						{ ...listInput, includePendingItems: true },
						{ staleTime: 0 },
					),
				);
				setAllState({ ...data, key, pendingRows: [] });
			}
		} catch (error) {
			toast.error(error instanceof Error ? error.message : String(error));
		} finally {
			setSelectingAll(false);
		}
	}
	async function selectedMessageIds() {
		if (allSelection) return allSelection.messageIds;
		if (pendingMode) return pendingSelection.map((row) => row.message.id);
		const data = await queryClient.fetchQuery(
			trpc.google.mailSelection.queryOptions(
				{ ...listInput, rowIds: selection },
				{ staleTime: 0 },
			),
		);
		return data.messageIds;
	}
	const pageSelected =
		threads.length > 0 &&
		(Boolean(allSelection) || selection.length === threads.length);
	function selectedPendingItems(): PendingMailItem[] {
		if (allSelection) return allSelection.pendingItems;
		const rows = threads.filter((row) => selection.includes(row.rowKey));
		if (rows.length !== selection.length) return [];
		const versions = new Map(rows.map((row) => [row.id, row.workVersion]));
		return Array.from(versions, ([threadId, version]) => ({
			threadId,
			version,
		}));
	}
	const selectionActions = (
		<MailSelectionActions
			count={selectionCount}
			resolve={selectedMessageIds}
			trash={crmTrash}
			archived={normalizedFolder === "crm-archive"}
			onUpdated={async () => {
				setSelection([]);
				await invalidateMail();
			}}
			onOrganize={(messageIds, mode) =>
				setOrganizationView({ messageIds, mode })
			}
		>
			{pendingMode &&
			selectionCount === 1 &&
			pendingSelection[0] &&
			access.can("mail", "share") ? (
				<MailDistributionDialog messageId={pendingSelection[0].message.id} />
			) : null}
			{crmTrash ? (
				<MailPurgeButton
					threadIds={
						mailPreferences.aggregateMail
							? (allSelection?.rowIds ?? selection)
							: []
					}
					disabled={selectionCount > 100 || !mailPreferences.aggregateMail}
					onPurged={async () => {
						setSelection([]);
						await setSelected(null);
						await invalidateMail();
					}}
				/>
			) : null}
		</MailSelectionActions>
	);
	const selectionBanner = (
		<MailSelectionBanner
			count={selectionCount}
			pageCount={
				pendingMode ? (pendingList.data?.rows.length ?? 0) : threads.length
			}
			total={
				pendingMode ? (pendingList.data?.total ?? 0) : (list.data?.total ?? 0)
			}
			all={!!allSelection}
			busy={selectingAll}
			onAll={() => void selectAllMatches()}
			onClear={() => setSelection([])}
		/>
	);
	const displaySettings = (
		<MailDisplaySettings
			settingsUrl={workspaceUrl("/settings/mail")}
			onChanged={() => {
				setSelection([]);
				void setMailPage(1);
			}}
		/>
	);
	const advancedSearchControl = (
		<MailSearchDialog
			key={globalSearchOpen ? `global-${search}` : "local"}
			open={globalSearchOpen || undefined}
			onOpenChange={(open) => {
				void setGlobalSearchOpen(open);
			}}
			compact
			keyword={search}
			viewerId={access.permission?.userId}
			mailboxes={
				accounts.data?.items.filter(
					(account) =>
						account.canRead &&
						account.enabled &&
						account.owned === (scope === "mine"),
				) ?? []
			}
			value={{ ...advanced, attachmentFilter }}
			currentFolder={{
				value: normalizedFolder,
				label: providerFolderLabel(normalizedFolder),
			}}
			folders={folderCounts.map((item) => ({
				value:
					item.kind === "INBOX"
						? "inbox"
						: item.kind === "SENT"
							? "sent"
							: item.path,
				label: providerFolderLabel(item.path, item.kind),
			}))}
			onApply={(value, nextFolder, keyword, target) => {
				void (async () => {
					if (!(await leaveComposer())) return;
					if (target?.scope === "subordinates") {
						await setGlobalSearchOpen(false);
						router.push(
							workspaceUrl(
								mailSearchDestination(
									value,
									nextFolder ?? "all",
									keyword ?? "",
									target,
								),
							),
						);
						return;
					}
					void setAdvanced(mailSearchFilterUpdates(value));
					void setSearch(keyword ?? search);
					void setMailboxAccountId(null);
					void setFolder(nextFolder ?? "all");
					void setQueue(null);
					void setView("all");
					void setLink("all");
					void setCategory("all");
					void setCorrespondence("all");
					void setMailPage(1);
					void setSelected(null);
					setSelection([]);
				})();
			}}
		/>
	);

	const pickerAccounts = pendingMode
		? (accounts.data?.items.filter(
				(account) => account.canRead && account.enabled,
			) ?? [])
		: readableAccounts;
	const accountPicker = (
		<>
			{" "}
			{accounts.data?.items.length ? (
				<Select
					value={(pendingMode ? pendingAccount : mailboxAccountId) ?? "all"}
					onValueChange={(value) => {
						const account = value === "all" ? null : value;
						if (pendingMode)
							void updatePendingFilters({
								pendingAccount: account,
								pendingPage: 1,
							});
						else void openAccountFolder(account, normalizedFolder);
					}}
				>
					<SelectTrigger
						className={pendingMode ? "w-40 max-w-full" : undefined}
						aria-label={
							language !== "en"
								? localizeUiText(language, "筛选邮箱账户")
								: "Filter mailbox account"
						}
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">
							{language !== "en"
								? localizeUiText(language, "全部邮箱账户")
								: "All mailbox accounts"}
						</SelectItem>
						{pickerAccounts.map((account) => (
							<SelectItem key={account.id} value={account.id}>
								{account.label || account.email}
								{!account.owned
									? language !== "en"
										? localizeUiText(language, " · 共享")
										: " · Shared"
									: ""}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			) : null}
		</>
	);

	const readingBackButton = (
		<Button
			size="icon-sm"
			variant="ghost"
			data-mail-reading-back
			onClick={async () => {
				if (await leaveComposer()) void setSelected(null);
			}}
			aria-label={t("mail.backToConversations")}
			title={t("common.back")}
		>
			<ArrowLeft />
		</Button>
	);
	return (
		<MailWorkspace
			data-folders-collapsed={Boolean(
				selected && !expandedReading && foldersCollapsed,
			)}
			data-tools-open={
				listToolsOpen ||
				!!search ||
				selection.length > 0 ||
				normalizedFolder !== "inbox"
			}
			data-inline-reply={composeOpen && inlineCompose}
			style={{ "--mail-list-ratio": listRatio / 100 } as CSSProperties}
			data-compose-mode={
				composeOpen && !inlineCompose ? "workspace" : undefined
			}
			data-reading-mode={
				composeOpen && !inlineCompose
					? "compose"
					: selected
						? expandedReading
							? "detail"
							: mailPreferences.readingMode
						: "list"
			}
			data-reading-open={!!selected}
		>
			{scope === "mine" && access.can("mail", "read") ? (
				<MailNotifications key={`${access.permission?.userId}:${language}`} />
			) : null}
			{scope === "mine" &&
			access.can("mail", "read") &&
			preferences.data?.effective.desktopNewMailNotifications ? (
				<MailNotificationPrompt />
			) : null}
			{anyConnected === false ? null : (
				<div data-slot="mail-mobile-status" className="lg:hidden">
					<MailStatus onInspect={() => setSyncOpen(true)} />
				</div>
			)}
			{disconnected ? (
				<div className="lg:hidden">
					<MailConnectionNotice title="当前没有可用的邮箱连接">
						{hasOwnMailbox
							? "已保存的邮件仍可查看。若需收发新邮件，请在邮箱账号设置中检查连接状态。"
							: t("mail.noMailboxDescription")}
					</MailConnectionNotice>
				</div>
			) : null}
			<div
				ref={measureColumns}
				data-slot="mail-columns"
				data-panel-open={Boolean(selected && thread.data && customerPanelOpen)}
				className="grid min-h-0 flex-1 grid-cols-[12rem_minmax(18rem,23rem)_minmax(0,1fr)] max-lg:grid-cols-1"
			>
				{selected &&
				!expandedReading &&
				mailPreferences.readingMode === "split" ? (
					<>
						<Button
							data-slot="mail-folder-collapse"
							variant="outline"
							size="icon-sm"
							aria-label={localizeUiText(
								language,
								foldersCollapsed ? "展开邮箱目录" : "收起邮箱目录",
								foldersCollapsed
									? "Expand mailbox folders"
									: "Collapse mailbox folders",
							)}
							aria-expanded={!foldersCollapsed}
							onClick={() => setFoldersCollapsed((current) => !current)}
						>
							{foldersCollapsed ? <ChevronRight /> : <ChevronLeft />}
						</Button>
						<MailSplitResizer
							label={localizeUiText(
								language,
								"调整邮件列表宽度",
								"Resize message list",
							)}
							value={listRatio}
							onChange={setListRatio}
							container={columnsRef}
							foldersCollapsed={foldersCollapsed}
						/>
					</>
				) : null}
				{selected && thread.data ? (
					<Button
						data-slot="mail-customer-edge-toggle"
						variant="outline"
						size="icon-sm"
						aria-label={localizeUiText(
							language,
							customerPanelOpen ? "收起客户资料" : "展开客户资料",
							customerPanelOpen
								? "Collapse customer details"
								: "Expand customer details",
						)}
						aria-expanded={customerPanelOpen}
						onClick={() => setCustomerPanelPreference(!customerPanelOpen)}
					>
						{customerPanelOpen ? <ChevronRight /> : <ChevronLeft />}
					</Button>
				) : null}
				<aside
					data-slot="mail-folders"
					className="hidden min-h-0 flex-col gap-2 overflow-y-auto border-r p-2 lg:flex"
				>
					<nav
						data-slot="mail-folder-scope"
						aria-label={t("mailSharing.mailScope")}
					>
						{(["mine", "shared"] as const).map((value) => (
							<button
								key={value}
								type="button"
								data-slot="mail-folder-scope-option"
								data-active={scope === value || undefined}
								aria-pressed={scope === value}
								onClick={async () => {
									if (!(await leaveComposer())) return;
									void setScope(value);
									void setMailboxAccountId(null);
									void setAdvanced({ mailboxAccountIds: null });
									void setSelected(null);
									setSelection([]);
								}}
							>
								{t(
									value === "mine" ? "mailSharing.mine" : "mailSharing.shared",
								)}
							</button>
						))}
					</nav>
					{canSend ? (
						<Button
							className="w-full justify-center"
							onClick={() => void startMessage("NEW")}
						>
							<Plus data-icon="inline-start" /> {t("mail.compose")}
						</Button>
					) : null}
					<Button
						asChild
						variant={canSend ? "link" : "outline"}
						className={
							canSend
								? "w-full justify-start px-1 text-muted-foreground"
								: "w-full justify-center"
						}
					>
						<Link href={workspaceUrl("/settings/mail-accounts")}>
							{t(hasOwnMailbox ? "mail.manageMailbox" : "mail.bindMailbox")}
						</Link>
					</Button>
					{disconnected ? (
						<Tooltip>
							<TooltipTrigger asChild>
								<button
									type="button"
									data-slot="mail-connection-inline"
									className="flex items-start gap-1.5 rounded-sm px-1 py-1 text-left text-muted-foreground text-xs focus-visible:outline-2 focus-visible:outline-ring"
								>
									<Info
										aria-hidden="true"
										className="mt-0.5 size-3.5 shrink-0"
									/>
									<span>
										{localizeUiText(
											language,
											"没有可用的邮箱连接",
											"No mailbox connection",
										)}
									</span>
								</button>
							</TooltipTrigger>
							<TooltipContent className="max-w-64">
								{hasOwnMailbox
									? "已保存的邮件仍可查看。若需收发新邮件，请在邮箱账号设置中检查连接状态。"
									: t("mail.noMailboxDescription")}
							</TooltipContent>
						</Tooltip>
					) : null}
					<div className="flex flex-col gap-0.5">
						{folderItems.map((item) => {
							const active = pendingMode
								? item.value === "pending"
								: normalizedFolder === item.value;
							const expandable =
								item.value === "inbox" || item.value === "sent";
							const expanded = expandedFolders.includes(item.value);
							return (
								<Fragment key={item.value}>
									<div data-slot="mail-folder-heading">
										<button
											key={item.value}
											type="button"
											data-slot="mail-folder"
											aria-current={active ? "page" : undefined}
											onClick={() => void openFolder(item.value)}
											className={cn(
												"flex min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs",
												active
													? "bg-muted font-medium text-foreground"
													: "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
											)}
										>
											<item.icon className="size-3.5 shrink-0" />
											<span className="min-w-0 flex-1 truncate">
												{item.label}
											</span>
											{item.count ? (
												<span className="tabular-nums text-xs">
													{item.count}
												</span>
											) : null}
										</button>
										{expandable ? (
											<Button
												size="icon-xs"
												variant="ghost"
												aria-label={localizeUiText(
													language,
													{
														parts: ["展开或收起", "账户"],
														values: [item.label],
													},
													`Toggle ${item.label} accounts`,
												)}
												aria-expanded={expanded}
												onClick={() =>
													setExpandedFolders((current) =>
														expanded
															? current.filter((value) => value !== item.value)
															: [...current, item.value],
													)
												}
											>
												{expanded ? <ChevronDown /> : <ChevronRight />}
											</Button>
										) : null}
									</div>
									{expandable && expanded ? (
										<div data-slot="mail-folder-accounts">
											<button
												type="button"
												data-slot="mail-account"
												aria-current={
													active && !mailboxAccountId ? "page" : undefined
												}
												onClick={() => void openAccountFolder(null, item.value)}
											>
												{localizeUiText(
													language,
													"全部邮箱账户",
													"All mailbox accounts",
												)}
											</button>
											{readableAccounts.map((account) => (
												<button
													key={account.id}
													type="button"
													data-slot="mail-account"
													title={account.email}
													aria-current={
														active && mailboxAccountId === account.id
															? "page"
															: undefined
													}
													onClick={() =>
														void openAccountFolder(account.id, item.value)
													}
												>
													<Mail aria-hidden="true" />
													<span>{account.label || account.email}</span>
												</button>
											))}
										</div>
									) : null}
								</Fragment>
							);
						})}
					</div>
					<MailFollowUpLinks
						onSelect={(focus) => {
							void setQueue(focus);
						}}
					/>
					{anyConnected === false ? null : (
						<div className="mt-auto border-t pt-2">
							<MailStatus onInspect={() => setSyncOpen(true)} />
						</div>
					)}
				</aside>

				<section
					data-slot="mail-thread-list"
					className={cn(
						"flex min-h-0 min-w-0 flex-col border-r",
						selected ? "hidden lg:flex" : "flex",
					)}
				>
					{!pendingMode && (
						<div data-slot="mail-mobile-account">{accountPicker}</div>
					)}
					{pendingMode ? (
						<MailPendingList
							data={pendingList.data}
							view={pendingFilters.pendingView}
							customersOnly={pendingFilters.pendingCustomers}
							search={pendingFilters.pendingSearch}
							selected={selected}
							selection={allSelection?.rowIds ?? selection}
							allChosen={allSelection?.pendingRows}
							selectionBanner={selectionBanner}
							tools={
								<>
									{accountPicker}
									{advancedSearchControl}
									{displaySettings}
								</>
							}
							showSummary={mailPreferences.showMailSummary}
							showAttachments={mailPreferences.showMailAttachments}
							timeZone={mailPreferences.timeZone}
							loading={pendingList.isFetching}
							error={pendingList.error?.message}
							canUpdate={access.can("mail", "update")}
							onView={(pendingView) => {
								void updatePendingFilters({ pendingView, pendingPage: 1 });
							}}
							onCustomers={(pendingCustomers) => {
								void updatePendingFilters({ pendingCustomers, pendingPage: 1 });
							}}
							onSearch={(pendingSearch) => {
								void updatePendingFilters({ pendingSearch, pendingPage: 1 });
							}}
							onPage={(pendingPage) => {
								void updatePendingFilters({ pendingPage });
							}}
							onSelection={setSelection}
							onOpen={(id, unread, trigger, messageId) =>
								void openThread(
									id,
									unread,
									trigger,
									pendingAccount ? messageId : undefined,
								)
							}
							onRefresh={() => {
								setSelection([]);
								void pendingList.refetch();
							}}
							actions={selectionActions}
						/>
					) : (
						<>
							<div
								data-slot="mail-search-toolbar"
								className="flex shrink-0 flex-col gap-2 border-b p-2"
							>
								<div data-slot="mail-list-actions">
									<MailToolbarHint>
										<Checkbox
											disabled={
												!threads.length || normalizedFolder === "drafts"
											}
											checked={
												pageSelected ||
												(selection.length ? "indeterminate" : false)
											}
											onCheckedChange={() => selectAll()}
											aria-label={
												pageSelected
													? t("mail.clearSelection")
													: t("mail.selectAll")
											}
										/>
									</MailToolbarHint>
									<MailToolbarHint>
										<Button
											size="icon-sm"
											variant="ghost"
											onClick={() => refresh.mutate()}
											disabled={refresh.isPending}
											aria-label={t("mail.refresh")}
										>
											<RefreshCw
												className={cn(refresh.isPending && "animate-spin")}
											/>
										</Button>
									</MailToolbarHint>
									{mailMoreActions}
									{selectionCount > 0 &&
										!crmTrash &&
										normalizedFolder !== "drafts" &&
										access.can("mail", "update") && (
											<MailPendingMenu
												threadId="mail-list-selection"
												timeZone={mailPreferences.timeZone}
												items={selectedPendingItems()}
												disabled={selectingAll}
												showLabel
												onSaved={() => {
													setSelection([]);
													void queryClient.invalidateQueries(
														trpc.google.threads.pathFilter(),
													);
													void queryClient.invalidateQueries(
														trpc.dashboard.insights.pathFilter(),
													);
												}}
											/>
										)}
									{selectionCount ? selectionActions : mailFilters}
									<MailListPages
										total={
											normalizedFolder === "drafts"
												? drafts.isPending
													? undefined
													: visibleDrafts.length
												: list.data
													? (list.data.total ?? 0)
													: undefined
										}
										page={
											normalizedFolder === "drafts" ? 1 : (list.data?.page ?? 1)
										}
										pages={
											normalizedFolder === "drafts"
												? 1
												: (list.data?.pages ?? 1)
										}
										loading={
											normalizedFolder === "drafts"
												? drafts.isFetching
												: list.isFetching
										}
										onPage={(next) => {
											setSelection([]);
											void setMailPage(next);
											void setSelected(null);
										}}
									/>
									{advancedSearchControl}
									{displaySettings}
								</div>
								{!selectionCount ? (
									<div data-slot="mail-list-tools">
										<DropdownMenu>
											<DropdownMenuTrigger asChild>
												<Button
													className="lg:hidden"
													size="icon-sm"
													variant="ghost"
													aria-label={t("mail.folders")}
													title={t("mail.folders")}
												>
													<Menu />
												</Button>
											</DropdownMenuTrigger>
											<DropdownMenuContent align="start">
												{folderItems.map((item) => (
													<DropdownMenuItem
														key={item.value}
														onSelect={() => openFolder(item.value)}
													>
														<item.icon />
														{item.label}
														{item.count ? (
															<span className="ml-auto tabular-nums text-muted-foreground">
																{item.count}
															</span>
														) : null}
													</DropdownMenuItem>
												))}
											</DropdownMenuContent>
										</DropdownMenu>

										<InputGroup>
											<InputGroupAddon>
												<Search />
											</InputGroupAddon>
											<InputGroupInput
												value={search}
												onChange={(event) => {
													void setSearch(event.target.value);
													void setMailPage(1);
													setSelection([]);
												}}
												placeholder={t("mail.search")}
												aria-label={t("mail.search")}
											/>
										</InputGroup>

										{canSend ? (
											<span className="lg:hidden">
												<Button
													size="icon-sm"
													onClick={() => void startMessage("NEW")}
													aria-label={t("mail.compose")}
													title={t("mail.compose")}
												>
													<Plus />
												</Button>
											</span>
										) : null}
									</div>
								) : null}
							</div>
							{selectionBanner}
							{search ||
							Object.entries(
								mailSearchFilterUpdates({ ...advanced, attachmentFilter }),
							).some(
								([key, value]) =>
									value !== null &&
									![
										"addressMatch",
										"labelMatch",
										"systemTagMatch",
										"keywordField",
									].includes(key),
							) ? (
								<div
									data-slot="mail-search-summary"
									className="flex items-center gap-3 border-b px-4 py-2 text-xs text-muted-foreground"
								>
									<span>
										{search
											? `${localizeUiText(language, "关键字", "Keyword")}: ${search}`
											: localizeUiText(
													language,
													"已应用高级搜索条件",
													"Advanced filters applied",
												)}
									</span>
									<Button
										size="sm"
										variant="link"
										onClick={() => {
											void setSearch("");
											void setAdvanced(
												mailSearchFilterUpdates(emptyMailSearch),
											);
											void setMailPage(1);
											setSelection([]);
										}}
									>
										{localizeUiText(language, "立即清空", "Clear search")}
									</Button>
									<Button
										size="sm"
										variant="link"
										onClick={() => void setGlobalSearchOpen(true)}
									>
										{localizeUiText(
											language,
											"搜索更多",
											"More search options",
										)}
									</Button>
								</div>
							) : null}
							{normalizedFolder === "inbox" ? (
								<MailCategoryNav
									actions={
										selected ? (
											<Button
												data-slot="mail-list-tools-toggle"
												variant="ghost"
												size="icon-sm"
												aria-label={localizeUiText(
													language,
													"搜索与筛选",
													"Search and filters",
												)}
												aria-expanded={listToolsOpen}
												onClick={() => setListToolsOpen((current) => !current)}
											>
												<SlidersHorizontal />
											</Button>
										) : null
									}
									label={
										language !== "en"
											? localizeUiText(language, "往来对象")
											: "Correspondents"
									}
									value={correspondence}
									items={[
										{ value: "all", label: t("mail.all") },
										...(
											[
												["CUSTOMER", "客户", "Customers"],
												["COLLEAGUE", "同事", "Colleagues"],
												["ADDRESS_BOOK", "通讯录", "Address book"],
												["OTHER", "其他", "Other"],
											] as const
										).map(([value, zh, en]) => {
											const unread =
												identityCounts.find((item) => item.path === value)
													?.unread ?? 0;
											return {
												value,
												label: localizeUiText(language, zh, en),
												count: unread > 0 ? unread : undefined,
												countTitle:
													unread > 0
														? localizeUiText(
																language,
																{
																	parts: ["未读 ", " 封"],
																	values: [unread],
																},
																`${unread} unread`,
															)
														: undefined,
											};
										}),
									]}
									onValueChange={(value) => {
										void setCorrespondence(value as typeof correspondence);
										setSelection([]);
									}}
								/>
							) : null}
							<div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
								{normalizedFolder === "drafts" ? (
									<div className="flex flex-col">
										<div className="flex items-center gap-2 border-b px-3 py-1.5 text-muted-foreground text-xs">
											<FileText className="size-3.5" /> {t("mail.drafts")}
											<Button
												size="sm"
												variant="ghost"
												className="ml-auto"
												disabled={refreshDrafts.isPending}
												onClick={() => refreshDrafts.mutate()}
											>
												{refreshDrafts.isPending ? <Spinner /> : <RefreshCw />}
												{localizeUiText(
													language,
													"同步 Zoho 草稿",
													"Sync Zoho drafts",
												)}
											</Button>
										</div>
										{drafts.isError ? (
											<Alert variant="destructive">
												<AlertDescription>
													{language !== "en"
														? localizeUiText(
																language,
																"无法读取草稿，请刷新后重试。",
															)
														: "Drafts could not be loaded. Refresh and try again."}
												</AlertDescription>
											</Alert>
										) : drafts.isPending ? (
											<Spinner />
										) : visibleDrafts.length === 0 ? (
											<MailListState
												title={t("mail.noDrafts")}
												description={t("mail.noDraftsDescription")}
											/>
										) : (
											visibleDrafts.map((draft) => (
												<button
													key={draft.id}
													type="button"
													data-slot="mail-draft-row"
													onClick={() => void openSavedDraft(draft.id)}
													className="flex min-w-0 flex-col gap-1 border-b px-3 py-3 text-left hover:bg-muted/50"
												>
													<div className="flex items-center justify-between gap-2">
														<span className="truncate font-medium text-sm">
															{draft.subject || t("mail.noSubject")}
														</span>
														{draft.status !== "DRAFT" ? (
															<Badge variant="outline">
																{draft.status === "SENDING"
																	? t("mail.recoveryPending")
																	: t("mail.outcome.REJECTED")}
															</Badge>
														) : null}
														<span className="shrink-0 text-muted-foreground text-xs">
															{timeFormat.format(new Date(draft.updatedAt))}
														</span>
													</div>
													<span className="truncate text-muted-foreground text-xs">
														{draft.to.length
															? draft.to
																	.map((entry) => entry.name || entry.email)
																	.join(", ")
															: t("mail.noRecipient")}
													</span>
													<span className="truncate text-muted-foreground text-xs">
														{draft.body || t("mail.emptyMessage")}
													</span>
												</button>
											))
										)}
									</div>
								) : list.isPending ? (
									<MailListState loading />
								) : list.isError ? (
									<Alert variant="destructive">
										<AlertDescription>{list.error.message}</AlertDescription>
									</Alert>
								) : threads.length === 0 ? (
									<MailListState />
								) : (
									<div className="flex flex-col">
										{threads.map((entry, index) => {
											const latest = entry.latest;
											const dateGroup = dateGroups[index];
											const correspondentParts = mailListCorrespondentParts(
												latest,
												t("mail.unknownSender"),
												language === "en" ? ", " : "、",
											);
											const checked =
												!!allSelection || selection.includes(entry.rowKey);
											const active =
												selected === entry.id &&
												(!selectedMessage ||
													selectedMessage === entry.latest.id);
											return (
												<Fragment key={entry.rowKey}>
													{dateGroup?.first ? (
														<MailDateDivider
															label={
																mailPreferences.aggregateMail
																	? dateGroup.heading
																	: `${dateGroup.label} (${dateGroup.count} ${localizeUiText(language, "封", "messages")})`
															}
														/>
													) : null}
													<MailListRow
														key={entry.rowKey}
														ref={active ? activeRowRef : undefined}
														active={active}
														unread={entry.unread}
														checked={checked}
													>
														<div data-slot="mail-row-select">
															<Checkbox
																checked={checked}
																onCheckedChange={(value) =>
																	toggleSelection(entry.rowKey, value === true)
																}
																aria-label={t("mail.selectNamed", {
																	name: entry.subject ?? t("mail.conversation"),
																})}
															/>
														</div>
														<button
															data-slot="mail-conversation"
															type="button"
															onClick={(event) =>
																openThread(
																	entry.id,
																	entry.unread,
																	event.currentTarget,
																	mailPreferences.aggregateMail
																		? undefined
																		: latest.id,
																)
															}
															className="flex min-w-0 flex-1 flex-col gap-1 text-left"
														>
															<MailListContent
																correspondent={correspondentParts.correspondent}
																subject={entry.subject || t("mail.noSubject")}
																correspondentCount={
																	mailPreferences.aggregateMail &&
																	entry.messageCount > 1
																		? localizeUiText(
																				language,
																				{
																					parts: ["", " 封"],
																					values: [entry.messageCount],
																				},
																				`${entry.messageCount} messages`,
																			)
																		: undefined
																}
																correspondentDetail={correspondentParts.address}
																preview={
																	mailPreferences.showMailSummary
																		? latest?.snippet?.replace(
																				/\\r\\n|\\n|\\r|[\r\n]+/g,
																				" ",
																			) ||
																			(language === "en" &&
																			entry.messageCount === 1
																				? "1 message"
																				: t("mail.messages", {
																						count: entry.messageCount,
																					}))
																		: ""
																}
																time={timeFormat.format(
																	new Date(entry.lastMessageAt),
																)}
																unread={entry.unread}
																unreadLabel={t("mail.unread")}
																identity={entry.correspondence}
																identityLabel={
																	{
																		CUSTOMER:
																			language !== "en"
																				? localizeUiText(language, "客户")
																				: "Customer",
																		COLLEAGUE:
																			language !== "en"
																				? localizeUiText(language, "同事")
																				: "Colleague",
																		ADDRESS_BOOK:
																			language !== "en"
																				? localizeUiText(language, "通讯录")
																				: "Address book",
																		OTHER:
																			language !== "en"
																				? localizeUiText(language, "其他")
																				: "Other",
																	}[entry.correspondence]
																}
																status={
																	<DeliveryBadge
																		outcome={latest?.deliveryOutcome}
																	/>
																}
																markers={
																	<MailThreadMarkers
																		attachmentCount={entry.attachmentCount}
																		linked={Boolean(
																			entry.company || entry.contact,
																		)}
																		attachmentLabel={
																			language !== "en"
																				? localizeUiText(language, {
																						parts: ["", " 个附件"],
																						values: [entry.attachmentCount],
																					})
																				: `${entry.attachmentCount} attachments`
																		}
																		linkedLabel={
																			language !== "en"
																				? localizeUiText(language, "已关联客户")
																				: "Linked customer"
																		}
																	/>
																}
															/>
															{mailPreferences.showMailAttachments &&
															latest.attachments.length ? (
																<MailListAttachments
																	attachments={latest.attachments}
																/>
															) : null}
														</button>
														{entry.latest?.pinned ? (
															<Button
																variant="ghost"
																size="icon-sm"
																aria-label={localizeUiText(
																	language,
																	"取消固定",
																	"Unpin",
																)}
																title={localizeUiText(
																	language,
																	"取消固定",
																	"Unpin",
																)}
																disabled={pinMessage.isPending}
																onClick={() => {
																	if (entry.latest)
																		pinMessage.mutate({
																			messageId: entry.latest.id,
																			pinned: false,
																		});
																}}
															>
																<Pin className="fill-primary text-primary" />
															</Button>
														) : null}
														<MailStarButton
															starred={entry.starred}
															onClick={() =>
																!mailPreferences.aggregateMail
																	? messageState.mutate({
																			messageIds: [latest.id],
																			action: entry.starred ? "unstar" : "star",
																		})
																	: toggleStar.mutate({
																			threadId: entry.id,
																			starred: !entry.starred,
																		})
															}
															disabled={toggleStar.isPending}
															title={
																entry.starred
																	? t("mail.unstar")
																	: t("mail.star")
															}
															aria-label={
																entry.starred
																	? t("mail.unstar")
																	: t("mail.star")
															}
														>
															{entry.starred ? (
																<Star className="fill-amber-400 text-amber-500" />
															) : (
																<Star />
															)}
														</MailStarButton>
													</MailListRow>
												</Fragment>
											);
										})}
									</div>
								)}
							</div>
						</>
					)}
				</section>

				<section
					data-slot="mail-reading"
					className={cn(
						"min-h-0 min-w-0 flex-col overflow-hidden",
						selected ? "flex" : "hidden lg:flex",
					)}
				>
					{selected && (thread.isPending || thread.isError) && (
						<div data-slot="mail-reading-toolbar">{readingBackButton}</div>
					)}
					{!selected ? (
						<div className="flex h-full items-center justify-center p-6">
							<Empty className="border-0">
								<EmptyHeader>
									<p className="font-medium text-sm">
										{t("mail.selectConversation")}
									</p>
									<EmptyDescription>
										{t("mail.selectConversationDescription")}
									</EmptyDescription>
								</EmptyHeader>
							</Empty>
						</div>
					) : thread.isPending ? (
						<div className="flex min-h-0 flex-1 items-center justify-center">
							<Spinner />
						</div>
					) : thread.isError ? (
						<div className="p-5 text-xs text-destructive">
							{thread.error.message}
						</div>
					) : thread.data ? (
						<div className="flex min-h-0 flex-1 flex-col">
							<div className="sticky top-0 z-10 shrink-0 bg-background">
								<div data-slot="mail-reading-toolbar">
									{readingBackButton}
									<div data-slot="mail-reading-actions">
										<MailPendingMenu
											key={thread.data.id}
											threadId={thread.data.id}
											timeZone={mailPreferences.timeZone}
										/>
										{access.can("mail", "delete") ? (
											<Button
												data-mail-intent={crmTrash ? "restore" : "danger"}
												size="icon-sm"
												variant="ghost"
												onClick={() =>
													selected &&
													void changeState({
														threadIds: [selected],
														action: crmTrash ? "restore" : "trash",
													})
												}
												disabled={bulk.isPending || undo.isPending}
												title={
													crmTrash
														? t("mail.restore")
														: t("mail.moveToRecycleBin")
												}
												aria-label={
													crmTrash
														? t("mail.restore")
														: t("mail.moveToRecycleBin")
												}
											>
												{crmTrash ? <Undo2 /> : <Trash2 />}
											</Button>
										) : null}
										{crmTrash && selected ? (
											<MailPurgeButton
												threadIds={[selected]}
												disabled={bulk.isPending || undo.isPending}
												onPurged={async () => {
													await setSelected(null);
													await invalidateMail();
												}}
											/>
										) : null}
										{access.can("mail", "update")
											? (
													[
														{ mode: "folder", title: "移动到", icon: Folder },
														{ mode: "labels", title: "标签", icon: Tag },
													] as const
												).map(({ mode, title, icon: Icon }) => (
													<Button
														key={mode}
														variant="ghost"
														size="icon-sm"
														title={title}
														aria-label={title}
														disabled={bulk.isPending}
														onClick={async () => {
															if (await leaveComposer())
																setOrganizationView({
																	mode,
																	messageIds:
																		thread.data?.messages
																			.slice(0, 100)
																			.map((message) => message.id) ?? [],
																});
														}}
													>
														<Icon />
													</Button>
												))
											: null}
										{access.can("mail", "share") && readingMessage ? (
											<MailDistributionDialog
												key={readingMessage.id}
												messageId={readingMessage.id}
											/>
										) : null}
										<DropdownMenu>
											<DropdownMenuTrigger asChild>
												<Button
													size="icon-sm"
													variant="ghost"
													aria-label={
														language !== "en"
															? localizeUiText(language, "邮件更多操作")
															: "More message actions"
													}
													title={
														language !== "en"
															? localizeUiText(language, "更多")
															: "More"
													}
												>
													<MoreVertical />
												</Button>
											</DropdownMenuTrigger>
											<DropdownMenuContent align="end">
												<div className="flex gap-1 px-2 py-1">
													{access.can("mail", "update") ? (
														<Button
															size="icon-sm"
															variant="ghost"
															onClick={() =>
																selected &&
																void changeState({
																	threadIds: [selected],
																	action: detailUnread ? "read" : "unread",
																})
															}
															disabled={bulk.isPending || undo.isPending}
															title={
																detailUnread
																	? t("mail.markRead")
																	: t("mail.markUnread")
															}
															aria-label={
																detailUnread
																	? t("mail.markRead")
																	: t("mail.markUnread")
															}
														>
															{detailUnread ? <MailOpen /> : <Mail />}
														</Button>
													) : null}
													{access.can("mail", "update") ? (
														<Button
															size="icon-sm"
															variant="ghost"
															disabled={bulk.isPending || undo.isPending}
															onClick={() =>
																selected &&
																void changeState({
																	threadIds: [selected],
																	action:
																		normalizedFolder === "crm-archive"
																			? "unarchive"
																			: "archive",
																})
															}
															aria-label={t(
																normalizedFolder === "crm-archive"
																	? "mail.unarchivePersonal"
																	: "mail.archivePersonal",
															)}
															title={t(
																normalizedFolder === "crm-archive"
																	? "mail.unarchivePersonal"
																	: "mail.archivePersonal",
															)}
														>
															<Archive />
														</Button>
													) : null}
												</div>
												{access.can("mail", "update") ? (
													<DropdownMenuItem
														disabled={
															!thread.data.messages.some(
																(message) => message.direction === "INBOUND",
															) ||
															thread.data.messages.filter(
																(message) => message.direction === "INBOUND",
															).length > 100
														}
														onSelect={() => {
															if (selected)
																setReporting({
																	threadId: selected,
																	messages: thread.data.messages
																		.filter(
																			(message) =>
																				message.direction === "INBOUND",
																		)
																		.map((message) => ({
																			id: message.id,
																			fromEmail: message.fromEmail,
																		})),
																});
														}}
													>
														{language !== "en"
															? localizeUiText(language, "举报垃圾邮件")
															: "Report spam"}
													</DropdownMenuItem>
												) : null}
												<DropdownMenuLabel>
													{language !== "en"
														? localizeUiText(language, "客户与跟进")
														: "Customers and follow-up"}
												</DropdownMenuLabel>
												{thread.data.company ? (
													<DropdownMenuItem asChild>
														<Link
															href={workspaceUrl(
																`/companies/${thread.data.company.id}`,
															)}
														>
															{thread.data.company.name}
														</Link>
													</DropdownMenuItem>
												) : null}
												{thread.data.contact ? (
													<DropdownMenuItem asChild>
														<Link
															href={workspaceUrl(
																`/contacts/${thread.data.contact.id}`,
															)}
														>
															{contactDisplayName(thread.data.contact) ||
																(language !== "en"
																	? localizeUiText(language, "查看联系人")
																	: "View contact")}
														</Link>
													</DropdownMenuItem>
												) : null}
												{thread.data.canManage &&
												!thread.data.company &&
												!thread.data.contact ? (
													<>
														<DropdownMenuItem
															disabled={createCustomer.isPending}
															onSelect={() =>
																selected &&
																createCustomer.mutate({ threadId: selected })
															}
														>
															<Plus />
															{t("mail.createCustomer")}
														</DropdownMenuItem>
														<DropdownMenuItem
															onSelect={() => openManualLead("unidentified")}
														>
															{t("mail.manualCreate")}
														</DropdownMenuItem>
													</>
												) : null}
												<DropdownMenuSeparator />
												<div className="px-2 py-1.5">
													<MailWorkDetail
														key={thread.data.id}
														threadId={thread.data.id}
													/>
												</div>
											</DropdownMenuContent>
										</DropdownMenu>
									</div>
									<div data-slot="mail-reading-navigation">
										<span title="当前文件夹邮件总数">
											{language === "en" ? "Total " : "共 "}
											{(pendingMode
												? pendingList.data?.total
												: list.data?.total) ?? "—"}
											{language === "en" ? " messages" : " 封"}
										</span>
										<Button
											variant="ghost"
											size="icon-sm"
											aria-label={localizeUiText(
												language,
												"上一封",
												"Previous thread",
											)}
											title={localizeUiText(
												language,
												"上一封",
												"Previous thread",
											)}
											disabled={readingIndex <= 0 || thread.isFetching}
											onClick={() => void readAdjacent(-1)}
										>
											<ChevronLeft />
										</Button>
										<Button
											variant="ghost"
											size="icon-sm"
											aria-label={localizeUiText(
												language,
												"下一封",
												"Next thread",
											)}
											title={localizeUiText(language, "下一封", "Next thread")}
											disabled={
												readingIndex < 0 ||
												readingIndex >= readingThreads.length - 1 ||
												thread.isFetching
											}
											onClick={() => void readAdjacent(1)}
										>
											<ChevronRight />
										</Button>
										<DropdownMenu>
											<DropdownMenuTrigger asChild>
												<Button
													size="icon-sm"
													variant="ghost"
													aria-label="阅读设置"
													title="阅读设置"
												>
													<Settings />
												</Button>
											</DropdownMenuTrigger>
											<DropdownMenuContent align="end">
												<DropdownMenuItem
													onSelect={() =>
														void setReadingView(
															expandedReading ? null : "expanded",
														)
													}
												>
													{expandedReading ? "切换分栏阅读" : "展开阅读"}
												</DropdownMenuItem>
												<DropdownMenuItem
													onSelect={() =>
														setCustomerPanelPreference(!customerPanelOpen)
													}
												>
													{customerPanelOpen ? "收起客户资料" : "显示客户资料"}
												</DropdownMenuItem>
												<DropdownMenuItem asChild>
													<Link href={workspaceUrl("/settings/mail")}>
														邮件设置
													</Link>
												</DropdownMenuItem>
											</DropdownMenuContent>
										</DropdownMenu>
									</div>
								</div>
								{workspaceSlug === "pangoo" &&
									readingMessage?.direction === "INBOUND" && (
										<InquiryMailBar
											key={readingMessage.id}
											messageId={readingMessage.id}
											threadId={thread.data.id}
											canReply={Boolean(
												thread.data.canReply && canSend && !starter.isPending,
											)}
											canCreate={
												canCreateInlineCustomer &&
												!thread.data.company &&
												!thread.data.contact
											}
											reply={() => replyToThread("reply")}
											refresh={async () => {
												await invalidateMail();
												await thread.refetch();
											}}
										/>
									)}
								<header data-slot="mail-reading-header">
									<div
										data-slot="mail-reading-title"
										className="min-w-0 flex-1"
									>
										<h2
											title={
												(selectedMessage
													? readingMessage?.subject
													: thread.data.subject) || t("mail.noSubject")
											}
											className="break-words text-sm font-semibold"
										>
											{(selectedMessage
												? readingMessage?.subject
												: thread.data.subject) || t("mail.noSubject")}
										</h2>
										{readingMessage ? (
											<Button
												variant="ghost"
												size="icon-sm"
												aria-label={localizeUiText(
													language,
													readingMessage.pinned ? "取消固定" : "固定",
													readingMessage.pinned ? "Unpin" : "Pin",
												)}
												title={localizeUiText(
													language,
													readingMessage.pinned ? "取消固定" : "固定",
													readingMessage.pinned ? "Unpin" : "Pin",
												)}
												aria-pressed={readingMessage.pinned}
												disabled={pinMessage.isPending}
												onClick={() => {
													const message = readingMessage;
													if (message)
														pinMessage.mutate({
															messageId: message.id,
															pinned: !message.pinned,
														});
												}}
											>
												<Pin
													className={
														readingMessage.pinned
															? "fill-primary text-primary"
															: "rotate-45"
													}
												/>
											</Button>
										) : null}
										<Button variant="ghost" size="icon-sm" asChild>
											<a
												href={workspaceUrl(
													mailReadingHref(
														thread.data.id,
														selectedMessage,
														selectedMessage === mailOrigin.customerMessage
															? mailOrigin.fromCustomer
															: null,
														true,
													),
												)}
												target="_blank"
												rel="noopener noreferrer"
												aria-label={localizeUiText(
													language,
													"在新标签页打开邮件",
													"Open message in a new tab",
												)}
												title={localizeUiText(
													language,
													"在新标签页打开邮件",
													"Open message in a new tab",
												)}
											>
												<ExternalLink />
											</a>
										</Button>
									</div>
									<div data-slot="mail-reading-heading-actions">
										<MailPendingTime
											threadId={thread.data.id}
											timeZone={mailPreferences.timeZone}
										/>
										<time
											data-slot="mail-reading-time"
											title={timeFormat.format(
												new Date(
													readingMessage?.sentAt ?? thread.data.lastMessageAt,
												),
											)}
										>
											{new Intl.DateTimeFormat(locale, {
												hour: "2-digit",
												minute: "2-digit",
												hour12: false,
												timeZone: mailPreferences.timeZone,
											}).format(
												new Date(
													readingMessage?.sentAt ?? thread.data.lastMessageAt,
												),
											)}
										</time>
										{readingMessage ? (
											<MailReadAssist
												key={`summary-${readingMessage.id}`}
												messageId={readingMessage.id}
											/>
										) : null}

										<Button
											data-slot="mail-customer-toolbar-toggle"
											size={lark ? "sm" : "icon-sm"}
											variant="ghost"
											aria-label={
												language !== "en"
													? localizeUiText(language, "销售助手 AI")
													: "Sales assistant AI"
											}
											aria-expanded={customerPanelOpen}
											title={
												language !== "en"
													? localizeUiText(language, "销售助手 AI")
													: "Sales assistant AI"
											}
											onClick={() =>
												setCustomerPanelPreference(!customerPanelOpen)
											}
										>
											<PanelRight />
											{lark && (
												<span>
													{localizeUiText(
														language,
														"AI 销售助手",
														"Sales assistant",
													)}
												</span>
											)}
										</Button>
										<MailReplyActions
											compact
											hideForward
											label={
												language !== "en"
													? localizeUiText(language, "顶部回复操作")
													: "Reply actions at top"
											}
											labels={{
												reply: t("mail.reply"),
												"reply-all": t("mail.replyAll"),
												forward: t("mail.forward"),
											}}
											canReply={thread.data.canReply}
											canSend={canSend}
											pending={starter.isPending}
											disabledReasons={{
												readOnly: t("mailSharing.readOnly"),
												sendingUnavailable: !hasOwnMailbox
													? localizeUiText(
															language,
															"请先绑定本人邮箱后再发信。",
															"Connect your own mailbox before sending.",
														)
													: t("mail.sendingUnavailable"),
											}}
											disabledLink={replyDisabledLink}
											onAction={replyToThread}
										/>
										<DropdownMenu>
											<DropdownMenuTrigger asChild>
												<Button
													size="icon-sm"
													variant="ghost"
													aria-label="邮件正文更多操作"
													title="更多"
												>
													<MoreVertical />
												</Button>
											</DropdownMenuTrigger>
											<DropdownMenuContent align="end">
												<DropdownMenuItem
													disabled={
														!thread.data.canReply ||
														!canSend ||
														starter.isPending
													}
													onSelect={() => replyToThread("forward")}
												>
													{t("mail.forward")}
												</DropdownMenuItem>
												<DropdownMenuItem
													onSelect={() =>
														void setReadingView(
															expandedReading ? null : "expanded",
														)
													}
												>
													{expandedReading ? "切换分栏阅读" : "展开阅读"}
												</DropdownMenuItem>
												<DropdownMenuItem
													disabled={toggleStar.isPending}
													onSelect={() =>
														selected &&
														toggleStar.mutate({
															threadId: selected,
															starred: !detailStarred,
														})
													}
												>
													{detailStarred ? t("mail.unstar") : t("mail.star")}
												</DropdownMenuItem>
												{readingMessage ? (
													<DropdownMenuItem asChild>
														<MailExportLink messageId={readingMessage.id} />
													</DropdownMenuItem>
												) : null}
											</DropdownMenuContent>
										</DropdownMenu>
									</div>
								</header>
							</div>
							<div
								data-slot="mail-reading-messages"
								key={thread.data.id}
								className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-3"
							>
								{readingMessage && (
									<div className="flex flex-wrap gap-2">
										<Button
											size="sm"
											variant="outline"
											onClick={() =>
												setQuoteTarget({
													mode: "history",
													messageId: readingMessage.id,
													companyId: mailQuotationCustomer(
														thread.data,
														readingMessage,
														mailOrigin,
													),
												})
											}
										>
											查历史报价
										</Button>
										{access.can("company", "update") && (
											<Button
												size="sm"
												variant="outline"
												onClick={() =>
													setQuoteTarget({
														mode: "body",
														messageId: readingMessage.id,
														companyId: mailQuotationCustomer(
															thread.data,
															readingMessage,
															mailOrigin,
														),
													})
												}
											>
												提取正文报价
											</Button>
										)}
									</div>
								)}
								{quoteTarget && (
									<MailQuotationPanel
										key={[
											quoteTarget.messageId,
											quoteTarget.mode,
											quoteTarget.attachmentId,
										].join("/")}
										target={quoteTarget}
										close={() => setQuoteTarget(null)}
										reply={
											thread.data.canReply && canSend
												? async (prefill) => {
														const opened = await startMessage(
															"REPLY",
															quoteTarget.messageId,
															[],
															false,
															undefined,
															undefined,
															prefill,
														);
														if (opened) setQuoteTarget(null);
														return opened;
													}
												: undefined
										}
									/>
								)}
								{lark && selected && !customerPanelOpen && readingMessage ? (
									<MailSalesAnalysis
										key={readingMessage.id}
										messageId={readingMessage.id}
										onOpenAssistant={() => {
											setAssistantTab({ threadId: selected, tab: "insight" });
											setCustomerPanelPreference(true);
										}}
									/>
								) : null}
								{thread.data.messages.map((message) => {
									const attachmentCount = mailFileAttachments(
										message.bodyHtml,
										message.attachments ?? [],
									).length;
									return (
										<MailConversationItem
											key={`${thread.data.id}-${message.id}`}
											collapsed={
												message.id !==
												(selectedMessage ?? thread.data.messages[0]?.id)
											}
											focus={message.id === selectedMessage}
											from={message.fromName ?? message.fromEmail}
											email={message.fromEmail}
											image={message.fromImageUrl}
											date={timeFormat.format(new Date(message.sentAt))}
											snippet={message.snippet}
											attachments={
												attachmentCount > 0
													? {
															count: attachmentCount,
															label: localizeUiText(
																language,
																{
																	parts: ["", " 个附件"],
																	values: [attachmentCount],
																},
																`${attachmentCount} ${
																	attachmentCount === 1
																		? "attachment"
																		: "attachments"
																}`,
															),
														}
													: null
											}
										>
											<div className="relative">
												<div className="absolute top-0 right-0 z-10">
													<MailMessageActions
														messageId={message.id}
														tagIds={message.systemTagIds}
														canTag={
															thread.data.canManage &&
															access.can("mail", "update")
														}
														onChanged={async () => {
															await thread.refetch();
															await list.refetch();
														}}
													/>
												</div>
												<TranslatedThreadMessage
													className="pr-8"
													readingHeader
													messageId={message.id}
													detailsLabel={localizeUiText(
														language,
														"详细信息",
														"Message details",
													)}
													attachmentContent={
														<MailMessageAttachments
															onImport={
																thread.data.canDownload &&
																access.can("mail", "download") &&
																access.can("company", "update")
																	? (attachmentId, filename) =>
																			setQuoteTarget({
																				mode: "attachment",
																				companyId: mailQuotationCustomer(
																					thread.data,
																					message,
																					mailOrigin,
																				),
																				messageId: message.id,
																				attachmentId,
																				filename,
																			})
																	: undefined
															}
															message={message}
															canDownload={thread.data.canDownload}
															company={thread.data.company}
														/>
													}
													from={message.fromName ?? message.fromEmail}
													fromEmail={message.fromEmail}
													fromImageUrl={message.fromImageUrl}
													sentAt={timeFormat.format(new Date(message.sentAt))}
													direction={message.direction}
													body={message.body}
													html={message.bodyHtml}
													attachments={message.attachments}
													readingSenderAction={renderMailCustomerAction(
														message,
														message.fromEmail,
														message.fromName,
													)}
													readingRecipients={
														inlineCustomerActions
															? message.recipients.map((recipient) => ({
																	label: `${recipient.kind === "cc" ? "Cc: " : ""}${recipient.name ? `${recipient.name} <${recipient.email}>` : recipient.email}`,
																	action:
																		recipient.kind === "to" &&
																		recipient.email.trim().toLowerCase() !==
																			message.fromEmail.trim().toLowerCase()
																			? renderMailCustomerAction(
																					message,
																					recipient.email,
																					recipient.name,
																				)
																			: null,
																}))
															: undefined
													}
													recipientLabel={
														language !== "en"
															? localizeUiText(language, "收件人")
															: "To"
													}
													recipientSummary={message.recipients
														.map(
															(recipient) =>
																`${recipient.kind === "cc" ? "Cc: " : ""}${recipient.name ? `${recipient.name} <${recipient.email}>` : recipient.email}`,
														)
														.join(", ")}
												/>
											</div>
											{message.privateNote ? (
												<div className="px-4 py-2">
													<p className="text-sm font-medium">
														{localizeUiText(
															language,
															"个人备注",
															"Private note",
														)}
													</p>
													<p className="whitespace-pre-wrap break-words text-sm">
														{message.privateNote}
													</p>
												</div>
											) : null}
										</MailConversationItem>
									);
								})}
							</div>
							<MailReplyActions
								placement="bottom"
								label={
									language !== "en"
										? localizeUiText(language, "正文末尾回复操作")
										: "Reply actions after message"
								}
								labels={{
									reply: t("mail.reply"),
									"reply-all": t("mail.replyAll"),
									forward: t("mail.forward"),
								}}
								canReply={thread.data.canReply}
								canSend={canSend}
								pending={starter.isPending}
								disabledReasons={{
									readOnly: t("mailSharing.readOnly"),
									sendingUnavailable: !hasOwnMailbox
										? localizeUiText(
												language,
												"请先绑定本人邮箱后再发信。",
												"Connect your own mailbox before sending.",
											)
										: t("mail.sendingUnavailable"),
								}}
								disabledLink={replyDisabledLink}
								onAction={(mode) => replyToThread(mode, true)}
							/>

							<div data-slot="mail-inline-reply" className="shrink-0 px-4 pb-4">
								{" "}
								{composeOpen && inlineCompose ? (
									<ComposeDialog
										inline
										ref={composeRef}
										onExpand={async (draftId) => {
											const draft = await queryClient.fetchQuery(
												trpc.google.draft.queryOptions(
													{ draftId },
													{ staleTime: 0 },
												),
											);
											setComposeDraft(composeFromDraft(draft));
											setInlineCompose(false);
										}}
										key={
											composeDraft?.draftId ?? composeDraft?.threadId ?? "new"
										}
										initial={composeDraft}
										onOpenChange={(open) => {
											setComposeOpen(open);
											if (!open) setComposeDraft(null);
										}}
										onSent={(threadId) => {
											if (threadId) void setSelected(threadId);
											void cache.mailWork();
											void invalidateMail();
											void drafts.refetch();
										}}
									/>
								) : null}
							</div>
						</div>
					) : null}
				</section>
				{selected && thread.data && customerPanelOpen ? (
					<MailCustomerPanel
						activeTab={
							lark && assistantTab?.threadId === thread.data.id
								? assistantTab.tab
								: undefined
						}
						onTabChange={
							lark
								? (tab) => setAssistantTab({ threadId: selected, tab })
								: undefined
						}
						threadId={thread.data.id}
						canManage={thread.data.canManage}
						key={thread.data.id}
						createActions={
							thread.data.canManage && correspondent?.email ? (
								<MailCustomerCreate
									conversationMessages={thread.data.conversationMessages}
									text={thread.data.messages
										.map((message) => message.body || message.snippet || "")
										.join("\n\n")
										.slice(0, 10000)}
									canIntake={canIntakeMailCustomer}
									canCreate={canCreateMailCustomer}
									threadId={thread.data.id}
									name={correspondent.name || correspondent.email}
									email={correspondent.email}
									onCreated={async () => {
										await invalidateMail();
										await thread.refetch();
									}}
								/>
							) : undefined
						}
						tabLabels={{
							insight: localizeUiText(language, "销售 AI", "Sales AI"),
							profile: localizeUiText(language, "资料", "Profile"),
						}}
						title={
							language !== "en"
								? localizeUiText(language, "销售助手 AI")
								: "Sales assistant AI"
						}
						closeLabel={
							language !== "en"
								? localizeUiText(language, "收起客户资料")
								: "Close customer details"
						}
						name={
							thread.data.contact
								? contactDisplayName(thread.data.contact) || t("contact.title")
								: (correspondent?.name ?? t("mail.unknownSender"))
						}
						email={correspondent?.email}
						image={correspondent?.image}
						linked={
							thread.data.company || thread.data.contact ? (
								<>
									{thread.data.company ? (
										<Link
											className="hover:text-foreground hover:underline"
											onClick={followCustomerLink}
											href={workspaceUrl(
												`/companies/${thread.data.company.id}`,
											)}
										>
											{thread.data.company.name}
										</Link>
									) : null}
									{thread.data.contact ? (
										<MailContactCard
											key={`${selected}:${thread.data.contact.id}`}
											contactId={thread.data.contact.id}
											onSaved={thread.refetch}
										/>
									) : null}
								</>
							) : null
						}
						actions={
							thread.data.canManage ? (
								<>
									{!thread.data.company &&
									!thread.data.contact &&
									selected &&
									access.can("mail", "read") &&
									access.can("company", "create") ? (
										<Button size="sm" variant="outline" asChild>
											<Link
												href={workspaceUrl(
													`/companies/archive-advice?thread=${encodeURIComponent(selected)}`,
												)}
											>
												{language !== "en"
													? localizeUiText(language, "建档建议")
													: "Archive suggestions"}
											</Link>
										</Button>
									) : null}
									{!thread.data.company && !thread.data.contact ? (
										<Button
											size="sm"
											variant="outline"
											disabled={createCustomer.isPending}
											onClick={() =>
												selected &&
												createCustomer.mutate({ threadId: selected })
											}
										>
											<Plus />
											{t("mail.createCustomer")}
										</Button>
									) : null}
									{!thread.data.contact ? (
										<Button
											size="sm"
											variant="outline"
											onClick={async () => {
												if (await leaveComposer())
													router.push(workspaceUrl("/contacts?new=true"));
											}}
										>
											<Plus />
											{language !== "en"
												? localizeUiText(language, "创建联系人")
												: "Create contact"}
										</Button>
									) : null}
									{!thread.data.company && !thread.data.contact ? (
										<Button
											size="sm"
											variant="ghost"
											onClick={() => openManualLead("unidentified")}
										>
											{t("mail.manualCreate")}
										</Button>
									) : null}
								</>
							) : null
						}
						researchNeedsArchive={!thread.data.company && !thread.data.contact}
						companyName={thread.data.company?.name}
						country={thread.data.company?.country}
						website={thread.data.company?.website}
						insight={
							readingMessage ? (
								<MailSalesAnalysis
									key={readingMessage.id}
									messageId={readingMessage.id}
								/>
							) : null
						}
						guide={
							readingMessage ? (
								<MailSalesGuide
									key={`${readingMessage.id}:guide`}
									canReply={
										!!thread.data.canReply && canSend && !starter.isPending
									}
									onReply={(body, document) =>
										startMessage(
											"REPLY",
											readingMessage.id,
											[],
											true,
											body,
											document,
										)
									}
								/>
							) : null
						}
						correspondence={
							correspondent?.email ? (
								<MailCorrespondence
									key={correspondent.email}
									email={correspondent.email}
									onOpen={(threadId, messageId) => {
										void openThread(threadId, true, undefined, messageId);
									}}
								/>
							) : null
						}
						onResearch={
							thread.data.company || thread.data.contact
								? () => {
										const record = thread.data?.company
											? `/companies/${thread.data.company.id}?tab=agent`
											: thread.data?.contact
												? `/contacts/${thread.data.contact.id}?tab=agent`
												: null;
										if (record) void openCustomer(workspaceUrl(record));
									}
								: access.can("company", "create")
									? () => {
											if (thread.data)
												void openCustomer(
													workspaceUrl(
														`/companies/archive-advice?thread=${encodeURIComponent(thread.data.id)}`,
													),
												);
										}
									: undefined
						}
						unlinkedLabel={
							language !== "en"
								? localizeUiText(language, "陌生人")
								: "No linked customer"
						}
						latestLabel={
							language !== "en"
								? localizeUiText(language, "最近联系")
								: "Last contact"
						}
						latestDate={timeFormat.format(new Date(thread.data.lastMessageAt))}
						followUpLabel={
							language !== "en"
								? localizeUiText(language, "跟进安排")
								: "Follow-up"
						}
						historyLabel={
							language !== "en"
								? localizeUiText(language, "本会话往来")
								: "Conversation history"
						}
						history={thread.data.messages.map((message) => ({
							id: message.id,
							name: message.fromName ?? message.fromEmail,
							date: timeFormat.format(new Date(message.sentAt)),
						}))}
						followUp={
							<MailWorkDetail key={thread.data.id} threadId={thread.data.id} />
						}
						onClose={() => setCustomerPanelPreference(false)}
					/>
				) : null}
			</div>

			{inlineCustomer && inlineCustomer.threadId === selected ? (
				<CreateCompanySheet
					key={`${inlineCustomer.source.messageId}:${inlineCustomer.email}`}
					showTrigger={false}
					mailContext={{
						...inlineCustomer,
						onClose: () => setInlineCustomer(null),
						onCloseAutoFocus: inlineCustomerFocus.restoreFocus,
						onCreated: async () => {
							await invalidateMail();
							await thread.refetch();
						},
					}}
				/>
			) : null}

			{composeOpen && !inlineCompose ? (
				<ComposeDialog
					workspace
					ref={composeRef}
					key={composeDraft?.draftId ?? composeDraft?.threadId ?? "new"}
					initial={composeDraft}
					onOpenChange={(open) => {
						setComposeOpen(open);
						if (!open) setComposeDraft(null);
					}}
					onSent={(threadId) => {
						if (threadId) void setSelected(threadId);
						void cache.mailWork();
						void invalidateMail();
						void drafts.refetch();
					}}
				/>
			) : null}

			<Dialog
				open={!!forwarding}
				onOpenChange={(next) => {
					if (!next && !starter.isPending) setForwarding(null);
				}}
			>
				<DialogContent scrollable>
					<DialogHeader>
						<DialogTitle>{t("mail.forward")}</DialogTitle>
						<DialogDescription>{t("mail.forwardSelection")}</DialogDescription>
					</DialogHeader>
					<FieldGroup>
						{forwarding?.attachments.map((file) => (
							<Field key={file.id} orientation="horizontal">
								<Checkbox
									id={`forward-${file.id}`}
									checked={!omitted.includes(file.id)}
									disabled={starter.isPending}
									onCheckedChange={(checked) =>
										setOmitted((current) =>
											checked === true
												? current.filter((id) => id !== file.id)
												: [...current, file.id],
										)
									}
								/>
								<FieldLabel htmlFor={`forward-${file.id}`}>
									{file.filename}
								</FieldLabel>
							</Field>
						))}
					</FieldGroup>
					<DialogFooter>
						<Button
							variant="outline"
							disabled={starter.isPending}
							onClick={() => setForwarding(null)}
						>
							{t("common.cancel")}
						</Button>
						<Button
							disabled={starter.isPending}
							onClick={() => {
								if (forwarding)
									void startMessage("FORWARD", forwarding.id, omitted).then(
										(success) => {
											if (success) setForwarding(null);
										},
									);
							}}
						>
							{t("mail.createForward")}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			<MailImportDialog open={importOpen} onOpenChange={setImportOpen} />
			{reporting ? (
				<MailReportDialog
					key={reporting.threadId}
					count={reporting.messages.length}
					senders={[
						...new Set(reporting.messages.map((message) => message.fromEmail)),
					]}
					pending={reportSpam.isPending}
					onOpenChange={(open) => {
						if (!open) setReporting(null);
					}}
					onConfirm={async (blockSender) => {
						if (!(await leaveComposer())) return;
						try {
							await reportSpam.mutateAsync({
								messageIds: reporting.messages.map((message) => message.id),
								blockSender,
							});
						} catch {}
					}}
				/>
			) : null}
			<MailAutomationDialog
				bulkView={mailPreferences.bulkView}
				open={automationOpen}
				onOpenChange={setAutomationOpen}
				onRecovery={() => {
					setAutomationOpen(false);
					setRecoveryOpen(true);
				}}
				onOpenDraft={(draftId) => void openSavedDraft(draftId)}
			/>
			{organizationView ? (
				<MailOrganizationDialog
					key={organizationView.messageIds?.join(",") ?? "search"}
					open
					onOpenChange={(open) => {
						if (!open) setOrganizationView(null);
					}}
					messageIds={organizationView.messageIds}
					mode={organizationView.mode}
					onOpenThread={(id) => {
						void openThread(id, false);
					}}
					onUpdated={async ({ moved }) => {
						if (moved) advanceReading(mailPreferences.afterMove);
						await invalidateMail();
					}}
				/>
			) : null}
			<SendRecovery
				key={recoveryView ?? "pending"}
				initialMode={
					recoveryView === "failed" ? "history" : (recoveryView ?? "pending")
				}
				failedOnly={recoveryView === "failed"}
				hideTrigger
				open={recoveryOpen}
				onOpenChange={setRecoveryOpen}
			/>
			<SyncHealth
				hideTrigger
				open={syncOpen}
				onOpenChange={setSyncOpen}
				onRetry={() => refresh.mutate()}
				pending={refresh.isPending}
			/>
			<MailLibraryDialog open={libraryOpen} onOpenChange={setLibraryOpen} />
			<Dialog
				open={workOpen}
				onOpenChange={(open) => {
					if (!open) void setQueue(null);
				}}
			>
				<DialogContent size="wide" scrollable>
					<DialogHeader>
						<DialogTitle>
							{workFocus === "all"
								? t("mail.processingQueue")
								: workFocus === "reply"
									? language !== "en"
										? localizeUiText(language, "待回复")
										: "Needs reply"
									: language !== "en"
										? localizeUiText(language, "跟进到期")
										: "Follow-up due"}
						</DialogTitle>
					</DialogHeader>
					{workOpen ? (
						<MailWorkQueue
							key={workFocus}
							focus={workFocus}
							onClearFocus={() => void setQueue("all")}
							onSelect={(id, messageId) => {
								void openThread(id, false, undefined, messageId);
								void setQueue(null);
							}}
						/>
					) : null}
				</DialogContent>
			</Dialog>
			{manualLead ? (
				<ManualLeadDialog
					key={manualLead.threadId}
					prefill={manualLead}
					onClose={() => setManualLead(null)}
					onCreated={() => void invalidateMail()}
				/>
			) : null}
		</MailWorkspace>
	);
}

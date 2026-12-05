"use client";

import {
	TopBarAction,
	TopBarActionContent,
} from "@crm/ui/components/app-top-bar";
import { Button } from "@crm/ui/components/button";
import { Input } from "@crm/ui/components/input";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import { Spinner } from "@crm/ui/components/spinner";
import {
	AssistantPortal,
	AssistantSurface,
} from "@crm/ui/components/workspace-brand";
import {
	History,
	Maximize2,
	MessageSquare,
	MessageSquarePlus,
	Minimize2,
	PanelLeft,
	X,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { type RefObject, useRef, useState } from "react";
import { Forget, useConversations } from "@/components/crm/agent-conversations";
import type { AssistantDraftRequest } from "@/components/crm/assistant-record-draft";
import { AssistantUsage } from "@/components/crm/assistant-usage";
import { useRecordStack } from "@/components/crm/record-sheet/record-stack";
import { NEW_THREAD } from "@/lib/agent-transcript";
import { assistantText } from "@/lib/assistant-tasks";
import { useLanguage } from "@/lib/i18n";
import { useAccess } from "@/lib/use-access";
import { useWorkspaceUrl } from "@/lib/use-workspace-url";

const AgentThreadWithHistory = dynamic(() =>
	import("@/components/crm/agent-thread").then(
		(module) => module.AgentThreadWithHistory,
	),
);
const CreateCompanySheet = dynamic(() =>
	import("@/app/(app)/[slug]/companies/create-company-sheet").then(
		(module) => module.CreateCompanySheet,
	),
);
const AssistantRecordDraft = dynamic(() =>
	import("@/components/crm/assistant-record-draft").then(
		(module) => module.AssistantRecordDraft,
	),
);

export function GlobalChatButton() {
	const { t } = useLanguage();
	const access = useAccess();
	const pathname = usePathname();
	const params = useParams<{ companyId?: string }>();
	const search = useSearchParams();
	const workspaceUrl = useWorkspaceUrl();
	const { stack } = useRecordStack();
	const [open, setOpen] = useState(false);
	const [customerDraft, setCustomerDraft] = useState<string | null>(null);
	const [writingDraft, setWritingDraft] =
		useState<AssistantDraftRequest | null>(null);
	const [expanded, setExpanded] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	const surface = useRef<HTMLDivElement>(null);
	const companyId =
		stack.findLast((record) => record.kind === "company")?.id ??
		params.companyId;
	const threadId =
		pathname === workspaceUrl("/mail") ? search.get("thread") : null;
	const source: Extract<AssistantDraftRequest, { source: unknown }>["source"] =
		companyId
			? { kind: "company", companyId }
			: threadId
				? {
						kind: "mail",
						threadId,
						messageId: search.get("message") ?? undefined,
						mailboxAccountId: search.get("account") ?? undefined,
					}
				: null;
	if (
		writingDraft &&
		"source" in writingDraft &&
		JSON.stringify(writingDraft.source) !== JSON.stringify(source)
	)
		setWritingDraft(null);
	const close = () => {
		setOpen(false);
		trigger.current?.focus();
	};
	const toggle = () => {
		const next = !open;
		setOpen(next);
		if (next) {
			requestAnimationFrame(() => surface.current?.focus());
		}
	};
	const openDraft = (
		task: AssistantDraftRequest["task"],
		instruction: string,
	) => {
		if (task === "polish" || task === "settings") {
			setWritingDraft({ task, instruction });
			return;
		}
		setWritingDraft({ task, instruction, source });
	};

	return (
		<>
			<TopBarAction
				ref={trigger}
				type="button"
				onClick={toggle}
				aria-expanded={open}
				aria-controls="global-assistant"
				aria-label={open ? t("chat.close") : t("chat.open")}
			>
				<TopBarActionContent icon={<MessageSquare />} label="AI" />
			</TopBarAction>
			<AssistantPortal>
				<GlobalChatPanel
					surface={surface}
					onClose={close}
					hidden={!open || customerDraft !== null || writingDraft !== null}
					expanded={expanded}
					onCreateCustomer={
						access.can("company", "create") ? setCustomerDraft : undefined
					}
					onDraftTask={openDraft}
					onToggleExpand={() => setExpanded((value) => !value)}
				/>
			</AssistantPortal>
			{customerDraft !== null ? (
				<CreateCompanySheet
					showTrigger={false}
					assistantContext={{
						text: customerDraft,
						onClose: () => {
							setCustomerDraft(null);
							requestAnimationFrame(() => surface.current?.focus());
						},
						onCreated: () => setOpen(false),
					}}
				/>
			) : null}
			{writingDraft ? (
				<AssistantRecordDraft
					request={writingDraft}
					onClose={() => {
						setWritingDraft(null);
						requestAnimationFrame(() => surface.current?.focus());
					}}
				/>
			) : null}
		</>
	);
}

function GlobalChatPanel({
	surface,
	onClose,
	hidden,
	expanded,
	onToggleExpand,
	onCreateCustomer,
	onDraftTask,
}: {
	surface: RefObject<HTMLDivElement | null>;
	onClose: () => void;
	hidden: boolean;
	expanded: boolean;
	onToggleExpand: () => void;
	onCreateCustomer?: (text: string) => void;
	onDraftTask: (
		task: AssistantDraftRequest["task"],
		instruction: string,
	) => void;
}) {
	const { t, language, locale } = useLanguage();
	const text = (zh: string, en: string, hant?: string) =>
		assistantText(language, zh, en, hant);
	const conversations = useConversations({});
	const [selected, setSelected] = useState<string>(NEW_THREAD);
	const [revision, setRevision] = useState(0);
	const [historyOpen, setHistoryOpen] = useState(false);
	const [rail, setRail] = useState(true);
	const [usage, setUsage] = useState(false);
	const [search, setSearch] = useState("");
	const [opened, setOpened] = useState(!hidden);
	if (!hidden && !opened) setOpened(true);
	const history = conversations.data ?? [];
	const current =
		history.find((conversation) => conversation.id === selected) ?? null;
	const newThread = () => {
		setSelected(NEW_THREAD);
		setRevision((value) => value + 1);
		setHistoryOpen(false);
		setSearch("");
		setUsage(false);
	};
	const historyList = (
		<div className="assistant-history-list">
			{conversations.isError ? (
				<p role="alert">
					{text(
						"会话记录加载失败",
						"Could not load conversations",
						"會話記錄載入失敗",
					)}
					<Button variant="ghost" onClick={() => void conversations.refetch()}>
						{text("重试", "Retry", "重試")}
					</Button>
				</p>
			) : null}
			{history
				.filter((item) =>
					(item.title ?? "").toLowerCase().includes(search.toLowerCase()),
				)
				.map((item) => (
					<button
						type="button"
						className="assistant-history-item"
						key={item.id}
						aria-current={selected === item.id}
						onClick={() => {
							setSelected(item.id);
							setHistoryOpen(false);
							setSearch("");
							setUsage(false);
						}}
					>
						<span title={item.title || undefined}>
							{item.title || t("chat.untitled")}
						</span>
						<time>
							{new Intl.DateTimeFormat(locale, {
								month: "short",
								day: "numeric",
								hour: "numeric",
								minute: "2-digit",
							}).format(new Date(item.lastMessageAt))}
						</time>
					</button>
				))}
			{!conversations.isPending &&
				!conversations.isError &&
				!history.some((item) =>
					(item.title ?? "").toLowerCase().includes(search.toLowerCase()),
				) && (
					<p>
						{search
							? text(
									"没有匹配的会话",
									"No matching conversations",
									"沒有符合的會話",
								)
							: t("chat.nothingYet")}
					</p>
				)}
		</div>
	);
	return (
		<AssistantSurface
			ref={surface}
			tabIndex={-1}
			id="global-assistant"
			role="region"
			aria-label={t("chat.title")}
			expanded={expanded}
			hidden={hidden}
			data-expanded={expanded}
			onKeyDown={(event) => {
				if (event.key !== "Escape") return;
				const target = event.target;
				if (
					target instanceof Element &&
					target.closest(
						'[data-slot="popover-content"],[data-slot="dropdown-menu-content"],[data-slot="dialog-content"],[role="menu"],[role="listbox"],[role="dialog"]',
					)
				) {
					return;
				}
				event.stopPropagation();
				onClose();
			}}
		>
			<div className="assistant-header">
				<span className="assistant-brand">{t("chat.title")}</span>
				<div className="assistant-header-actions">
					<Button
						type="button"
						variant="ghost"
						size="icon-sm"
						aria-label={t("chat.newConversation")}
						title={t("chat.newConversation")}
						onClick={newThread}
					>
						<MessageSquarePlus className="size-4" />
					</Button>
					<Popover
						open={historyOpen}
						onOpenChange={(value) => {
							setHistoryOpen(value);
							if (!value) setSearch("");
						}}
					>
						<PopoverTrigger asChild>
							<Button
								type="button"
								variant="ghost"
								size="icon-sm"
								aria-label={text(
									"会话记录",
									"Conversation history",
									"會話記錄",
								)}
								title={text("会话记录", "Conversation history", "會話記錄")}
							>
								<History className="size-4" />
							</Button>
						</PopoverTrigger>
						<PopoverContent align="end" className="assistant-history">
							<p>{text("最近会话", "Recent conversations", "最近會話")}</p>
							<Input
								aria-label={text(
									"搜索会话",
									"Search conversations",
									"搜尋會話",
								)}
								placeholder={text(
									"搜索会话",
									"Search conversations",
									"搜尋會話",
								)}
								value={search}
								onChange={(event) => setSearch(event.target.value)}
							/>
							{historyList}
							{current && (
								<Forget
									conversation={current}
									onDone={newThread}
									busy={false}
								/>
							)}
						</PopoverContent>
					</Popover>
					<Button
						type="button"
						variant="ghost"
						size="icon-sm"
						onClick={onToggleExpand}
						aria-label={expanded ? t("chat.minimize") : t("chat.expand")}
					>
						{expanded ? (
							<Minimize2 className="size-4" />
						) : (
							<Maximize2 className="size-4" />
						)}
					</Button>
					<Button
						type="button"
						variant="ghost"
						size="icon-sm"
						onClick={onClose}
						aria-label={t("chat.close")}
					>
						<X className="size-4" />
					</Button>
				</div>
			</div>
			<div className="assistant-body">
				{expanded && (
					<aside
						className={rail ? "assistant-rail" : "assistant-rail-collapsed"}
					>
						<Button
							variant="ghost"
							size="icon-sm"
							onClick={() => setRail((value) => !value)}
							aria-label={
								rail
									? text("收起侧边栏", "Collapse sidebar", "收起側邊欄")
									: text("展开侧边栏", "Expand sidebar", "展開側邊欄")
							}
						>
							<PanelLeft className="size-4" />
						</Button>
						{rail && (
							<>
								<Button variant="outline" onClick={newThread}>
									{t("chat.newConversation")}
								</Button>
								<p>{text("最近会话", "Recent conversations", "最近會話")}</p>
								{historyList}
							</>
						)}
					</aside>
				)}
				<div className="assistant-main">
					{usage && <AssistantUsage onBack={() => setUsage(false)} />}
					<div className={usage ? "hidden" : "assistant-live-thread"}>
						{conversations.isPending ? (
							<div className="flex min-h-0 flex-1 items-center justify-center">
								<Spinner />
							</div>
						) : opened ? (
							<AgentThreadWithHistory
								key={`${selected}:${revision}`}
								conversation={current}
								copy={{
									title: t("chat.title"),
									blurb: t("chat.empty"),
									placeholder: t("chat.placeholder"),
									suggestions: [],
								}}
								onNewThread={newThread}
								onUsage={() => setUsage(true)}
								onCreateCustomer={onCreateCustomer}
								onDraftTask={onDraftTask}
								expanded={expanded}
							/>
						) : null}
					</div>
				</div>
			</div>
		</AssistantSurface>
	);
}

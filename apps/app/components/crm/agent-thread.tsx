"use client";

import Checkmark from "@carbon/icons-react/es/Checkmark";
import CircleDash from "@carbon/icons-react/es/CircleDash";
import Document from "@carbon/icons-react/es/Document";
import LogoGithub from "@carbon/icons-react/es/LogoGithub";
import LogoLinkedin from "@carbon/icons-react/es/LogoLinkedin";
import Send from "@carbon/icons-react/es/Send";
import Warning from "@carbon/icons-react/es/Warning";
import {
	Attachment,
	AttachmentContent,
	AttachmentGroup,
	AttachmentMedia,
	AttachmentTitle,
	AttachmentTrigger,
} from "@crm/ui/components/attachment";
import { Bubble, BubbleContent } from "@crm/ui/components/bubble";
import { Button } from "@crm/ui/components/button";
import {
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@crm/ui/components/empty";
import { type CarbonIcon, Icon } from "@crm/ui/components/icon";
import { Input } from "@crm/ui/components/input";
import Logo from "@crm/ui/components/logo";
import { Markdown } from "@crm/ui/components/markdown";
import { Marker, MarkerContent, MarkerIcon } from "@crm/ui/components/marker";
import {
	Message,
	MessageAvatar,
	MessageContent,
} from "@crm/ui/components/message";
import {
	MessageScroller,
	MessageScrollerButton,
	MessageScrollerContent,
	MessageScrollerItem,
	MessageScrollerProvider,
	MessageScrollerViewport,
} from "@crm/ui/components/message-scroller";
import { Spinner } from "@crm/ui/components/spinner";
import { useQuery } from "@tanstack/react-query";
import { activeTurn, turns } from "eve/events";
import { useEveAgent } from "eve/react";
import { Check, Copy } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import type { Conversation } from "@/components/crm/agent-conversations";
import type { AssistantDraftRequest } from "@/components/crm/assistant-record-draft";
import {
	agentAvailable,
	archivedEvents,
	composerState,
	eventsOf,
	loadThread,
	type Thread as ThreadState,
} from "@/lib/agent-session";
import {
	type PendingInput,
	pendingInputs,
	type Source,
	type Tone,
	type TranscriptItem,
	toTranscript,
} from "@/lib/agent-transcript";
import { type AssistantTaskId, assistantText } from "@/lib/assistant-tasks";
import { useLanguage } from "@/lib/i18n";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import {
	type ConversationRecord,
	useSavedConversation,
} from "@/lib/use-saved-conversation";

import {
	AssistantComposer,
	type AssistantFile,
	AssistantWelcome,
} from "./assistant-composer";

const WORKING_POLL_MS = 3000;

export type AgentThreadCopy = {
	title: string;
	blurb: string;
	placeholder: string;
	suggestions: readonly string[];
};

export function AgentThreadWithHistory({
	conversation,
	headers = {},
	record = {},
	copy,
	onNewThread,
	onUsage,
	onCreateCustomer,
	onDraftTask,
	expanded = false,
}: {
	conversation: Conversation | null;
	headers?: Record<string, string>;
	record?: ConversationRecord;
	copy: AgentThreadCopy;
	onNewThread?: () => void;
	onUsage?: () => void;
	onCreateCustomer?: (text: string) => void;
	onDraftTask?: (task: AssistantDraftRequest["task"], text: string) => void;
	expanded?: boolean;
}) {
	const trpc = useTRPC();
	const [retryKey, setRetryKey] = useState(0);
	const [draft, setDraft] = useState("");
	const [files, setFiles] = useState<AssistantFile[]>([]);
	const availability = useQuery({
		queryKey: ["agent-availability"],
		queryFn: ({ signal }) => agentAvailable(signal),
		staleTime: 0,
		retry: false,
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
	});
	const archive = useQuery({
		...trpc.conversations.events.queryOptions({ id: conversation?.id ?? "" }),
		enabled: conversation !== null,
		staleTime: Number.POSITIVE_INFINITY,
	});
	const thread = useQuery<ThreadState>({
		queryKey: ["agent-thread", conversation?.sessionId],
		enabled:
			conversation !== null && !archive.isPending && availability.data === true,
		staleTime: 0,
		refetchOnMount: "always",
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
		retry: false,
		refetchInterval: (query) =>
			query.state.data?.status === "working" ? WORKING_POLL_MS : false,
		queryFn: ({ signal }) =>
			loadThread(
				conversation?.sessionId ?? "",
				headers,
				archivedEvents(
					(archive.data as unknown as readonly unknown[] | undefined) ?? [],
				),
				signal,
			),
	});

	if (
		availability.isPending ||
		(conversation &&
			(archive.isPending || (availability.data === true && thread.isPending)))
	) {
		return <Loading />;
	}

	const retry = async () => {
		const result = await availability.refetch();
		if (result.data === true && conversation) await thread.refetch();
		setRetryKey((key) => key + 1);
	};
	const state: ThreadState | undefined =
		availability.data === true && !availability.isError
			? thread.data
			: {
					status: "offline",
					events: archivedEvents(
						(archive.data as unknown as readonly unknown[] | undefined) ?? [],
					),
				};

	return (
		<AgentThread
			key={`${retryKey}:${state?.status === "working" ? "working" : state?.status === "offline" ? "offline" : "settled"}`}
			conversation={conversation}
			thread={state}
			onRetry={retry}
			retrying={availability.isFetching || thread.isFetching}
			draft={draft}
			onDraftChange={setDraft}
			headers={headers}
			record={record}
			copy={copy}
			onNewThread={onNewThread}
			onUsage={onUsage}
			onCreateCustomer={onCreateCustomer}
			onDraftTask={onDraftTask}
			expanded={expanded}
			files={files}
			onFilesChange={setFiles}
		/>
	);
}

function Loading() {
	return (
		<div className="flex flex-1 items-center justify-center">
			<Spinner />
		</div>
	);
}

function AgentThread({
	conversation,
	thread,
	onRetry,
	retrying,
	draft,
	onDraftChange: setDraft,
	headers,
	record,
	copy,
	onNewThread,
	onUsage,
	onCreateCustomer,
	onDraftTask,
	expanded = false,
	files,
	onFilesChange,
}: {
	files: AssistantFile[];
	onFilesChange: (files: AssistantFile[]) => void;
	conversation: Conversation | null;
	thread: ThreadState | undefined;
	onRetry: () => Promise<void>;
	retrying: boolean;
	draft: string;
	onDraftChange: (value: string) => void;
	headers: Record<string, string>;
	record: ConversationRecord;
	copy: AgentThreadCopy;
	onNewThread?: () => void;
	onUsage?: () => void;
	onCreateCustomer?: (text: string) => void;
	onDraftTask?: (task: AssistantDraftRequest["task"], text: string) => void;
	expanded?: boolean;
}) {
	const { t, language } = useLanguage();
	const trpc = useTRPC();
	const ai = useQuery(trpc.settings.aiStatus.queryOptions());
	const aiDisabled = ai.data?.enabled === false;
	const [disconnected, setDisconnected] = useState(false);
	const offline = thread?.status === "offline" || disconnected;
	const opening = useRef<string | null>(conversation?.title ?? null);
	const persistence = useSavedConversation({ record, conversation, opening });
	const agent = useEveAgent({
		headers,
		...persistence,
		onError: () => {
			void agentAvailable()
				.then((available) => setDisconnected(!available))
				.catch(() => setDisconnected(true));
		},
		...(thread && "session" in thread
			? { initialSession: thread.session, initialEvents: eventsOf(thread) }
			: { initialEvents: eventsOf(thread) }),
	});
	const busy = agent.status !== "idle";
	const messages = toTranscript(agent.messages);
	const inputs = pendingInputs(agent.messages);
	const question = inputs[0]?.request;
	const canSkipFacts =
		inputs.length > 0 &&
		inputs.every(
			({ request, toolName }) =>
				toolName === "record_fact" &&
				request.request.kind === "approval" &&
				request.request.options?.some((option) => option.id === "deny"),
		);
	const { locked: threadLocked, ended } = composerState(thread, busy);
	const needsChoice = Boolean(question && !question.request.allowFreeform);
	const locked = threadLocked || aiDisabled || (needsChoice && !canSkipFacts);

	const running = busy || thread?.status === "working";
	const [pauseRequestedFor, setPauseRequestedFor] = useState<string | null>(
		null,
	);
	const openTurn = activeTurn(agent.view) ?? null;
	const sessionId = agent.session?.sessionId;
	const cancelling = Boolean(openTurn && pauseRequestedFor === openTurn.turnId);
	const paused =
		turns(agent.view).at(-1)?.outcome === "cancelled" && !running && !ended;
	const cancel = async () => {
		if (!sessionId || !openTurn || cancelling) return;
		setPauseRequestedFor(openTurn.turnId);
		try {
			await agent.cancel();
		} catch (error) {
			setPauseRequestedFor(null);
			toast.error(
				error instanceof Error ? error.message : t("chat.sendFailed"),
			);
		}
	};

	const ask = (message: string, skipOnly = false) => {
		if (locked || offline || (skipOnly ? !canSkipFacts : !message.trim()))
			return;
		if (question && !canSkipFacts && files.length) {
			toast.info(
				localizeUiText(
					language,
					"请先移除附件，再回答助手的问题。",
					"Remove attachments before answering this question.",
				),
			);
			return;
		}
		const sentFiles = skipOnly ? [] : files;
		if (!skipOnly) {
			opening.current ||= message.trim();
			setDraft("");
			onFilesChange([]);
		}
		const content = sentFiles.length
			? [
					{ type: "text" as const, text: message.trim() },
					...sentFiles.map((file) => ({
						type: "file" as const,
						data: file.data,
						mediaType: file.type,
						filename: file.name,
					})),
				]
			: message.trim();
		const submit = async () => {
			if (question && !canSkipFacts) {
				await agent.respond([
					{ interactionId: question.interactionId, text: message.trim() },
				]);
				return;
			}
			if (canSkipFacts) {
				await agent.respond(
					inputs.map(({ request }) => ({
						interactionId: request.interactionId,
						optionId: "deny",
					})),
				);
			}
			if (!skipOnly) await agent.send(content);
		};
		void submit().catch((error) => {
			if (!skipOnly) {
				setDraft(message);
				onFilesChange(sentFiles);
			}
			toast.error(
				error instanceof Error ? error.message : t("chat.sendFailed"),
			);
		});
	};

	const pickTask = (id: AssistantTaskId, prompt: string) => {
		if (id === "usage") onUsage?.();
		else if (aiDisabled) toast.info(t("settings.aiOff"));
		else if (id === "customer") onCreateCustomer?.(draft);
		else if (
			onDraftTask &&
			(id === "reply" ||
				id === "followup" ||
				id === "advice" ||
				id === "polish" ||
				id === "mail" ||
				id === "settings")
		)
			onDraftTask(id, draft);
		else setDraft(draft ? `${draft}\n${prompt}` : prompt);
	};
	const assistantComposer = onUsage ? (
		<AssistantComposer
			draft={draft}
			onDraftChange={setDraft}
			files={files}
			onFilesChange={onFilesChange}
			locked={locked}
			offline={offline}
			busy={running}
			cancelling={cancelling}
			canCancel={Boolean(openTurn && sessionId)}
			onCancel={() => void cancel()}
			onSend={() => ask(draft)}
			canCreateCustomer={Boolean(onCreateCustomer)}
			onTask={pickTask}
		/>
	) : null;
	const expandedEmpty = Boolean(
		onUsage && expanded && messages.length === 0 && !busy,
	);

	return (
		<div className="flex min-h-0 flex-1 flex-col">
			{expandedEmpty ? (
				<div className="assistant-expanded-empty">
					<AssistantWelcome
						canCreateCustomer={Boolean(onCreateCustomer)}
						onTask={pickTask}
					>
						{assistantComposer}
					</AssistantWelcome>
				</div>
			) : (
				<MessageScrollerProvider autoScroll defaultScrollPosition="end">
					<MessageScroller className="flex-1">
						<MessageScrollerViewport>
							<MessageScrollerContent
								className={
									onUsage ? "assistant-thread-content gap-3" : "gap-3 px-5 py-4"
								}
							>
								{messages.length === 0 && !busy ? (
									onUsage ? (
										<AssistantWelcome
											canCreateCustomer={Boolean(onCreateCustomer)}
											onTask={pickTask}
										/>
									) : (
										<Idle
											copy={copy}
											onAsk={ask}
											disabled={offline || locked}
										/>
									)
								) : null}

								{messages.map((message) => (
									<MessageScrollerItem key={message.id} messageId={message.id}>
										<div className="space-y-3">
											{message.items.map((item) => (
												<TranscriptItemView key={item.id} item={item} />
											))}
										</div>
									</MessageScrollerItem>
								))}

								{question ? (
									<MessageScrollerItem messageId={question.interactionId}>
										<Question
											question={question}
											agent={agent}
											disabled={offline || aiDisabled || busy || ended}
										/>
									</MessageScrollerItem>
								) : null}
							</MessageScrollerContent>
						</MessageScrollerViewport>

						<MessageScrollerButton
							label={localizeUiText(language, "滚动到底部", "Scroll to end")}
						/>
					</MessageScroller>
				</MessageScrollerProvider>
			)}

			{aiDisabled ? (
				<p
					role="status"
					className="border-t px-5 py-2 text-muted-foreground text-xs"
				>
					{t("settings.aiOff")}
				</p>
			) : null}

			{offline && !aiDisabled ? (
				<div
					role="status"
					className="flex items-center justify-between gap-3 border-t px-5 py-2"
				>
					<p className="text-muted-foreground text-xs">{t("chat.offline")}</p>
					<Button
						variant="outline"
						size="sm"
						onClick={() => void onRetry()}
						disabled={retrying}
					>
						{t("chat.reconnect")}
					</Button>
				</div>
			) : null}

			{agent.error ? <Failure message={agent.error.message} /> : null}

			{thread?.status === "working" && !busy ? (
				<p className="border-t px-5 py-2 text-muted-foreground text-xs">
					{t("chat.stillWorking")}
				</p>
			) : null}

			{canSkipFacts && !ended ? (
				<div className="flex flex-wrap items-center justify-between gap-2 border-t px-5 py-2">
					<p role="status" className="text-muted-foreground text-xs">
						{localizeUiText(
							language,
							"正在等待写入联系人资料。直接发送新问题会跳过待确认的写入。",
							"Sending another question skips the pending contact updates.",
						)}
					</p>
					<Button
						variant="outline"
						size="sm"
						disabled={locked || offline}
						onClick={() => ask("", true)}
					>
						{localizeUiText(
							language,
							"跳过写入，继续对话",
							"Skip updates and continue",
						)}
					</Button>
				</div>
			) : (ended || needsChoice) && onNewThread ? (
				<div className="flex items-center justify-between gap-3 border-t px-5 py-2">
					<p role="status" className="text-muted-foreground text-xs">
						{ended
							? t("chat.ended")
							: localizeUiText(
									language,
									"助手正在等待你选择上方的选项。",
									"Choose an option above to continue.",
								)}
					</p>
					<Button variant="outline" size="sm" onClick={onNewThread}>
						{t("chat.startNew")}
					</Button>
				</div>
			) : null}

			{onUsage ? (
				expandedEmpty ? null : (
					assistantComposer
				)
			) : (
				<form
					className="flex items-center gap-2 border-t px-5 py-3"
					onSubmit={(event) => {
						event.preventDefault();
						ask(draft);
					}}
				>
					<Input
						value={draft}
						onChange={(event) => setDraft(event.target.value)}
						onKeyDown={(event) => {
							if (
								(event.key === "Enter" ||
									event.code === "Enter" ||
									event.code === "NumpadEnter") &&
								(event.nativeEvent.isComposing ||
									event.nativeEvent.keyCode === 229)
							) {
								event.preventDefault();
							}
						}}
						placeholder={
							paused
								? localizeUiText(
										language,
										"已暂停，可继续或输入新问题",
										"Paused. Continue or ask a new question.",
									)
								: copy.placeholder
						}
						disabled={locked}
					/>
					{running ? (
						<Button
							type="button"
							size="sm"
							variant="outline"
							disabled={!openTurn || !sessionId || cancelling || offline}
							onClick={() => void cancel()}
						>
							{cancelling
								? localizeUiText(language, "正在暂停…", "Pausing…")
								: localizeUiText(language, "暂停", "Pause")}
						</Button>
					) : paused && !draft.trim() ? (
						<Button
							type="button"
							size="sm"
							variant="outline"
							disabled={locked || offline}
							onClick={() =>
								ask(
									localizeUiText(
										language,
										"继续刚才的任务。",
										"Continue the previous task.",
									),
								)
							}
						>
							{localizeUiText(language, "继续", "Continue")}
						</Button>
					) : (
						<Button
							type="submit"
							size="icon-sm"
							variant="outline"
							disabled={locked || offline}
						>
							<Icon icon={Send} />
							<span className="sr-only">{t("chat.ask")}</span>
						</Button>
					)}
				</form>
			)}
		</div>
	);
}

function Idle({
	copy,
	onAsk,
	disabled,
}: {
	copy: AgentThreadCopy;
	onAsk: (question: string) => void;
	disabled: boolean;
}) {
	return (
		<Empty width="wide">
			<EmptyHeader>
				<EmptyMedia>
					<span className="flex size-8 items-center justify-center bg-foreground text-background">
						<Logo className="size-4" />
					</span>
				</EmptyMedia>
				<EmptyTitle>{copy.title}</EmptyTitle>
				<EmptyDescription>{copy.blurb}</EmptyDescription>
			</EmptyHeader>

			<EmptyContent layout="row">
				{copy.suggestions.map((suggestion) => (
					<Button
						key={suggestion}
						disabled={disabled}
						variant="outline"
						size="sm"
						onClick={() => onAsk(suggestion)}
					>
						{suggestion}
					</Button>
				))}
			</EmptyContent>
		</Empty>
	);
}

function Failure({ message }: { message: string }) {
	const { language } = useLanguage();
	const text = /not reachable|not configured/.test(message)
		? assistantText(
				language,
				"AI 助手暂时不可用，请稍后重新连接。",
				"The assistant is unavailable. Reconnect later.",
				"AI 助手暫時無法使用，請稍後重新連線。",
			)
		: message;
	return (
		<div role="alert" className="border-t px-5 py-3 text-xs">
			<p className="text-destructive">{text}</p>
		</div>
	);
}

function CopyAnswer({ text }: { text: string }) {
	const { language } = useLanguage();
	const [copied, setCopied] = useState(false);
	const label = assistantText(
		language,
		copied ? "已复制" : "复制回答",
		copied ? "Copied" : "Copy answer",
		copied ? "已複製" : "複製回答",
	);
	return (
		<Button
			type="button"
			variant="ghost"
			size="icon-sm"
			aria-label={label}
			title={label}
			onClick={() => {
				void navigator.clipboard
					.writeText(text)
					.then(() => setCopied(true))
					.catch(() =>
						toast.error(
							assistantText(
								language,
								"复制失败，请手动选择文字",
								"Copy failed. Select the text manually.",
								"複製失敗，請手動選取文字",
							),
						),
					);
			}}
		>
			{copied ? <Check className="size-3" /> : <Copy className="size-3" />}
		</Button>
	);
}

const TONE_ICONS: Record<Tone, CarbonIcon> = {
	neutral: CircleDash,
	success: Checkmark,
	warning: Warning,
};

const SOURCE_ICONS: Record<Source["network"], CarbonIcon> = {
	linkedin: LogoLinkedin,
	github: LogoGithub,
	web: Document,
};

function TranscriptItemView({ item }: { item: TranscriptItem }) {
	if (item.kind === "file")
		return (
			<div className="assistant-file">
				<Icon icon={Document} />
				<span className="min-w-0 flex-1" title={item.filename}>
					{item.filename}
				</span>
				<span className="shrink-0 text-muted-foreground">{item.mediaType}</span>
			</div>
		);
	if (item.kind === "said") {
		return item.mine ? (
			<Message align="end">
				<MessageContent>
					<Bubble variant="secondary" align="end">
						<BubbleContent>{item.text}</BubbleContent>
					</Bubble>
				</MessageContent>
			</Message>
		) : (
			<Message>
				<AgentAvatar />
				<MessageContent>
					<Bubble variant="ghost">
						<BubbleContent>
							<Markdown>{item.text}</Markdown>
							<CopyAnswer text={item.text} />
						</BubbleContent>
					</Bubble>
				</MessageContent>
			</Message>
		);
	}

	return (
		<div className="space-y-1.5">
			<Marker>
				<MarkerIcon>
					{item.pending ? <Spinner /> : <Icon icon={TONE_ICONS[item.tone]} />}
				</MarkerIcon>
				<MarkerContent>{item.label}</MarkerContent>
			</Marker>

			{item.sources.length > 0 ? <Sources sources={item.sources} /> : null}
		</div>
	);
}

function Sources({ sources }: { sources: Source[] }) {
	const { t } = useLanguage();
	return (
		<AttachmentGroup>
			{sources.map((source) => (
				<Attachment key={source.url} size="xs" state="done">
					<AttachmentMedia variant="icon">
						<Icon icon={SOURCE_ICONS[source.network]} />
					</AttachmentMedia>
					<AttachmentContent>
						<AttachmentTitle>{source.title}</AttachmentTitle>
					</AttachmentContent>

					<AttachmentTrigger asChild>
						<a href={source.url} target="_blank" rel="noreferrer noopener">
							<span className="sr-only">
								{t("chat.openSource", { title: source.title })}
							</span>
						</a>
					</AttachmentTrigger>
				</Attachment>
			))}
		</AttachmentGroup>
	);
}

function AgentAvatar() {
	return (
		<MessageAvatar>
			<span className="flex size-7 items-center justify-center bg-foreground text-background">
				<Logo className="size-3.5" />
			</span>
		</MessageAvatar>
	);
}

function Question({
	question,
	agent,
	disabled,
}: {
	question: PendingInput["request"];
	agent: ReturnType<typeof useEveAgent>;
	disabled: boolean;
}) {
	const { language } = useLanguage();
	const optionLabel = (option: { id: string; label: string }) =>
		question.request.kind !== "approval"
			? option.label
			: option.id === "approve"
				? localizeUiText(language, "确认", option.label)
				: option.id === "deny"
					? localizeUiText(language, "拒绝", option.label)
					: option.label;
	return (
		<Message>
			<AgentAvatar />
			<MessageContent>
				<Bubble variant="tinted">
					<BubbleContent>{question.request.prompt}</BubbleContent>
				</Bubble>

				<div className="flex flex-wrap gap-2">
					{(question.request.options ?? []).map((option) => (
						<Button
							key={option.id}
							disabled={disabled}
							variant="outline"
							size="sm"
							onClick={() =>
								void agent.respond([
									{
										interactionId: question.interactionId,
										optionId: option.id,
									},
								])
							}
						>
							{optionLabel(option)}
						</Button>
					))}
				</div>
			</MessageContent>
		</Message>
	);
}

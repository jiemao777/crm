"use client";

import {
	MAIL_INLINE_IMAGE_TYPES,
	MAX_MAIL_ATTACHMENT_BYTES,
	type MailDocument,
	mailDocumentAssetIds,
	mailDocumentText,
	plainMailDocument,
	readMailDocument,
	renderMailDocument,
} from "@crm/db/mail-content";
import {
	defaultMailPreferences,
	type MailPreferences,
} from "@crm/db/mail-preferences";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@crm/ui/components/alert-dialog";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import {
	Field,
	FieldDescription,
	FieldGroup,
	FieldLabel,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	InlineComposeContent,
	InlineComposeRoot,
	WorkspaceComposeContent,
} from "@crm/ui/components/mail-compose-surface";
import type { MailEditorHandle } from "@crm/ui/components/mail-editor";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Spinner } from "@crm/ui/components/spinner";
import { Textarea } from "@crm/ui/components/textarea";
import { ThreadMessage } from "@crm/ui/components/thread-message";
import { useMountEffect } from "@crm/ui/hooks/use-mount-effect";
import {
	type UseQueryOptions,
	useMutation,
	useQuery,
} from "@tanstack/react-query";
import {
	FileUp,
	ImagePlus,
	Maximize2,
	Minimize2,
	Paperclip,
	PlusCircle,
	Send,
	Signature,
	SlidersHorizontal,
	Trash2,
	X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import {
	type FormEvent,
	lazy,
	type Ref,
	Suspense,
	useId,
	useImperativeHandle,
	useRef,
	useState,
} from "react";
import { toast } from "sonner";
import {
	AttachmentPreview,
	type AttachmentPreviewItem,
} from "@/components/attachment-preview";
import { createDraftSaveSession } from "@/lib/draft-save-session";
import { useLanguage } from "@/lib/i18n";
import { applyMailSuggestion } from "@/lib/mail-assist-document";
import {
	draftAttachmentUrl,
	visibleComposeAttachments,
} from "@/lib/mail-compose-attachments";
import {
	applyContactSelection,
	uniqueMailRecipients,
} from "@/lib/mail-contact-selection";
import { draftErrorMessage } from "@/lib/mail-draft-errors";
import { useMailEditorLabels } from "@/lib/mail-editor-labels";
import { parseRecipientInput } from "@/lib/mail-recipients";
import { buyerLocalTime, isBuyerWorkingHours } from "@/lib/timezones";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { QuickTextPicker } from "../settings/mail/quick-text-picker";
import {
	type AssistOptions,
	MailAssistDialog,
	type MailSuggestion,
} from "./mail-assist-dialog";
import { type BulkDraftSnapshot, MailBulkDialog } from "./mail-bulk-dialog";
import {
	ComposeContactPicker,
	ComposeContactSidebar,
} from "./mail-compose-contacts";
import { MailComposeMaterials } from "./mail-compose-materials";
import {
	MailLibraryDialog,
	type TemplateApplication,
} from "./mail-library-dialog";

const MailEditor = lazy(() =>
	import("@crm/ui/components/mail-editor").then((module) => ({
		default: module.MailEditor,
	})),
);

function hasDraggedFiles(data: DataTransfer | null) {
	return Boolean(data && (data.types.includes("Files") || data.files.length));
}

const inlineImageTypes = new Set<string>(MAIL_INLINE_IMAGE_TYPES);

export type ComposeAddress = { email: string; name: string | null };

export type ComposeDraft = {
	senderOwnerId?: string | null;
	senderAccountId?: string | null;
	senderAliasId?: string | null;
	trackingRequested?: boolean;
	readReceiptRequested?: boolean;
	urgent?: boolean;
	markPending?: boolean;
	privateNote?: string | null;
	draftId?: string;
	contentVersion?: string;
	threadId?: string;
	inReplyTo?: string;
	references?: string;
	to: ComposeAddress[];
	cc?: ComposeAddress[];
	bcc?: ComposeAddress[];
	subject: string;
	body: string;
	editorDocument?: unknown;
	composeMode?: "NEW" | "REPLY" | "FORWARD";
	originMessageId?: string | null;
	attachments?: {
		id: string;
		filename: string;
		mimeType: string | null;
		size: number;
		contentId?: string | null;
	}[];
};

type ComposeForm = {
	trackingRequested: boolean;
	readReceiptRequested: boolean;
	urgent: boolean;
	markPending: boolean;
	privateNote: string | null;
	threadId: string | null;
	inReplyTo: string | null;
	references: string | null;
	to: ComposeAddress[];
	cc: ComposeAddress[];
	bcc: ComposeAddress[];
	subject: string;
	body: string;
	editorDocument: MailDocument;
	composeMode: "NEW" | "REPLY" | "FORWARD";
	originMessageId: string | null;
};

type RecipientField = "to" | "cc" | "bcc";
type SavedDraft = { id: string; contentVersion: string };

function toForm(initial: ComposeDraft | null): ComposeForm {
	return {
		trackingRequested: initial?.trackingRequested ?? false,
		readReceiptRequested: initial?.readReceiptRequested ?? false,
		urgent: initial?.urgent ?? false,
		markPending: initial?.markPending ?? false,
		privateNote: initial?.privateNote ?? null,
		threadId: initial?.threadId ?? null,
		inReplyTo: initial?.inReplyTo ?? null,
		references: initial?.references ?? null,
		to: initial?.to ?? [],
		cc: initial?.cc ?? [],
		bcc: initial?.bcc ?? [],
		subject: initial?.subject ?? "",
		body: initial?.body ?? "",
		editorDocument: initial?.editorDocument
			? readMailDocument(initial.editorDocument)
			: plainMailDocument(initial?.body ?? ""),
		composeMode: initial?.composeMode ?? (initial?.threadId ? "REPLY" : "NEW"),
		originMessageId: initial?.originMessageId ?? null,
	};
}

function parseAddresses(value: string): ComposeAddress[] {
	const parsed = parseRecipientInput(value);
	return parsed.invalid.length ? [] : parsed.addresses;
}

function mergeAddresses(
	current: ComposeAddress[],
	incoming: ComposeAddress[],
): ComposeAddress[] {
	const seen = new Set(current.map((entry) => entry.email.toLowerCase()));
	return [
		...current,
		...incoming.filter((entry) => !seen.has(entry.email.toLowerCase())),
	];
}

function formatBytes(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function RecipientClock({
	timeZone,
	inferred,
}: {
	timeZone: string;
	inferred: boolean;
}) {
	const { language, locale, t } = useLanguage();
	const [now, setNow] = useState(() => new Date());
	useMountEffect(() => {
		const timer = window.setInterval(() => setNow(new Date()), 30_000);
		return () => window.clearInterval(timer);
	});
	const outsideWorkingHours = isBuyerWorkingHours(timeZone, now) === false;
	return (
		<span
			title={timeZone}
			className={outsideWorkingHours ? "text-destructive" : undefined}
		>
			{t("mail.buyerLocalTime", {
				time: buyerLocalTime(timeZone, locale, now),
			})}
			{inferred
				? localizeUiText(
						language,
						"（按国家推算）",
						" (estimated from country)",
					)
				: ""}
			{outsideWorkingHours ? ` · ${t("mail.outsideWorkingHours")}` : ""}
		</span>
	);
}

function previewAddress(entry: ComposeAddress) {
	return entry.name ? `${entry.name} <${entry.email}>` : entry.email;
}

async function fileToBase64(file: File): Promise<string> {
	const bytes = new Uint8Array(await file.arrayBuffer());
	let binary = "";
	const chunk = 0x8000;
	for (let index = 0; index < bytes.length; index += chunk) {
		binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
	}
	return btoa(binary);
}

export type ComposeHandle = { close: () => Promise<boolean> };

export function ComposeDialog({
	inline = false,
	workspace = false,
	autosaveOnOpen = true,
	ref,
	onOpenChange,
	initial,
	onSent,
	onExpand,
}: {
	inline?: boolean;
	workspace?: boolean;
	autosaveOnOpen?: boolean;
	ref?: Ref<ComposeHandle>;
	onOpenChange: (open: boolean) => void;
	initial: ComposeDraft | null;
	onSent: (threadId?: string) => void;
	onExpand?: (draftId: string) => Promise<void>;
}) {
	const { language, t } = useLanguage();
	const router = useRouter();
	const navigation = useRef<{
		close: () => Promise<boolean>;
		pending: boolean;
	}>({ close: async () => false, pending: false });
	const draftError = (error: unknown) => draftErrorMessage(error, t);
	const editorLabels = useMailEditorLabels();
	const trpc = useTRPC();
	const cache = useCrmCache();
	const attachmentInputId = useId();
	const composeFormId = useId();
	const [previewOpen, setPreviewOpen] = useState(false);
	const inlineImageInputId = useId();
	const editorRef = useRef<MailEditorHandle | null>(null);
	const draftIdRef = useRef(initial?.draftId ?? null);
	const [libraryOpen, setLibraryOpen] = useState(false);
	const [review, setReview] = useState<{
		draft: SavedDraft;
		sender: string;
		form: ComposeForm;
		files: typeof attachments;
	} | null>(null);
	const invalidEditor = useRef<string | null>(null);
	const [form, setForm] = useState<ComposeForm>(() => toForm(initial));
	const soleRecipient = form.to.length === 1 ? form.to[0]?.email : undefined;
	const recipientZone = useQuery({
		...trpc.google.recipientTimeZone.queryOptions({
			email: soleRecipient ?? "",
		}),
		enabled: Boolean(soleRecipient),
		staleTime: 60_000,
		retry: false,
	});
	const formRef = useRef(form);
	const [draftId, setDraftId] = useState<string | null>(
		initial?.draftId ?? null,
	);
	const [attachments, setAttachments] = useState(initial?.attachments ?? []);
	const bodyImages = new Set(mailDocumentAssetIds(form.editorDocument));
	const visibleAttachments = visibleComposeAttachments(attachments, bodyImages);
	const attachmentPreviewItems: AttachmentPreviewItem[] = draftId
		? visibleAttachments.map((file) => ({
				filename: file.filename,
				mimeType: file.mimeType,
				url: draftAttachmentUrl(draftId, file.id),
			}))
		: [];
	const [senderOwnerId, setSenderOwnerId] = useState(
		initial?.senderOwnerId ?? null,
	);
	const [senderAccountId, setSenderAccountId] = useState(
		initial?.senderAccountId ?? null,
	);
	const [senderAliasId, setSenderAliasId] = useState(
		initial?.senderAliasId ?? null,
	);
	const [scheduledTime, setScheduledTime] = useState("");
	const [scheduleOpen, setScheduleOpen] = useState(false);
	const [noteOpen, setNoteOpen] = useState(Boolean(initial?.privateNote));
	const optionsId = useId();
	const [sendImmediately, setSendImmediately] = useState(false);
	const [showCc, setShowCc] = useState(Boolean(initial?.cc?.length));
	const [showBcc, setShowBcc] = useState(Boolean(initial?.bcc?.length));
	const [inlineDetails, setInlineDetails] = useState(false);
	const [editorExpanded, setEditorExpanded] = useState(false);
	const [contactsOpen, setContactsOpen] = useState(false);
	const [contactTarget, setContactTarget] = useState<RecipientField>("to");
	const [pickerTarget, setPickerTarget] = useState<RecipientField | null>(null);
	const [discarding, setDiscarding] = useState(false);
	const [saveFailure, setSaveFailure] = useState<string | null>(null);
	const [copyFallback, setCopyFallback] = useState<string | null>(null);
	const [abandonConfirm, setAbandonConfirm] = useState(false);
	const [dirty, setDirty] = useState(false);
	const [working, setWorking] = useState(false);
	const workingRef = useRef(false);
	const [activeField, setActiveField] = useState<RecipientField | null>(null);
	const [recipientInput, setRecipientInput] = useState<
		Record<RecipientField, string>
	>({ to: "", cc: "", bcc: "" });
	const saveTimer = useRef<number | null>(null);
	const discardingRef = useRef(false);

	const save = useMutation(
		trpc.google.saveDraft.mutationOptions({
			onError: (error) => toast.error(draftError(error)),
		}),
	);
	const publishDraft = useMutation(trpc.google.syncDraft.mutationOptions());
	const addAttachment = useMutation(
		trpc.google.addDraftAttachment.mutationOptions({
			onError: (error) => toast.error(draftError(error)),
		}),
	);
	const removeAttachment = useMutation(
		trpc.google.removeDraftAttachment.mutationOptions({
			onError: (error) => toast.error(draftError(error)),
		}),
	);
	const deleteDraft = useMutation(
		trpc.google.deleteDraft.mutationOptions({
			onError: (error) => {
				toast.error(draftError(error));
				if (error.data?.code === "CONFLICT") {
					saveSession.pause(error);
					setSaveFailure(draftError(error));
				}
			},
		}),
	);
	const send = useMutation(
		trpc.google.sendDraft.mutationOptions({
			onSettled: () => cache.mailDelivery(),
			onError: (error) => {
				toast.error(draftError(error));
				if (error.data?.code === "CONFLICT") {
					saveSession.pause(error);
					setSaveFailure(draftError(error));
				}
			},
		}),
	);
	const mailbox = useQuery({
		...trpc.google.zohoStatus.queryOptions(),
		select: (status) => ({ email: status.email, canSend: status.canSend }),
		refetchInterval: 30000,
	});
	const allowedMailboxes = useQuery({
		...trpc.access.mailboxes.queryOptions(),
		refetchInterval: 30000,
	});
	const accounts = useQuery({
		...trpc.mailAccounts.list.queryOptions(),
		refetchInterval: 30000,
	});
	const accountSender = useMutation(
		trpc.mailAccounts.selectSender.mutationOptions({
			onError: (error) => toast.error(error.message),
		}),
	);
	const selectedAccount = accounts.data?.items.find(
		(account) => account.id === senderAccountId,
	);
	const selectedAlias = selectedAccount?.aliases.find(
		(alias) => alias.id === senderAliasId && alias.verified,
	);
	const preferences = useQuery(
		trpc.mailSettings.preferences.queryOptions({
			mailboxAccountId: selectedAccount?.owned ? selectedAccount.id : undefined,
		}) as UseQueryOptions<{ effective: MailPreferences }>,
	);
	const mailPreferences =
		preferences.data?.effective ?? defaultMailPreferences();
	const collisionEmails = [
		...new Set(
			[...form.to, ...form.cc, ...form.bcc].map((entry) =>
				entry.email.toLowerCase(),
			),
		),
	];
	const collisions = useQuery({
		...trpc.google.mailCollisions.queryOptions({ emails: collisionEmails }),
		enabled: collisionEmails.length > 0 && collisionEmails.length <= 100,
		staleTime: 0,
		refetchOnMount: "always",
	});
	const capabilities = useQuery(
		trpc.mailAutomation.capabilities.queryOptions(),
	);
	const schedule = useMutation(
		trpc.mailAutomation.scheduleSend.mutationOptions({
			onError: (error) => toast.error(error.message),
		}),
	);
	const senderMutation = useMutation(
		trpc.access.chooseSender.mutationOptions({
			onError: (error) => toast.error(error.message),
		}),
	);
	const selectedMailbox = allowedMailboxes.data?.find((entry) =>
		senderOwnerId
			? entry.ownerId === senderOwnerId
			: entry.email === mailbox.data?.email,
	);
	const sendingMailbox = senderAccountId
		? {
				email: selectedAlias?.email ?? selectedAccount?.email ?? "",
				canSend:
					selectedAccount?.canSend === true &&
					(!senderAliasId || !!selectedAlias),
			}
		: selectedMailbox
			? { email: selectedMailbox.email, canSend: selectedMailbox.canSend }
			: senderOwnerId
				? { email: "", canSend: false }
				: mailbox.data;
	const canMarkPending = senderAccountId
		? selectedAccount?.owned === true
		: !senderOwnerId ||
			Boolean(selectedMailbox && selectedMailbox.email === mailbox.data?.email);
	const suggestionQuery = recipientInput[activeField ?? "to"];
	const suggestions = useQuery({
		...trpc.google.recipientSuggestions.queryOptions({
			q: suggestionQuery,
			limit: 8,
		}),
		enabled: activeField !== null && suggestionQuery.trim().length >= 2,
	});

	const [saveSession] = useState(() =>
		createDraftSaveSession<ComposeForm>(
			initial?.draftId
				? { id: initial.draftId, contentVersion: initial.contentVersion ?? "" }
				: null,
			async (next, identity) => {
				const saved = await save.mutateAsync({
					...(identity
						? {
								draftId: identity.id,
								expectedContentVersion: identity.contentVersion,
							}
						: {}),
					threadId: next.threadId,
					inReplyTo: next.inReplyTo,
					references: next.references,
					to: next.to,
					cc: next.cc,
					bcc: next.bcc,
					subject: next.subject,
					body: next.body,
					editorDocument: next.editorDocument,
					composeMode: next.composeMode,
					originMessageId: next.originMessageId,
					trackingRequested: next.trackingRequested,
					readReceiptRequested: next.readReceiptRequested,
					urgent: next.urgent,
					markPending: next.markPending,
					privateNote: next.privateNote,
				});
				draftIdRef.current = saved.id;
				setDraftId(saved.id);
				setSaveFailure(invalidEditor.current);
				if (formRef.current === next && !invalidEditor.current) setDirty(false);
				return saved;
			},
		),
	);

	async function saveNow(next = formRef.current): Promise<SavedDraft> {
		if (editorRef.current?.isComposing()) {
			const message = t("mail.finishComposition");
			toast.error(message);
			throw new Error(message);
		}
		try {
			if (invalidEditor.current) throw new Error(invalidEditor.current);
			editorRef.current?.document();
			return await saveSession.save(next);
		} catch (error) {
			setSaveFailure(draftError(error));
			throw error;
		}
	}

	function queueSave(next: ComposeForm, delay = 450) {
		if (discardingRef.current) return;
		if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
		saveTimer.current = window.setTimeout(() => {
			saveTimer.current = null;
			if (editorRef.current?.isComposing()) {
				queueSave(formRef.current);
				return;
			}
			void saveNow(next).catch(() => undefined);
		}, delay);
	}

	function updateForm(patch: Partial<ComposeForm>, internal = false) {
		if (workingRef.current && !internal) return;
		setDirty(true);
		const next = { ...formRef.current, ...patch };
		formRef.current = next;
		setForm(next);
		queueSave(next);
	}

	const runtime = useQuery(trpc.google.mailRuntime.queryOptions());
	const assistance = useMutation(trpc.google.assistMail.mutationOptions());
	const assistanceBase = useRef<string | null>(null);

	const recipientLimitMessage = localizeUiText(
		language,
		"收件人、抄送和密送合计最多 100 个地址。",
		"To, Cc, and Bcc can have up to 100 addresses combined.",
	);

	function countRecipients(
		fields: Pick<ComposeForm, RecipientField>,
		excludedInput?: RecipientField,
	) {
		return (["to", "cc", "bcc"] as const).reduce(
			(total, field) =>
				total +
				(field === excludedInput
					? fields[field]
					: mergeAddresses(
							fields[field],
							parseRecipientInput(recipientInput[field]).addresses,
						)
				).length,
			0,
		);
	}

	function applyRecipients(
		field: RecipientField,
		recipients: ComposeAddress[],
		keepInput = false,
	) {
		const excludedInput = keepInput ? undefined : field;
		const count = countRecipients(
			{ ...formRef.current, [field]: recipients },
			excludedInput,
		);
		if (
			count > 100 &&
			count > countRecipients(formRef.current, excludedInput)
		) {
			toast.error(recipientLimitMessage);
			return false;
		}
		updateForm({ [field]: recipients });
		return true;
	}

	function flushSave(forSending = false) {
		const pending = {
			to: parseRecipientInput(recipientInput.to),
			cc: parseRecipientInput(recipientInput.cc),
			bcc: parseRecipientInput(recipientInput.bcc),
		};
		if (Object.values(pending).some((result) => result.invalid.length)) {
			toast.error(t("mail.invalidAddress"));
			throw new Error(t("mail.invalidAddress"));
		}
		const next = {
			...formRef.current,
			to: mergeAddresses(formRef.current.to, pending.to.addresses),
			cc: mergeAddresses(formRef.current.cc, pending.cc.addresses),
			bcc: mergeAddresses(formRef.current.bcc, pending.bcc.addresses),
		};
		if (forSending && next.to.length + next.cc.length + next.bcc.length > 100) {
			toast.error(recipientLimitMessage);
			throw new Error(recipientLimitMessage);
		}
		formRef.current = next;
		setForm(next);
		setRecipientInput({ to: "", cc: "", bcc: "" });
		if (saveTimer.current !== null) {
			window.clearTimeout(saveTimer.current);
			saveTimer.current = null;
		}
		return saveNow();
	}

	async function saveAndSyncDraft() {
		if (!beginWork()) return;
		try {
			const saved = await flushSave();
			const { status } = await publishDraft
				.mutateAsync({
					draftId: saved.id,
					expectedContentVersion: saved.contentVersion,
					expectedAttachmentIds: attachments.map((file) => file.id),
				})
				.catch(() => ({ status: "failed" as const }));
			if (status === "synced")
				toast.success(
					localizeUiText(
						language,
						"草稿已保存并同步到 Zoho",
						"Draft saved and synced to Zoho",
					),
				);
			else if (status === "conflict")
				toast.warning(
					localizeUiText(
						language,
						"草稿已保存到 CRM。Zoho 草稿已有变更，请核对两个版本。",
						"Draft saved to CRM. The Zoho version changed. Review both versions.",
					),
				);
			else if (status === "failed")
				toast.warning(
					localizeUiText(
						language,
						"草稿已保存到 CRM，Zoho 同步未完成。再次存草稿可重试。",
						"Draft saved to CRM. Zoho sync did not finish. Save again to retry.",
					),
				);
			else
				toast.success(
					localizeUiText(language, "草稿已保存到 CRM", "Draft saved to CRM"),
				);
		} catch {
		} finally {
			endWork();
		}
	}

	useMountEffect(() => {
		if (autosaveOnOpen) queueSave(formRef.current, 120);
		return () => {
			if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
		};
	});

	useMountEffect(() => {
		const preventFileNavigation = (event: DragEvent) => {
			if (hasDraggedFiles(event.dataTransfer)) event.preventDefault();
		};
		window.addEventListener("dragover", preventFileNavigation);
		window.addEventListener("drop", preventFileNavigation);
		return () => {
			window.removeEventListener("dragover", preventFileNavigation);
			window.removeEventListener("drop", preventFileNavigation);
		};
	});

	useMountEffect(() => {
		if (!workspace && !inline) return;
		const guardLink = (event: MouseEvent) => {
			if (
				event.defaultPrevented ||
				event.button !== 0 ||
				event.metaKey ||
				event.ctrlKey ||
				event.shiftKey ||
				event.altKey
			)
				return;
			const link =
				event.target instanceof Element
					? event.target.closest<HTMLAnchorElement>("a[href]")
					: null;
			if (
				!link ||
				link.target === "_blank" ||
				link.hasAttribute("download") ||
				link.closest('[data-slot="mail-compose"], [role="dialog"]')
			)
				return;
			event.preventDefault();
			event.stopPropagation();
			const href = link.href;
			void navigation.current.close().then((closed) => {
				if (!closed) return;
				const target = new URL(href, window.location.href);
				if (target.origin === window.location.origin)
					router.push(target.pathname + target.search + target.hash);
				else window.location.assign(target.href);
			});
		};
		const guardUnload = (event: BeforeUnloadEvent) => {
			if (!navigation.current.pending) return;
			event.preventDefault();
			event.returnValue = "";
		};
		window.addEventListener("click", guardLink, true);
		window.addEventListener("beforeunload", guardUnload);
		return () => {
			window.removeEventListener("click", guardLink, true);
			window.removeEventListener("beforeunload", guardUnload);
		};
	});
	function addRecipients(field: RecipientField, raw: string) {
		const parsed = parseAddresses(raw);
		if (raw.trim() && parsed.length === 0) {
			toast.error(t("mail.invalidAddress"));
			return;
		}
		if (
			parsed.length &&
			!applyRecipients(field, mergeAddresses(formRef.current[field], parsed))
		)
			return;
		setRecipientInput((current) => ({ ...current, [field]: "" }));
	}

	function beginWork() {
		if (workingRef.current) return false;
		if (editorRef.current?.isComposing()) {
			toast.error(t("mail.finishComposition"));
			return false;
		}
		workingRef.current = true;
		editorRef.current?.setDisabled(true);
		setWorking(true);
		return true;
	}

	function endWork() {
		workingRef.current = false;
		editorRef.current?.setDisabled(false);
		setWorking(false);
	}

	async function uploadFiles(
		source: File[] | (() => Promise<File>),
		inline = false,
		dropPoint?: { left: number; top: number },
	): Promise<boolean> {
		if ((Array.isArray(source) && !source.length) || !beginWork()) return false;
		try {
			const files = Array.isArray(source) ? source : [await source()];
			let success = true;
			const accepted = files.filter((file) => {
				if (file.size > 0 && file.size <= MAX_MAIL_ATTACHMENT_BYTES) {
					if (!inline || inlineImageTypes.has(file.type)) return true;
					toast.error(t("mail.editor.unsupportedInlineImage"));
					success = false;
					return false;
				}
				toast.error(
					file.size === 0
						? t("mail.emptyAttachment")
						: t("mail.attachmentTooLarge"),
				);
				success = false;
				return false;
			});
			if (!accepted.length) return false;
			const draft = await flushSave();
			const insertedAssets = new Set(
				mailDocumentAssetIds(formRef.current.editorDocument),
			);
			for (const file of accepted) {
				const embed =
					inline || Boolean(dropPoint && inlineImageTypes.has(file.type));
				const attachment = await addAttachment.mutateAsync({
					draftId: draft.id,
					filename: file.name,
					mimeType: file.type || null,
					contentBase64: await fileToBase64(file),
					inline: embed,
				});
				setAttachments((current) =>
					current.some((item) => item.id === attachment.id)
						? current
						: [...current, attachment],
				);
				const assetId = attachment.contentId?.split("@")[0];
				if (
					embed &&
					assetId &&
					editorRef.current &&
					!insertedAssets.has(assetId)
				) {
					editorRef.current.image(assetId, file.name);
					const document = editorRef.current.document();
					insertedAssets.add(assetId);
					updateForm(
						{ editorDocument: document, body: mailDocumentText(document) },
						true,
					);
					await saveNow();
				}
			}
			return success;
		} catch (error) {
			if (!Array.isArray(source)) throw error;
			return false;
		} finally {
			endWork();
		}
	}

	async function removeFile(attachmentId: string) {
		if (!beginWork()) return;
		try {
			const draft = await flushSave();
			const attachment = attachments.find((item) => item.id === attachmentId);
			if (attachment?.contentId && editorRef.current) {
				editorRef.current.removeImage(attachment.contentId.split("@")[0] ?? "");
				const document = editorRef.current.document();
				updateForm(
					{ editorDocument: document, body: mailDocumentText(document) },
					true,
				);
				await saveNow();
			}
			await removeAttachment.mutateAsync({ draftId: draft.id, attachmentId });
			setAttachments((current) =>
				current.filter((item) => item.id !== attachmentId),
			);
		} catch {
		} finally {
			endWork();
		}
	}

	const libraryApply = useMutation(trpc.google.applyLibrary.mutationOptions());
	async function changeSender(value: string) {
		const accountChoice = accounts.data?.items
			.flatMap((account) => [
				{ key: account.id, accountId: account.id, aliasId: null },
				...account.aliases
					.filter((alias) => alias.verified)
					.map((alias) => ({
						key: `${account.id}:${alias.id}`,
						accountId: account.id,
						aliasId: alias.id,
					})),
			])
			.find((choice) => choice.key === value);
		if (accountChoice) {
			if (!beginWork()) return;
			try {
				const draft = await flushSave();
				const saved = await accountSender.mutateAsync({
					draftId: draft.id,
					accountId: accountChoice.accountId,
					aliasId: accountChoice.aliasId,
					contentVersion: draft.contentVersion,
				});
				saveSession.commit(draft, saved);
				setSenderOwnerId(saved.senderOwnerId);
				setSenderAccountId(saved.senderAccountId);
				setSenderAliasId(saved.senderAliasId);
				setReview(null);
			} finally {
				endWork();
			}
			return;
		}
		const owner =
			value === "own"
				? allowedMailboxes.data?.find(
						(entry) => entry.email === mailbox.data?.email,
					)?.ownerId
				: value;
		if (!owner || !beginWork()) return;
		try {
			const draft = await flushSave();
			const saved = await senderMutation.mutateAsync({
				draftId: draft.id,
				ownerId: owner,
				contentVersion: draft.contentVersion,
			});
			saveSession.commit(draft, saved);
			setSenderOwnerId(saved.senderOwnerId);
			setSenderAccountId(saved.senderAccountId);
			setSenderAliasId(saved.senderAliasId);
			setReview(null);
		} catch {
		} finally {
			endWork();
		}
	}
	async function applyStoredContent(application?: TemplateApplication) {
		if (!beginWork()) return;
		try {
			const draft = await flushSave();
			const saved = await libraryApply.mutateAsync({
				draftId: draft.id,
				expectedContentVersion: draft.contentVersion,
				...application,
			});
			saveSession.commit(draft, saved);
			const document = readMailDocument(saved.editorDocument);
			editorRef.current?.replace(document);
			const next = {
				...formRef.current,
				subject: saved.subject,
				body: saved.body,
				editorDocument: document,
			};
			formRef.current = next;
			setForm(next);
			setAttachments(saved.attachments);
			setDirty(false);
			setSaveFailure(null);
			await cache.drafts();
		} finally {
			endWork();
		}
	}
	async function generateAssistance(options: AssistOptions) {
		if (!beginWork())
			throw new Error("Please finish editing before generating.");
		try {
			const draft = await flushSave();
			const result = await assistance.mutateAsync({
				draftId: draft.id,
				expectedContentVersion: draft.contentVersion,
				...options,
			});
			assistanceBase.current = JSON.stringify(formRef.current);
			return result;
		} finally {
			endWork();
		}
	}
	async function applyAssistance(suggestion: MailSuggestion) {
		if (JSON.stringify(formRef.current) !== assistanceBase.current)
			throw new Error("The draft changed. Generate a new suggestion.");
		if (!beginWork()) throw new Error("Please finish editing before applying.");
		try {
			await flushSave();
			const document = applyMailSuggestion(
				formRef.current.editorDocument,
				suggestion.body,
			);
			editorRef.current?.replace(document);
			updateForm(
				{
					subject: suggestion.subject,
					editorDocument: document,
					body: mailDocumentText(document),
				},
				true,
			);
			await saveNow();
			assistanceBase.current = null;
		} finally {
			endWork();
		}
	}
	function appendSignature() {
		void applyStoredContent().catch((error) => toast.error(draftError(error)));
	}
	async function insertQuickText(text: string) {
		if (!beginWork())
			throw new Error(
				language !== "en"
					? localizeUiText(language, "请先完成当前操作")
					: "Finish the current operation first.",
			);
		try {
			await flushSave();
			if (!editorRef.current)
				throw new Error(
					language !== "en"
						? localizeUiText(language, "编辑器尚未就绪")
						: "The editor is not ready.",
				);
			editorRef.current.insert(plainMailDocument(text).content);
			const document = editorRef.current.document();
			updateForm(
				{ editorDocument: document, body: mailDocumentText(document) },
				true,
			);
			await saveNow();
		} finally {
			endWork();
		}
	}
	async function prepareBulk(): Promise<BulkDraftSnapshot> {
		if (
			!capabilities.data?.queueEnabled ||
			!sendingMailbox?.canSend ||
			!sendingMailbox.email ||
			!beginWork()
		)
			throw new Error(
				language !== "en"
					? localizeUiText(language, "当前无法创建群发")
					: "Bulk sending is unavailable.",
			);
		try {
			const draft = await flushSave();
			if (formRef.current.cc.length || formRef.current.bcc.length)
				throw new Error(
					language !== "en"
						? localizeUiText(language, "请清空抄送和密送，群发会逐封单独发送")
						: "Clear Cc and Bcc before creating separate bulk messages.",
				);
			return {
				draftId: draft.id,
				contentVersion: draft.contentVersion,
				attachmentIds: attachments.map((file) => file.id),
				expectedSender: sendingMailbox.email,
				subject: formRef.current.subject,
				body: formRef.current.body,
				editorDocument: formRef.current.editorDocument,
			};
		} finally {
			endWork();
		}
	}

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!sendingMailbox?.canSend || runtime.data?.sendingEnabled === false)
			return;
		if (!beginWork()) return;
		try {
			const draft = await flushSave(true);
			if (collisionEmails.length) await collisions.refetch();
			setSendImmediately(false);
			setReview({
				draft,
				sender: sendingMailbox?.email ?? "",
				form: { ...formRef.current },
				files: [...attachments],
			});
		} catch {
		} finally {
			endWork();
		}
	}

	async function confirmSend() {
		if (!sendingMailbox?.canSend || runtime.data?.sendingEnabled === false)
			return;
		if (capabilities.isPending || capabilities.isError) return;
		if (!review || !beginWork()) return;
		try {
			if (
				!capabilities.data?.queueEnabled &&
				(scheduledTime || mailPreferences.sendDelaySeconds) &&
				!sendImmediately
			)
				throw new Error(
					language !== "en"
						? localizeUiText(
								language,
								"发送队列未启用，请明确选择立即发送后再确认",
							)
						: "The send queue is unavailable. Select immediate sending before confirming.",
				);
			const sendAt = sendImmediately
				? null
				: scheduledTime
					? new Date(scheduledTime)
					: mailPreferences.sendDelaySeconds
						? new Date(Date.now() + mailPreferences.sendDelaySeconds * 1000)
						: null;
			if (sendAt) {
				if (
					!Number.isFinite(sendAt.getTime()) ||
					sendAt.getTime() <= Date.now()
				) {
					toast.error(
						language !== "en"
							? localizeUiText(language, "请选择未来的发送时间")
							: "Choose a future send time.",
					);
					return;
				}
				await schedule.mutateAsync({
					draftId: review.draft.id,
					contentVersion: review.draft.contentVersion,
					attachmentIds: review.files.map((file) => file.id),
					expectedSender: review.sender,
					scheduledAt: sendAt.toISOString(),
				});
				setReview(null);
				toast.success(
					language !== "en"
						? localizeUiText(language, "已加入发送队列，可在队列中取消")
						: "Queued. You can cancel it in the send queue.",
				);
				await cache.mailDelivery();
				await finishClose();
				return;
			}
			const sent = await send.mutateAsync({
				expectedSender: review.sender,
				draftId: review.draft.id,
				expectedContentVersion: review.draft.contentVersion,
				expectedAttachmentIds: review.files.map((file) => file.id),
			});
			setReview(null);
			toast.success(t("mail.sentSuccess"));
			onSent(sent.threadId);
			await finishClose();
		} catch {
		} finally {
			endWork();
		}
	}

	async function discard() {
		if (saveFailure || discardingRef.current || !beginWork()) return;
		discardingRef.current = true;
		setDiscarding(true);
		if (saveTimer.current !== null) {
			window.clearTimeout(saveTimer.current);
			saveTimer.current = null;
		}
		try {
			const draft = await flushSave();
			await deleteDraft.mutateAsync({
				draftId: draft.id,
				expectedContentVersion: draft.contentVersion,
				expectedAttachmentIds: attachments.map((item) => item.id),
			});
			await finishClose();
		} catch {
		} finally {
			discardingRef.current = false;
			setDiscarding(false);
			endWork();
		}
	}

	async function finishClose() {
		await cache.drafts();
		onOpenChange(false);
	}

	async function close() {
		if (discardingRef.current || !beginWork()) return false;
		try {
			if (
				autosaveOnOpen ||
				draftIdRef.current ||
				dirty ||
				Object.values(recipientInput).some((value) => value.trim())
			) {
				await flushSave();
			}
			await finishClose();
			return true;
		} catch {
			return false;
		} finally {
			endWork();
		}
	}

	async function copyLocalDraft() {
		const recovery = editorRef.current?.recovery();
		const text = JSON.stringify(
			{
				...formRef.current,
				editorDocument: recovery?.document ?? formRef.current.editorDocument,
				visibleBodyText: recovery?.text ?? formRef.current.body,
				pendingRecipients: recipientInput,
				attachments,
			},
			null,
			2,
		);
		try {
			await navigator.clipboard.writeText(text);
			setCopyFallback(null);
			toast.success(t("mail.localDraftCopied"));
		} catch {
			setCopyFallback(text);
			toast.error(t("mail.copyDraftFailed"));
		}
	}

	const sending = send.isPending || schedule.isPending;
	const recipientCount = countRecipients(form);
	const saving =
		save.isPending || addAttachment.isPending || removeAttachment.isPending;
	const complete =
		Boolean(sendingMailbox?.canSend) &&
		!capabilities.isPending &&
		!capabilities.isError &&
		runtime.data?.sendingEnabled !== false &&
		recipientCount <= 100 &&
		(recipientCount > 0 ||
			Object.values(recipientInput).some((value) => value.trim())) &&
		!sending &&
		!working &&
		!saveFailure;

	function recipientField(
		field: RecipientField,
		label: string,
		visible = true,
	) {
		if (!visible && !form[field].length && !recipientInput[field].trim())
			return null;
		const value = form[field];
		const input = recipientInput[field];
		const open = activeField === field && input.trim().length >= 2;
		return (
			<div
				data-slot="mail-compose-recipient"
				className="relative flex min-w-0 items-start gap-2 border-b px-5 py-2"
			>
				<span className="w-12 shrink-0 pt-1.5 text-xs text-muted-foreground">
					{label}
				</span>
				<div className="flex min-h-7 min-w-0 flex-1 flex-wrap items-center gap-1">
					{value.map((entry) => (
						<span
							key={entry.email}
							className="inline-flex max-w-full items-center gap-1 rounded-sm bg-muted px-1.5 py-0.5 text-xs"
						>
							<span className="max-w-48 truncate">
								{entry.name || entry.email}
							</span>
							<button
								type="button"
								onClick={() =>
									updateForm({
										[field]: value.filter((item) => item.email !== entry.email),
									})
								}
								className="text-muted-foreground hover:text-foreground"
								aria-label={t("mail.removeRecipient", { email: entry.email })}
							>
								<X className="size-3" />
							</button>
						</span>
					))}
					<input
						aria-label={
							field === "to" ? t("mail.to") : field === "cc" ? "Cc" : "Bcc"
						}
						value={input}
						onFocus={() => {
							setActiveField(field);
							setContactTarget(field);
						}}
						onChange={(event) =>
							setRecipientInput((current) => ({
								...current,
								[field]: event.target.value,
							}))
						}
						onBlur={() =>
							window.setTimeout(
								() =>
									setActiveField((current) =>
										current === field ? null : current,
									),
								120,
							)
						}
						onKeyDown={(event) => {
							if (event.nativeEvent.isComposing) return;
							if (
								event.key === "Enter" ||
								(event.key === "Tab" && input.trim()) ||
								event.key === ","
							) {
								if (event.key !== "Tab") event.preventDefault();
								addRecipients(field, input);
							}
							if (event.key === "Backspace" && !input && value.length)
								updateForm({ [field]: value.slice(0, -1) });
						}}
						onPaste={(event) => {
							const pasted = event.clipboardData.getData("text");
							if (/[;,\n]/.test(pasted)) {
								event.preventDefault();
								addRecipients(field, pasted);
							}
						}}
						placeholder={value.length ? "" : "name@example.com"}
						className="h-7 min-w-32 flex-1 bg-transparent px-0 text-xs outline-none placeholder:text-muted-foreground"
					/>
				</div>
				<Button
					type="button"
					variant="ghost"
					size="icon-sm"
					aria-label={`${localizeUiText(language, "选择联系人", "Choose contacts")} · ${label}`}
					onClick={() => {
						setContactTarget(field);
						setPickerTarget(field);
					}}
				>
					<PlusCircle />
				</Button>
				{field === "to" ? (
					<div data-slot="mail-compose-recipient-options">
						<Button
							type="button"
							size="xs"
							variant="ghost"
							aria-expanded={showCc}
							disabled={
								showCc &&
								(form.cc.length > 0 || recipientInput.cc.trim().length > 0)
							}
							onClick={() => setShowCc((value) => !value)}
						>
							{showCc
								? localizeUiText(language, "收起抄送", "Hide Cc")
								: localizeUiText(language, "抄送", "Cc")}
						</Button>
						<Button
							type="button"
							size="xs"
							variant="ghost"
							aria-expanded={showBcc}
							disabled={
								showBcc &&
								(form.bcc.length > 0 || recipientInput.bcc.trim().length > 0)
							}
							onClick={() => setShowBcc((value) => !value)}
						>
							{showBcc
								? localizeUiText(language, "收起密送", "Hide Bcc")
								: localizeUiText(language, "密送", "Bcc")}
						</Button>
					</div>
				) : null}
				{open ? (
					<div className="absolute top-full left-17 z-20 max-h-52 w-[min(28rem,calc(100%-4rem))] overflow-y-auto rounded-lg border bg-popover p-1 shadow-md">
						{suggestions.isPending ? (
							<div className="p-2">
								<Spinner className="size-3" />
							</div>
						) : null}
						{(suggestions.data ?? []).map((entry) => (
							<button
								key={entry.email}
								type="button"
								onMouseDown={(event) => event.preventDefault()}
								onClick={() => {
									addRecipients(field, `${entry.name ?? ""} <${entry.email}>`);
									setActiveField(null);
								}}
								className="flex w-full min-w-0 flex-col rounded-md px-2 py-1.5 text-left hover:bg-muted"
							>
								<span className="truncate text-xs font-medium">
									{entry.name || entry.email}
								</span>
								<span className="truncate text-[10px] text-muted-foreground">
									{entry.email}
								</span>
							</button>
						))}
						{!suggestions.isPending && suggestions.data?.length === 0 ? (
							<p className="px-2 py-3 text-xs text-muted-foreground">
								{t("mail.noRecipientMatches")}
							</p>
						) : null}
					</div>
				) : null}
			</div>
		);
	}

	navigation.current = {
		close,
		pending:
			dirty ||
			saving ||
			Boolean(saveFailure) ||
			Object.values(recipientInput).some((value) => value.trim().length > 0),
	};
	useImperativeHandle(ref, () => ({ close }));
	const ComposeRoot = inline || workspace ? InlineComposeRoot : Dialog;
	const ComposeContent = inline
		? InlineComposeContent
		: workspace
			? WorkspaceComposeContent
			: DialogContent;
	const ComposeTitle = inline || workspace ? "h3" : DialogTitle;
	const preview = previewOpen
		? renderMailDocument(
				form.editorDocument,
				attachments.flatMap((file) =>
					file.contentId
						? [
								{
									id: file.contentId.split("@")[0] ?? "",
									cid: file.contentId,
									mimeType: file.mimeType ?? "application/octet-stream",
								},
							]
						: [],
				),
			)
		: null;
	return (
		<ComposeRoot
			open
			onOpenChange={(open) => {
				if (!open) void close();
			}}
		>
			<ComposeContent
				data-slot="mail-compose"
				onDragOver={(event) => {
					if (
						!hasDraggedFiles(event.dataTransfer) ||
						!(event.target instanceof Element) ||
						!event.currentTarget.contains(event.target)
					)
						return;
					event.preventDefault();
					event.dataTransfer.dropEffect =
						working || sending || saveFailure ? "none" : "copy";
				}}
				onDropCapture={(event) => {
					if (
						!hasDraggedFiles(event.dataTransfer) ||
						!(event.target instanceof Element) ||
						!event.currentTarget.contains(event.target)
					)
						return;
					event.preventDefault();
					event.stopPropagation();
					if (
						workingRef.current ||
						sending ||
						saveFailure ||
						editorRef.current?.isComposing()
					)
						return;
					const files = Array.from(event.dataTransfer.files);
					const dropPoint =
						editorRef.current &&
						event.target.closest('[data-slot="mail-editor-document"]') &&
						files.some(
							(file) =>
								inlineImageTypes.has(file.type) &&
								file.size > 0 &&
								file.size <= MAX_MAIL_ATTACHMENT_BYTES,
						)
							? { left: event.clientX, top: event.clientY }
							: undefined;
					if (dropPoint)
						editorRef.current?.positionImageDrop(dropPoint.left, dropPoint.top);
					void uploadFiles(files, false, dropPoint);
				}}
				data-quick-compact={inline && !inlineDetails}
				data-editor-expanded={editorExpanded}
				data-contact-open={contactsOpen}
				contacts={
					workspace ? (
						<ComposeContactSidebar
							open={contactsOpen}
							onOpenChange={setContactsOpen}
							targetLabel={
								contactTarget === "to"
									? t("mail.to")
									: contactTarget === "cc"
										? localizeUiText(language, "抄送", "Cc")
										: localizeUiText(language, "密送", "Bcc")
							}
							selected={form[contactTarget]}
							disabled={sending || working || !!saveFailure}
							onPicker={() => setPickerTarget(contactTarget)}
							onAdd={(entry) => {
								if (workingRef.current || sending || saveFailure) return false;
								const recipients = uniqueMailRecipients([
									...formRef.current[contactTarget],
									entry,
								]);
								if (!applyRecipients(contactTarget, recipients, true))
									return false;
								if (contactTarget === "cc") setShowCc(true);
								if (contactTarget === "bcc") setShowBcc(true);
								return true;
							}}
						/>
					) : undefined
				}
				data-compose-layout={
					inline ? "inline" : workspace ? "workspace" : "modal"
				}
				aria-label={
					form.composeMode === "NEW"
						? t("mail.newMessage")
						: form.composeMode === "FORWARD"
							? t("mail.forwardMessage")
							: t("mail.reply")
				}
				className="mail-compose flex h-[92vh] w-full max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl"
				showCloseButton={false}
			>
				<DialogHeader
					data-slot="mail-compose-header"
					className="flex-row items-center justify-between border-b px-5 py-3"
				>
					<ComposeTitle className={inline ? "text-sm" : "sr-only"}>
						{form.subject.startsWith("Fwd:")
							? t("mail.forwardMessage")
							: form.subject.startsWith("Re:")
								? t("mail.reply")
								: t("mail.newMessage")}
					</ComposeTitle>
					{inline ? (
						<div data-slot="mail-quick-controls">
							<span title={form.to.map((entry) => entry.email).join(", ")}>
								{form.to.map((entry) => entry.name || entry.email).join(", ")}
							</span>
							{!inlineDetails &&
							form.editorDocument.content.some(
								(node) => node.type === "blockquote",
							) ? (
								<Button
									type="button"
									size="xs"
									variant="ghost"
									onClick={() => setInlineDetails(true)}
								>
									{localizeUiText(language, "显示引用", "Show quote")}
								</Button>
							) : null}
							<Button
								type="button"
								size="icon-sm"
								variant="ghost"
								aria-expanded={inlineDetails}
								aria-label={localizeUiText(
									language,
									"回复选项",
									"Reply options",
								)}
								title={localizeUiText(language, "回复选项", "Reply options")}
								onClick={() => setInlineDetails((value) => !value)}
							>
								<SlidersHorizontal />
							</Button>
							{onExpand ? (
								<Button
									type="button"
									size="icon-sm"
									variant="ghost"
									disabled={working || Boolean(saveFailure)}
									aria-label={localizeUiText(
										language,
										"切换到完整编辑",
										"Open full composer",
									)}
									title={localizeUiText(
										language,
										"切换到完整编辑",
										"Open full composer",
									)}
									onClick={async () => {
										if (!beginWork()) return;
										try {
											const draft = await flushSave();
											await onExpand(draft.id);
										} catch (error) {
											toast.error(draftError(error));
										} finally {
											endWork();
										}
									}}
								>
									<Maximize2 />
								</Button>
							) : null}
						</div>
					) : null}
					<div data-slot="mail-compose-primary-actions">
						<Button
							type="submit"
							form={composeFormId}
							disabled={!complete || sending}
						>
							{sending ? (
								<Spinner data-icon="inline-start" />
							) : (
								<Send data-icon="inline-start" />
							)}
							{t("mail.send")}
						</Button>
						<Button
							type="button"
							variant="outline"
							disabled={working || saving || Boolean(saveFailure)}
							onClick={() => void saveAndSyncDraft()}
						>
							{localizeUiText(language, "存草稿", "Save draft")}
						</Button>
						<Button
							type="button"
							variant="outline"
							disabled={working || Boolean(saveFailure)}
							onClick={async () => {
								if (!beginWork()) return;
								try {
									await flushSave();
									setPreviewOpen(true);
								} catch {
								} finally {
									endWork();
								}
							}}
						>
							{localizeUiText(language, "预览", "Preview")}
						</Button>
						<Button type="button" variant="outline" onClick={close}>
							{t("common.close")}
						</Button>
					</div>
					<div className="flex items-center gap-2 text-[10px] text-muted-foreground">
						{soleRecipient && recipientZone.data ? (
							<RecipientClock {...recipientZone.data} />
						) : null}
						{saving ? <Spinner className="size-3" /> : null}
						{saveFailure
							? t("mail.notSaved")
							: saving
								? t("mail.saving")
								: dirty
									? t("mail.unsavedChanges")
									: draftId
										? t("mail.saved")
										: ""}
					</div>
				</DialogHeader>
				{accounts.data?.items.length ? (
					<Field orientation="horizontal" className="mail-compose-sender">
						<FieldLabel>
							{language !== "en"
								? localizeUiText(language, "发件邮箱")
								: "Sending mailbox"}
						</FieldLabel>
						<Select
							value={
								senderAccountId
									? `${senderAccountId}${senderAliasId ? `:${senderAliasId}` : ""}`
									: ""
							}
							disabled={working || accountSender.isPending}
							onValueChange={(value) =>
								void changeSender(value).catch((error) =>
									toast.error(draftError(error)),
								)
							}
						>
							<SelectTrigger
								aria-label={
									language !== "en"
										? localizeUiText(language, "选择发件邮箱")
										: "Choose sending mailbox"
								}
							>
								<SelectValue placeholder={sendingMailbox?.email} />
							</SelectTrigger>
							<SelectContent>
								{accounts.data.items.flatMap((account) => [
									<SelectItem
										key={account.id}
										value={account.id}
										disabled={!account.canSend}
									>
										{account.label ? `${account.label} · ` : ""}
										{account.email}
										{!account.canSend
											? language !== "en"
												? localizeUiText(language, " · 仅查看")
												: " · Read only"
											: ""}
									</SelectItem>,
									...account.aliases
										.filter((alias) => alias.verified)
										.map((alias) => (
											<SelectItem
												key={alias.id}
												value={`${account.id}:${alias.id}`}
												disabled={!account.canSend}
											>
												{alias.displayName ? `${alias.displayName} · ` : ""}
												{alias.email}
											</SelectItem>
										)),
								])}
							</SelectContent>
						</Select>
					</Field>
				) : allowedMailboxes.data?.some(
						(entry) => entry.email !== mailbox.data?.email,
					) ? (
					<Field orientation="horizontal" className="mail-compose-sender">
						<FieldLabel>
							{language !== "en"
								? localizeUiText(language, "发件邮箱")
								: "Sending mailbox"}
						</FieldLabel>
						<Select
							value={senderOwnerId ?? "own"}
							disabled={working || senderMutation.isPending}
							onValueChange={(value) => void changeSender(value)}
						>
							<SelectTrigger
								aria-label={
									language !== "en"
										? localizeUiText(language, "选择发件邮箱")
										: "Choose sending mailbox"
								}
							>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{allowedMailboxes.data.map((entry) => (
									<SelectItem
										key={entry.ownerId}
										value={
											entry.email === mailbox.data?.email
												? "own"
												: entry.ownerId
										}
										disabled={!entry.canSend}
									>
										{entry.email}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</Field>
				) : null}
				{!mailbox.isPending &&
				(!sendingMailbox?.canSend || runtime.data?.sendingEnabled === false) ? (
					<Alert>
						<AlertDescription>
							{language !== "en"
								? localizeUiText(
										language,
										"当前邮箱或运行环境无法发信。你仍可编辑和保存草稿，请在设置中检查邮箱连接。",
									)
								: "Sending is unavailable for this mailbox or environment. You can still edit and save drafts; check the mailbox connection in Settings."}
						</AlertDescription>
					</Alert>
				) : null}
				{saveFailure ? (
					<Alert variant="destructive">
						<AlertDescription>
							<p>{t("mail.savePaused")}</p>
							<p>{saveFailure}</p>
							<Button type="button" variant="outline" onClick={copyLocalDraft}>
								{t("mail.copyLocalDraft")}
							</Button>
							<Button
								type="button"
								variant="outline"
								disabled={working || saving}
								onClick={() => {
									saveSession.retry();
									void flushSave().catch(() => undefined);
								}}
							>
								{t("mail.retrySave")}
							</Button>
							<Button
								type="button"
								variant="outline"
								disabled={working || saving}
								onClick={() => setAbandonConfirm(true)}
							>
								{t("mail.abandonLocal")}
							</Button>
						</AlertDescription>
					</Alert>
				) : null}
				{copyFallback ? (
					<Field>
						<FieldLabel htmlFor="mail-local-recovery">
							{t("mail.manualRecoveryCopy")}
						</FieldLabel>
						<Textarea
							id="mail-local-recovery"
							readOnly
							value={copyFallback}
							rows={4}
							onFocus={(event) => event.currentTarget.select()}
						/>
					</Field>
				) : null}
				<form
					id={composeFormId}
					className="flex min-h-0 flex-1 flex-col"
					onSubmit={submit}
				>
					<fieldset
						disabled={working}
						className="flex min-h-0 min-w-0 flex-1 flex-col"
					>
						<div
							data-slot="mail-compose-addresses"
							className="shrink-0 border-b"
						>
							{recipientField("to", t("mail.to"))}
							{recipientField(
								"cc",
								localizeUiText(language, "抄送", "Cc"),
								showCc,
							)}
							{recipientField(
								"bcc",
								localizeUiText(language, "密送", "Bcc"),
								showBcc,
							)}
							<p data-slot="mail-compose-recipient-count">
								{localizeUiText(
									language,
									{
										parts: ["收件人合计：", " 人"],
										values: [recipientCount],
									},
									`Recipients: ${recipientCount}`,
								)}
								{recipientCount > 100 ? (
									<span role="alert" className="ml-2 text-destructive">
										{recipientLimitMessage}
									</span>
								) : null}
							</p>
							<div
								data-slot="mail-compose-subject"
								className="flex items-center gap-2 border-b px-5 py-2"
							>
								<span className="w-12 shrink-0 text-xs text-muted-foreground">
									{t("mail.subject")}
								</span>
								<Input
									aria-label={t("mail.subject")}
									value={form.subject}
									onChange={(event) =>
										updateForm({ subject: event.target.value })
									}
									placeholder={t("mail.subject")}
									className="h-7 min-w-0 flex-1 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
								/>
								<MailComposeMaterials
									disabled={working || sending}
									subject={form.subject}
									onAttach={uploadFiles}
								/>
							</div>
						</div>
						<div
							data-slot="mail-compose-body"
							className="min-h-0 flex-1 overflow-y-auto"
						>
							{collisions.data?.matches.length ? (
								<Alert>
									<AlertDescription>
										{language !== "en"
											? localizeUiText(
													language,
													"撞单提醒：其他成员已经跟进以下客户。",
												)
											: "Other colleagues already follow these customers."}
										{collisions.data.matches.map((match) => (
											<p key={match.companyId}>
												{match.companyName} ·{" "}
												{match.followers.map((user) => user.name).join("、")}
											</p>
										))}
									</AlertDescription>
								</Alert>
							) : null}
							{collisions.isError ? (
								<Alert variant="destructive">
									<AlertDescription>
										{language !== "en"
											? localizeUiText(
													language,
													"暂时无法核对撞单，请刷新后重试。",
												)
											: "Collision checks are unavailable. Refresh to retry."}
									</AlertDescription>
								</Alert>
							) : null}
							<Suspense fallback={<Spinner />}>
								<MailEditor
									autofocus={inline ? "start" : false}
									ref={editorRef}
									initialContent={form.editorDocument}
									pasteFormat={mailPreferences.pasteFormat}
									spellCheck={mailPreferences.spellCheck}
									defaultFormatting={{
										fontFamily: mailPreferences.fontFamily,
										fontSize: mailPreferences.fontSize,
										color: mailPreferences.fontColor,
									}}
									disabled={working}
									imageUrl={(assetId) =>
										draftIdRef.current
											? `/api/mail/attachments/draft/${encodeURIComponent(draftIdRef.current)}/${encodeURIComponent(assetId)}`
											: "about:blank"
									}
									onChange={(document) =>
										updateForm({
											editorDocument: document,
											body: mailDocumentText(document),
										})
									}
									onNotice={() =>
										toast.warning(t("mail.editor.pasteSimplified"))
									}
									onInvalid={(error) => {
										invalidEditor.current = error;
										if (error) {
											setDirty(true);
											setSaveFailure(error);
										}
									}}
									onImage={() =>
										document.getElementById(inlineImageInputId)?.click()
									}
									onPasteImages={(files) => void uploadFiles(files, true)}
									labels={editorLabels}
									toolbarEnd={
										!inline ? (
											<Button
												type="button"
												size="icon-sm"
												variant="ghost"
												aria-pressed={editorExpanded}
												aria-label={
													editorExpanded
														? localizeUiText(
																language,
																"还原编辑区",
																"Restore editor",
															)
														: localizeUiText(
																language,
																"放大编辑区",
																"Expand editor",
															)
												}
												title={
													editorExpanded
														? localizeUiText(
																language,
																"还原编辑区",
																"Restore editor",
															)
														: localizeUiText(
																language,
																"放大编辑区",
																"Expand editor",
															)
												}
												onClick={() => setEditorExpanded((value) => !value)}
											>
												{editorExpanded ? <Minimize2 /> : <Maximize2 />}
											</Button>
										) : null
									}
								/>
							</Suspense>
						</div>
						{visibleAttachments.length ? (
							<div className="flex flex-wrap gap-2 border-t px-5 py-2">
								{visibleAttachments.map((attachment, index) => (
									<span
										key={attachment.id}
										className="inline-flex max-w-full items-center gap-1.5 rounded-md border bg-background px-2 py-1 text-xs"
									>
										<Paperclip className="size-3.5 shrink-0 text-muted-foreground" />
										{draftId ? (
											<AttachmentPreview
												filename={attachment.filename}
												mimeType={attachment.mimeType}
												url={draftAttachmentUrl(draftId, attachment.id)}
												items={attachmentPreviewItems}
												initialIndex={index}
												className="max-w-48"
											/>
										) : (
											<span className="max-w-48 truncate">
												{attachment.filename}
											</span>
										)}
										<span className="text-[10px] text-muted-foreground">
											{formatBytes(attachment.size)}
										</span>
										<button
											type="button"
											onClick={() => void removeFile(attachment.id)}
											className="text-muted-foreground hover:text-foreground"
											aria-label={t("mail.removeAttachment", {
												filename: attachment.filename,
											})}
										>
											<X className="size-3" />
										</button>
									</span>
								))}
							</div>
						) : null}
						<DialogFooter
							data-slot="mail-compose-footer"
							className="flex-wrap justify-between border-t px-5 py-3 sm:justify-between"
						>
							<div
								data-slot="mail-compose-tools"
								className="flex min-w-0 flex-wrap items-center gap-1"
							>
								<input
									id={inlineImageInputId}
									type="file"
									accept={MAIL_INLINE_IMAGE_TYPES.join(",")}
									className="sr-only"
									onChange={(event) => {
										void uploadFiles(
											Array.from(event.target.files ?? []),
											true,
										);
										event.currentTarget.value = "";
									}}
								/>
								<input
									id={attachmentInputId}
									type="file"
									className="sr-only"
									multiple
									onChange={(event) => {
										void uploadFiles(Array.from(event.target.files ?? []));
										event.currentTarget.value = "";
									}}
								/>
								<Button
									type="button"
									size="sm"
									variant="ghost"
									onClick={() =>
										document.getElementById(attachmentInputId)?.click()
									}
									title={t("mail.attachFiles")}
								>
									<FileUp data-icon="inline-start" /> {t("mail.attach")}
								</Button>
								<Button
									type="button"
									size="sm"
									variant="ghost"
									onClick={() =>
										document.getElementById(inlineImageInputId)?.click()
									}
									title={editorLabels.image}
								>
									<ImagePlus data-icon="inline-start" />
									{localizeUiText(language, "图片", "Image")}
								</Button>
								<Button
									type="button"
									size="sm"
									variant="outline"
									onClick={() => setLibraryOpen(true)}
								>
									{t("mail.library")}
								</Button>{" "}
								<QuickTextPicker
									mailboxAccountId={
										selectedAccount?.owned ? selectedAccount.id : undefined
									}
									disabled={working || sending}
									onInsert={insertQuickText}
								/>
								<MailComposeMaterials
									disabled={working || sending}
									onAttach={uploadFiles}
									onInsert={insertQuickText}
								/>
								<MailBulkDialog
									key={mailPreferences.bulkIntervalSeconds}
									disabled={
										working ||
										sending ||
										!capabilities.data?.queueEnabled ||
										!sendingMailbox?.canSend ||
										runtime.data?.sendingEnabled === false
									}
									defaultInterval={mailPreferences.bulkIntervalSeconds}
									prepare={prepareBulk}
									onQueued={finishClose}
								/>
							</div>
							<div
								data-slot="mail-compose-secondary-actions"
								className="flex items-center gap-1"
							>
								<span
									className="text-xs text-muted-foreground"
									data-slot="mail-compose-size"
								>
									{t("mail.estimatedMessageSize", {
										size: formatBytes(
											new TextEncoder().encode(form.subject + form.body)
												.byteLength +
												attachments.reduce(
													(total, attachment) => total + attachment.size,
													0,
												),
										),
									})}
								</span>
								<Button
									type="button"
									variant="ghost"
									size="sm"
									onClick={discard}
									disabled={
										discarding || deleteDraft.isPending || Boolean(saveFailure)
									}
								>
									<Trash2 data-icon="inline-start" /> {t("mail.discard")}
								</Button>
								{inline ? (
									<>
										<Button
											type="button"
											variant="outline"
											size="sm"
											onClick={close}
										>
											{t("common.close")}
										</Button>
										<Button type="submit" disabled={!complete || sending}>
											{sending ? (
												<Spinner data-icon="inline-start" />
											) : (
												<Send data-icon="inline-start" />
											)}{" "}
											{t("mail.send")}
										</Button>
									</>
								) : null}
							</div>
							<div data-slot="mail-compose-options">
								<Button
									type="button"
									variant="ghost"
									size="sm"
									aria-expanded={scheduleOpen}
									disabled={working || !capabilities.data?.queueEnabled}
									onClick={() => setScheduleOpen((open) => !open)}
								>
									{localizeUiText(language, "定时发送", "Schedule send")}
									{scheduledTime ? ` · ${scheduledTime.replace("T", " ")}` : ""}
								</Button>
								{scheduleOpen ? (
									<Field
										orientation="horizontal"
										className="mail-compose-option"
									>
										<FieldLabel htmlFor={`${optionsId}-schedule`}>
											{localizeUiText(language, "发送时间", "Send time")}
										</FieldLabel>
										<Input
											id={`${optionsId}-schedule`}
											type="datetime-local"
											value={scheduledTime}
											disabled={working || !capabilities.data?.queueEnabled}
											onChange={(event) => setScheduledTime(event.target.value)}
										/>
									</Field>
								) : null}
								{(
									[
										["urgent", "紧急", "Urgent"],
										["markPending", "标记为待处理", "Mark as pending"],
									] as const
								).map(([key, label, english]) => (
									<Field
										key={key}
										orientation="horizontal"
										className="mail-compose-option"
									>
										<FieldLabel htmlFor={`${optionsId}-${key}`}>
											{localizeUiText(language, label, english)}
										</FieldLabel>
										<Checkbox
											id={`${optionsId}-${key}`}
											checked={
												form[key] && (key !== "markPending" || canMarkPending)
											}
											disabled={
												working || (key === "markPending" && !canMarkPending)
											}
											onCheckedChange={(checked) =>
												updateForm({ [key]: checked === true })
											}
										/>
									</Field>
								))}
								<Button
									type="button"
									variant="ghost"
									size="sm"
									aria-expanded={noteOpen}
									disabled={working}
									onClick={() => setNoteOpen((open) => !open)}
								>
									{localizeUiText(language, "设置备注", "Set private note")}
									{form.privateNote?.trim() ? " ✓" : ""}
								</Button>
								{noteOpen ? (
									<Field className="mail-compose-option">
										<FieldLabel htmlFor={`${optionsId}-note`}>
											{localizeUiText(
												language,
												"仅自己可见的邮件备注",
												"Private mail note",
											)}
										</FieldLabel>
										<Textarea
											id={`${optionsId}-note`}
											value={form.privateNote ?? ""}
											maxLength={4000}
											disabled={working}
											onChange={(event) =>
												updateForm({ privateNote: event.target.value })
											}
										/>
									</Field>
								) : null}
								{capabilities.data?.tracking ? (
									<Field
										orientation="horizontal"
										className="mail-compose-option"
									>
										<FieldLabel htmlFor="mail-track-open">
											{language !== "en"
												? localizeUiText(language, "追踪图片加载")
												: "Track image loads"}
										</FieldLabel>
										<Checkbox
											id="mail-track-open"
											checked={form.trackingRequested}
											disabled={working}
											onCheckedChange={(checked) =>
												updateForm({ trackingRequested: checked === true })
											}
										/>
									</Field>
								) : null}
								<Field orientation="horizontal" className="mail-compose-option">
									<FieldLabel htmlFor="mail-read-receipt">
										{language !== "en"
											? localizeUiText(language, "请求阅读回执")
											: "Request read receipt"}
									</FieldLabel>
									<Checkbox
										id="mail-read-receipt"
										checked={form.readReceiptRequested}
										disabled={working}
										onCheckedChange={(checked) =>
											updateForm({ readReceiptRequested: checked === true })
										}
									/>
									<FieldDescription className="sr-only">
										{language !== "en"
											? localizeUiText(
													language,
													"收件方可以不回应；与图片追踪独立。",
												)
											: "Recipients may decline. Independent of image tracking."}
									</FieldDescription>
								</Field>
								{mailPreferences.showAiEntry &&
								runtime.data?.aiAvailable === true ? (
									<MailAssistDialog
										available={
											mailPreferences.showAiEntry &&
											runtime.data?.aiAvailable === true
										}
										disabled={working || sending}
										onGenerate={generateAssistance}
										onApply={applyAssistance}
									/>
								) : null}
								<Button
									type="button"
									size="sm"
									variant="ghost"
									onClick={appendSignature}
									disabled={!sendingMailbox?.email}
								>
									<Signature data-icon="inline-start" /> {t("mail.signature")}
								</Button>
							</div>
						</DialogFooter>
					</fieldset>
				</form>
				{pickerTarget ? (
					<ComposeContactPicker
						key={pickerTarget}
						targetLabel={
							pickerTarget === "to"
								? t("mail.to")
								: pickerTarget === "cc"
									? localizeUiText(language, "抄送", "Cc")
									: localizeUiText(language, "密送", "Bcc")
						}
						initial={form[pickerTarget]}
						recipientLimit={Math.max(
							0,
							100 -
								countRecipients({ ...form, [pickerTarget]: [] }, pickerTarget),
						)}
						disabled={sending || working || !!saveFailure}
						onClose={() => setPickerTarget(null)}
						onApply={(entries) => {
							if (workingRef.current || sending || saveFailure) return false;
							const result = applyContactSelection(
								entries,
								recipientInput[pickerTarget],
							);
							if (!result.ok) {
								toast.error(
									result.reason === "invalid"
										? t("mail.invalidAddress")
										: localizeUiText(
												language,
												"收件人、抄送和密送合计最多 100 个地址",
												"To, Cc, and Bcc can have up to 100 addresses combined",
											),
								);
								return false;
							}
							if (!applyRecipients(pickerTarget, result.recipients))
								return false;
							setRecipientInput((current) => ({
								...current,
								[pickerTarget]: "",
							}));
							if (pickerTarget === "cc") setShowCc(true);
							if (pickerTarget === "bcc") setShowBcc(true);
							return true;
						}}
					/>
				) : null}
				<Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
					<DialogContent size="wide" scrollable>
						<DialogHeader>
							<DialogTitle>
								{localizeUiText(language, "邮件预览", "Message preview")}
							</DialogTitle>
						</DialogHeader>
						<p className="break-words font-semibold">
							{form.subject || t("mail.noSubject")}
						</p>
						{preview ? (
							<ThreadMessage
								from={sendingMailbox?.email ?? ""}
								fromEmail={sendingMailbox?.email ?? ""}
								sentAt=""
								direction="OUTBOUND"
								body={preview.text}
								html={preview.html}
								recipientLabel={t("mail.to")}
								recipientSummary={[
									...form.to.map(previewAddress),
									...form.cc.map((entry) => `Cc: ${previewAddress(entry)}`),
									...form.bcc.map((entry) => `Bcc: ${previewAddress(entry)}`),
								].join(", ")}
								attachments={attachments.map((file) => ({
									...file,
									id: file.contentId?.split("@")[0] ?? file.id,
								}))}
								inlineAttachmentUrl={(id) =>
									draftIdRef.current
										? "/api/mail/attachments/draft/" +
											encodeURIComponent(draftIdRef.current) +
											"/" +
											encodeURIComponent(id)
										: "about:blank"
								}
							/>
						) : null}
					</DialogContent>
				</Dialog>
				<MailLibraryDialog
					open={libraryOpen}
					onOpenChange={setLibraryOpen}
					onApply={applyStoredContent}
				/>
				<AlertDialog
					open={!!review}
					onOpenChange={(next) => {
						if (!next && !working) setReview(null);
					}}
				>
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>{t("mail.reviewSend")}</AlertDialogTitle>
							<AlertDialogDescription>
								{t("mail.reviewSendDescription")}
							</AlertDialogDescription>
						</AlertDialogHeader>
						{review ? (
							<FieldGroup>
								<Field>
									<p>
										{sendImmediately
											? language !== "en"
												? localizeUiText(
														language,
														"本次邮件将在确认后立即发送。",
													)
												: "This message will be sent immediately after confirmation."
											: !capabilities.data?.queueEnabled
												? language !== "en"
													? localizeUiText(
															language,
															"发送队列未启用，当前仅支持立即发送。",
														)
													: "The send queue is unavailable. Immediate sending is available."
												: scheduledTime
													? language !== "en"
														? localizeUiText(language, {
																parts: ["定时发送：", "（浏览器时区）"],
																values: [scheduledTime.replace("T", " ")],
															})
														: `Scheduled for ${scheduledTime.replace("T", " ")} (browser time zone).`
													: mailPreferences.sendDelaySeconds
														? language !== "en"
															? localizeUiText(language, {
																	parts: ["确认后延迟 ", " 秒发送"],
																	values: [mailPreferences.sendDelaySeconds],
																})
															: `Send ${mailPreferences.sendDelaySeconds} seconds after confirmation.`
														: language !== "en"
															? localizeUiText(language, "确认后立即发送。")
															: "Send immediately after confirmation."}
									</p>
									{scheduledTime || mailPreferences.sendDelaySeconds ? (
										<Field>
											<FieldLabel htmlFor={`${optionsId}-send-immediately`}>
												{language !== "en"
													? localizeUiText(language, "本次立即发送")
													: "Send this message immediately"}
											</FieldLabel>
											<Checkbox
												id={`${optionsId}-send-immediately`}
												checked={sendImmediately}
												disabled={working}
												onCheckedChange={(value) =>
													setSendImmediately(value === true)
												}
											/>
										</Field>
									) : null}
								</Field>
								{review.form.urgent ? (
									<p>
										{localizeUiText(language, "紧急邮件", "Urgent message")}
									</p>
								) : null}
								{review.form.markPending && canMarkPending ? (
									<p>
										{localizeUiText(
											language,
											"发送后标记为待处理",
											"Mark as pending after sending",
										)}
									</p>
								) : null}
								{review.form.privateNote?.trim() ? (
									<Field>
										<FieldLabel>
											{localizeUiText(language, "个人备注", "Private note")}
										</FieldLabel>
										<p className="break-words whitespace-pre-wrap">
											{review.form.privateNote}
										</p>
									</Field>
								) : null}
								{review.form.trackingRequested ? (
									<p>
										{capabilities.data?.tracking === true
											? language !== "en"
												? localizeUiText(
														language,
														"将记录追踪图片加载事件；图片代理或屏蔽可能影响结果。",
													)
												: "Tracking image loads is enabled; proxies and image blocking can affect results."
											: capabilities.data?.tracking === false
												? language !== "en"
													? localizeUiText(
															language,
															"追踪功能当前不可用，本次发送不会记录图片加载。",
														)
													: "Tracking is currently unavailable. Image loads will not be recorded."
												: language !== "en"
													? localizeUiText(
															language,
															"暂时无法确认追踪功能是否可用，请刷新后核对。",
														)
													: "Tracking availability could not be confirmed. Refresh to check it."}
									</p>
								) : null}
								<Field>
									<FieldLabel>{t("mail.from")}</FieldLabel>
									<span>{review.sender}</span>
								</Field>
								{(["to", "cc", "bcc"] as const).map((field) => (
									<Field key={field}>
										<FieldLabel>{field.toUpperCase()}</FieldLabel>
										<span className="break-all">
											{review.form[field]
												.map((address) =>
													address.name
														? `${address.name} <${address.email}>`
														: address.email,
												)
												.join(", ") || "—"}
										</span>
									</Field>
								))}
								<Field>
									<FieldLabel>{t("mail.subject")}</FieldLabel>
									<span>{review.form.subject || t("mail.emptySubject")}</span>
								</Field>
								<Field>
									<FieldLabel>{t("mail.attachments")}</FieldLabel>
									{mailPreferences.attachmentReminder &&
									!review.files.length &&
									/(?:附件|附上|attachment|attached|enclosed)/i.test(
										`${review.form.subject} ${mailDocumentText(review.form.editorDocument)}`,
									) ? (
										<Alert>
											<AlertDescription>
												{language !== "en"
													? localizeUiText(
															language,
															"正文提到了附件，但尚未添加附件。请确认是否需要补充。",
														)
													: "This message mentions an attachment but none is attached. Check before sending."}
											</AlertDescription>
										</Alert>
									) : null}
									{review.files.map((file) => (
										<span key={file.id}>
											{file.filename} ({formatBytes(file.size)})
										</span>
									))}
								</Field>
								{!mailDocumentText({
									type: "doc",
									content: review.form.editorDocument.content.filter(
										(node) =>
											node.type !== "signature" && node.type !== "blockquote",
									),
								}).trim() ? (
									<Alert>
										<AlertDescription>
											{t("mail.emptyNewBody")}
										</AlertDescription>
									</Alert>
								) : null}
							</FieldGroup>
						) : null}
						<AlertDialogFooter>
							<AlertDialogCancel disabled={working}>
								{t("common.cancel")}
							</AlertDialogCancel>
							<Button
								disabled={
									working ||
									capabilities.isPending ||
									capabilities.isError ||
									(!capabilities.data?.queueEnabled &&
										!!(scheduledTime || mailPreferences.sendDelaySeconds) &&
										!sendImmediately)
								}
								onClick={() => void confirmSend()}
							>
								{working ? <Spinner /> : null}
								{t("mail.send")}
							</Button>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
				<AlertDialog open={abandonConfirm} onOpenChange={setAbandonConfirm}>
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>{t("mail.abandonLocal")}</AlertDialogTitle>
							<AlertDialogDescription>
								{t("mail.abandonLocalDescription")}
							</AlertDialogDescription>
						</AlertDialogHeader>
						<AlertDialogFooter>
							<AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
							<AlertDialogAction
								onClick={() => {
									discardingRef.current = true;
									if (saveTimer.current !== null)
										window.clearTimeout(saveTimer.current);
									void saveSession.settled().then(finishClose);
								}}
							>
								{t("mail.abandonLocal")}
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			</ComposeContent>
		</ComposeRoot>
	);
}

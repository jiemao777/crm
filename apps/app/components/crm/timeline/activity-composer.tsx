"use client";

import At from "@carbon/icons-react/es/At";

import Attachment from "@carbon/icons-react/es/Attachment";
import Calendar from "@carbon/icons-react/es/Calendar";
import ChevronDown from "@carbon/icons-react/es/ChevronDown";
import ImageIcon from "@carbon/icons-react/es/Image";
import Maximize from "@carbon/icons-react/es/Maximize";
import {
	insertMailQuickText,
	type MailDocument,
	mailDocumentText,
	plainMailDocument,
} from "@crm/db/mail-content";
import { Button } from "@crm/ui/components/button";
import { Calendar as DayPicker } from "@crm/ui/components/calendar";
import { Checkbox } from "@crm/ui/components/checkbox";
import { Field, FieldGroup, FieldLabel } from "@crm/ui/components/field";
import { Icon } from "@crm/ui/components/icon";
import { Input } from "@crm/ui/components/input";
import {
	MailEditor,
	type MailEditorHandle,
} from "@crm/ui/components/mail-editor";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@crm/ui/components/popover";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Spinner } from "@crm/ui/components/spinner";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { customerDocumentUploadReceipt } from "@/lib/customer-document-upload-receipt";
import { mergeTemplateDraft } from "@/lib/followup-template";
import { type TranslationKey, useLanguage } from "@/lib/i18n";
import { useMailEditorLabels } from "@/lib/mail-editor-labels";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import { FollowupTemplatePicker } from "./followup-template-picker";
import type { TimelineAnchor } from "./timeline";

function localDate(value: Date) {
	return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

const TYPES = ["NOTE", "CALL", "EMAIL", "MEETING", "TASK"] as const;

type ComposableType = (typeof TYPES)[number];

const TYPE_LABELS: Record<ComposableType, { zh: string; en: string }> = {
	NOTE: { zh: "快速记录", en: "Quick note" },
	CALL: { zh: "电话", en: "Call" },
	EMAIL: { zh: "邮件", en: "Email" },
	MEETING: { zh: "会议", en: "Meeting" },
	TASK: { zh: "任务", en: "Task" },
};

const PLACEHOLDER: Record<ComposableType, TranslationKey> = {
	NOTE: "timeline.placeholder.note",
	CALL: "timeline.placeholder.call",
	EMAIL: "timeline.placeholder.email",
	MEETING: "timeline.placeholder.meeting",
	TASK: "timeline.placeholder.task",
};

type AttachmentDraft = {
	documentId: string;
	assetId?: string;
	inline: boolean;
	name: string;
};

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];

export function ActivityComposer({ anchor }: { anchor: TimelineAnchor }) {
	const access = useAccess();
	const { language, locale, t } = useLanguage();
	const editorLabels = useMailEditorLabels();
	const dueFormat = new Intl.DateTimeFormat(locale, {
		month: "short",
		day: "numeric",
	});
	const trpc = useTRPC();
	const cache = useCrmCache();
	const companyId = "companyId" in anchor ? anchor.companyId : undefined;
	const rich = Boolean(companyId);

	const [type, setType] = useState<ComposableType>("NOTE");
	const [expanded, setExpanded] = useState(false);
	const [draft, setDraft] = useState("");
	const [document, setDocument] = useState<MailDocument>(() =>
		plainMailDocument(""),
	);
	const [editorKey, setEditorKey] = useState(0);
	const [body, setBody] = useState("");
	const [attachments, setAttachments] = useState<AttachmentDraft[]>([]);
	const [contactId, setContactId] = useState<string | undefined>(undefined);
	const [quickOpen, setQuickOpen] = useState(false);
	const [snippetDraft, setSnippetDraft] = useState("");
	const [nextDate, setNextDate] = useState<Date | undefined>(undefined);
	const [nextAllDay, setNextAllDay] = useState(true);
	const [nextTime, setNextTime] = useState("");
	const [emailPickerOpen, setEmailPickerOpen] = useState(false);
	const [linkedEmails, setLinkedEmails] = useState<
		{ id: string; subject: string; sentAt: string | null; direction: string }[]
	>([]);
	const [scheduleRetry, setScheduleRetry] = useState<{
		requestId: string;
		input: Record<string, unknown>;
	} | null>(null);
	const [dueAt, setDueAt] = useState<Date | undefined>(undefined);
	const [mentions, setMentions] = useState<string[]>([]);
	const [editorError, setEditorError] = useState<string | null>(null);
	const [working, setWorking] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const id = useId();
	const editor = useRef<MailEditorHandle>(null);
	const filePicker = useRef<HTMLInputElement>(null);
	const imagePicker = useRef<HTMLInputElement>(null);

	const canCreate = access.can("followup", "create");
	const members = useQuery({
		...trpc.users.list.queryOptions(),
		enabled: canCreate,
	});
	const contacts = useQuery({
		...trpc.contacts.list.queryOptions({
			company: companyId ?? "all",
			pageSize: 100,
		}),
		enabled: expanded && rich,
	});
	const snippets = useQuery({
		...trpc.companies.followUpSnippets.queryOptions(),
		enabled: expanded && canCreate,
	});
	const saveSnippets = useMutation(
		trpc.companies.saveFollowUpSnippets.mutationOptions(),
	);
	const createSchedule = useMutation(
		trpc.companies.createSchedule.mutationOptions(),
	);
	const mailTrail = useQuery({
		...trpc.customerMailTrail.list.queryOptions({
			companyId: companyId ?? "",
			page: 1,
			pageSize: 30,
		}),
		enabled: expanded && rich && emailPickerOpen && Boolean(companyId),
	});

	const isTask = type === "TASK";
	const text = rich ? body.trim() : draft.trim();
	const selectedContact = contacts.data?.rows.find(
		(contact) => contact.id === contactId,
	);
	const contactName = selectedContact
		? [selectedContact.firstName, selectedContact.lastName]
				.filter(Boolean)
				.join(" ") ||
			selectedContact.nickname ||
			selectedContact.email
		: undefined;

	const reset = () => {
		setDraft("");
		setDocument(plainMailDocument(""));
		setEditorKey((value) => value + 1);
		setBody("");
		setAttachments([]);
		setContactId(undefined);
		setQuickOpen(false);
		setSnippetDraft("");
		setLinkedEmails([]);
		setEmailPickerOpen(false);
		setNextDate(undefined);
		setNextAllDay(true);
		setNextTime("");
		setDueAt(undefined);
		setMentions([]);
		setEditorError(null);
		setError(null);
		setExpanded(false);
	};

	const create = useMutation(
		trpc.activities.create.mutationOptions({
			onSuccess: async (data) => {
				await cache.activity();
				const followUp = data.nextFollowUp;
				if (followUp && followUp.created === false && "input" in followUp) {
					setScheduleRetry({
						requestId: followUp.requestId,
						input: followUp.input,
					});
					toast.error(
						localizeUiText(
							language,
							"跟进已保存，但下次跟进日程未创建，请重试",
							"Follow-up saved, but the next follow-up schedule was not created",
						),
					);
				} else {
					setScheduleRetry(null);
				}
				reset();
			},
			onError: (failure) => {
				setError(failure.message);
				toast.error(failure.message);
			},
		}),
	);

	function insertTemplate(value: string) {
		if (rich && editor.current && !isTask) {
			const next = insertMailQuickText(editor.current.document(), value);
			editor.current.replace(next);
			setDocument(next);
			setBody(mailDocumentText(next));
			return;
		}
		setDraft((previous) => mergeTemplateDraft(previous, value));
	}

	async function uploadFile(file: File, inline: boolean) {
		if (!companyId || working) return;
		setWorking(true);
		setError(null);
		try {
			if (inline && !IMAGE_TYPES.includes(file.type))
				throw new Error(
					localizeUiText(
						language,
						"请选择PNG、JPEG、WebP或GIF图片",
						"Choose a PNG, JPEG, WebP, or GIF image",
					),
				);
			const data = new FormData();
			data.append("file", file);
			const response = await fetch(
				`/api/customer-documents/private/${encodeURIComponent(companyId)}`,
				{
					method: "POST",
					credentials: "same-origin",
					body: data,
					headers: { "x-customer-upload-request": crypto.randomUUID() },
				},
			);
			if (!response.ok)
				throw new Error(
					localizeUiText(
						language,
						"附件上传失败，请检查客户文档",
						"Attachment upload failed; check customer documents",
					),
				);
			const receipt = customerDocumentUploadReceipt(
				await response.json(),
				[file.name],
				false,
			)?.[0];
			if (!receipt)
				throw new Error(
					localizeUiText(
						language,
						"附件上传结果未确认",
						"Attachment upload result was not confirmed",
					),
				);
			setAttachments((current) => [
				...current,
				{
					documentId: receipt.id,
					assetId: receipt.id,
					inline,
					name: receipt.name,
				},
			]);
			if (inline) editor.current?.image(receipt.id, file.name);
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
		} finally {
			setWorking(false);
		}
	}

	function removeAttachment(attachment: AttachmentDraft) {
		setAttachments((current) =>
			current.filter((entry) => entry.documentId !== attachment.documentId),
		);
		if (attachment.inline)
			editor.current?.removeImage(attachment.assetId ?? attachment.documentId);
	}

	function submit() {
		if (!canCreate || text === "" || create.isPending || working) return;
		create.mutate({
			...anchor,
			...(contactId ? { contactId } : {}),
			type,
			subject: isTask ? text : undefined,
			body: isTask ? undefined : text,
			dueAt: isTask ? (dueAt?.toISOString() ?? null) : undefined,
			...(mentions.length ? { mentionUserIds: mentions } : {}),
			...(linkedEmails.length
				? { emailMessageIds: linkedEmails.map((email) => email.id) }
				: {}),
			...(!isTask && nextDate
				? {
						nextFollowUp: {
							date: localDate(nextDate),
							...(nextAllDay || !nextTime
								? {}
								: {
										startsAt: new Date(
											`${localDate(nextDate)}T${nextTime}:00`,
										).toISOString(),
										endsAt: new Date(
											new Date(
												`${localDate(nextDate)}T${nextTime}:00`,
											).getTime() + 1800000,
										).toISOString(),
									}),
							timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
						},
					}
				: {}),
			...(rich && !isTask
				? {
						document,
						attachments: attachments.map(({ name: _name, ...entry }) => entry),
					}
				: {}),
		});
	}

	const header = (
		<div className="flex min-h-[22px] items-center justify-between gap-3">
			<p className="truncate text-base font-semibold text-foreground">
				{localizeUiText(language, "写跟进", "Record follow-up")}
			</p>
			<div className="flex items-center gap-2">
				<Popover open={quickOpen} onOpenChange={setQuickOpen}>
					<PopoverTrigger asChild>
						<Button
							type="button"
							variant="ghost"
							size="sm"
							disabled={!canCreate}
						>
							{localizeUiText(language, "快捷文本", "Quick text")}
							<Icon icon={ChevronDown} data-icon="inline-end" />
						</Button>
					</PopoverTrigger>
					<PopoverContent size="fit" align="end">
						<section
							className="flex max-h-80 w-72 flex-col gap-2 overflow-y-auto"
							data-slot="followup-quick-text"
							aria-label={localizeUiText(language, "快捷文本", "Quick text")}
						>
							{snippets.isPending ? (
								<span className="flex items-center gap-2 text-muted-foreground">
									<Spinner />{" "}
									{localizeUiText(language, "正在读取…", "Loading…")}
								</span>
							) : null}
							{snippets.data?.length ? (
								snippets.data.map((snippet) => (
									<button
										key={snippet}
										type="button"
										className="rounded px-2 py-1 text-left text-sm hover:bg-muted"
										onClick={() => {
											insertTemplate(snippet);
											setQuickOpen(false);
										}}
									>
										<span className="line-clamp-2">{snippet}</span>
									</button>
								))
							) : (
								<span className="px-2 py-1 text-muted-foreground">
									{localizeUiText(
										language,
										"暂无快捷文本",
										"No quick text yet",
									)}
								</span>
							)}
							<div className="flex flex-col gap-2 border-t pt-2">
								<Textarea
									rows={2}
									value={snippetDraft}
									maxLength={5000}
									placeholder={localizeUiText(
										language,
										"新建快捷文本",
										"New quick text",
									)}
									aria-label={localizeUiText(
										language,
										"新建快捷文本",
										"New quick text",
									)}
									onChange={(event) => setSnippetDraft(event.target.value)}
								/>
								<Button
									type="button"
									size="sm"
									variant="outline"
									disabled={!snippetDraft.trim() || saveSnippets.isPending}
									onClick={() => {
										const value = snippetDraft.trim();
										if (!value) return;
										saveSnippets.mutate(
											{ snippets: [...(snippets.data ?? []), value] },
											{
												onSuccess: () => {
													setSnippetDraft("");
													void snippets.refetch();
												},
												onError: (failure) => toast.error(failure.message),
											},
										);
									}}
								>
									{localizeUiText(language, "保存快捷文本", "Save quick text")}
								</Button>
							</div>
						</section>
					</PopoverContent>
				</Popover>
				<FollowupTemplatePicker onInsert={insertTemplate} />
			</div>
		</div>
	);

	if (!expanded) {
		return (
			<div className="flex flex-col gap-2">
				{header}
				<button
					type="button"
					disabled={!canCreate}
					title={!canCreate ? access.reason : undefined}
					onClick={() => setExpanded(true)}
					onKeyDown={(event) => {
						if (event.key === "Enter" || event.key === " ") {
							event.preventDefault();
							setExpanded(true);
						}
					}}
					className="flex h-8 w-full items-center justify-between gap-2 rounded border border-[#d9d9d9] bg-card px-3 text-left text-sm text-muted-foreground disabled:cursor-not-allowed disabled:opacity-60"
				>
					<span className="truncate">
						{localizeUiText(
							language,
							"点击这里记录跟进细节，同步最新进展。",
							"Click to record follow-up details and the latest progress.",
						)}
					</span>
					<Icon icon={Maximize} />
				</button>
			</div>
		);
	}

	return (
		<form
			className="flex flex-col gap-2"
			onSubmit={(event) => {
				event.preventDefault();
				submit();
			}}
		>
			{header}
			<div className="rounded-lg bg-[#f6f8f9] px-3 pb-3 pt-2">
				<div className="mb-2 flex items-center justify-between gap-2">
					<Select
						value={type}
						onValueChange={(value) => {
							const next = value as ComposableType;
							if (next === "TASK" && attachments.length) {
								toast.error(
									localizeUiText(
										language,
										"请先移除附件或图片，再切换为任务",
										"Remove attachments or images before switching to a task",
									),
								);
								return;
							}
							setType(next);
						}}
					>
						<SelectTrigger
							size="sm"
							className="h-7 w-auto gap-1 border-0 bg-transparent px-1 font-normal shadow-none"
						>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectGroup>
								{TYPES.map((option) => (
									<SelectItem key={option} value={option}>
										{localizeUiText(
											language,
											TYPE_LABELS[option].zh,
											TYPE_LABELS[option].en,
										)}
									</SelectItem>
								))}
							</SelectGroup>
						</SelectContent>
					</Select>
				</div>

				<fieldset
					aria-label={localizeUiText(language, "跟进内容", "Follow-up editor")}
					data-slot="followup-editor"
					className="relative rounded border border-[#d9d9d9] bg-card p-2"
					onDragOver={(event) => {
						if (rich && !isTask) event.preventDefault();
					}}
					onDrop={(event) => {
						if (!rich || isTask) return;
						event.preventDefault();
						const file = event.dataTransfer.files?.[0];
						if (file) void uploadFile(file, IMAGE_TYPES.includes(file.type));
					}}
				>
					{rich ? (
						<>
							<MailEditor
								key={editorKey}
								ref={editor}
								initialContent={document}
								autofocus="start"
								defaultFormatting={{ fontFamily: "Arial", fontSize: 14 }}
								imageUrl={(assetId) =>
									`/api/customer-documents/private/${encodeURIComponent(companyId ?? "")}/${encodeURIComponent(assetId)}`
								}
								onChange={(value) => {
									setDocument(value);
									setBody(mailDocumentText(value));
								}}
								onInvalid={setEditorError}
								onImage={() => imagePicker.current?.click()}
								disabled={!canCreate || working || create.isPending}
								labels={{
									...editorLabels,
									body: localizeUiText(language, "跟进正文", "Follow-up body"),
								}}
							/>
							{body.trim() === "" ? (
								<p className="pointer-events-none absolute left-2 top-2 text-sm leading-[22px] text-muted-foreground">
									{localizeUiText(
										language,
										"记录最新跟进进展，可将文件拖拽至此快速上传，也可@某人同步通知TA...",
										"Record the latest progress, drop files here to upload, or @ someone to notify them...",
									)}
								</p>
							) : null}
						</>
					) : (
						<Textarea
							value={draft}
							onChange={(event) => setDraft(event.target.value)}
							placeholder={t(PLACEHOLDER[type])}
							aria-label={t("timeline.whatHappened")}
							onKeyDown={(event) => {
								if (
									event.nativeEvent.isComposing ||
									event.nativeEvent.keyCode === 229
								)
									return;
								if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
									event.preventDefault();
									submit();
								}
								if (event.key === "Escape") reset();
							}}
							disabled={!canCreate}
						/>
					)}

					{attachments.length ? (
						<div className="mt-2 flex flex-wrap gap-1">
							{attachments.map((attachment) => (
								<span
									key={attachment.documentId}
									className="inline-flex max-w-full items-center gap-1 rounded border bg-muted/40 px-2 py-1 text-xs"
								>
									<span className="truncate">{attachment.name}</span>
									<Button
										type="button"
										variant="ghost"
										size="icon-xs"
										aria-label={localizeUiText(
											language,
											"移除附件",
											"Remove attachment",
										)}
										disabled={working}
										onClick={() => removeAttachment(attachment)}
									>
										×
									</Button>
								</span>
							))}
						</div>
					) : null}

					{linkedEmails.length ? (
						<div
							className="mt-2 flex flex-wrap gap-1"
							data-slot="followup-linked-emails"
						>
							{linkedEmails.map((email) => (
								<span
									key={email.id}
									className="inline-flex max-w-full items-center gap-1 rounded-sm bg-muted px-1.5 py-0.5 text-xs"
								>
									<span className="truncate" title={email.subject}>
										{localizeUiText(language, "往来邮件", "Email")} ·{" "}
										{email.subject || email.id}
									</span>
									<button
										type="button"
										aria-label={localizeUiText(
											language,
											"解除关联",
											"Unlink email",
										)}
										className="text-muted-foreground hover:text-foreground"
										onClick={() =>
											setLinkedEmails((current) =>
												current.filter((item) => item.id !== email.id),
											)
										}
									>
										×
									</button>
								</span>
							))}
						</div>
					) : null}

					<div className="mt-2 flex flex-wrap items-center gap-1 border-t px-1 pt-2">
						<Popover>
							<PopoverTrigger asChild>
								<Button
									type="button"
									variant="ghost"
									size="icon-sm"
									aria-label={localizeUiText(
										language,
										"提及成员",
										"Mention members",
									)}
									title={localizeUiText(
										language,
										"提及成员",
										"Mention members",
									)}
								>
									<Icon icon={At} />
								</Button>
							</PopoverTrigger>
							<PopoverContent size="fit" align="start">
								<div className="flex max-h-64 w-56 flex-col gap-2 overflow-y-auto">
									{members.isPending ? (
										<span className="flex items-center gap-2 text-muted-foreground">
											<Spinner />{" "}
											{localizeUiText(
												language,
												"正在读取成员…",
												"Loading members…",
											)}
										</span>
									) : null}
									{members.isError ? (
										<Button
											variant="outline"
											size="sm"
											onClick={() => void members.refetch()}
										>
											{localizeUiText(
												language,
												"成员读取失败，重试",
												"Could not load members. Retry",
											)}
										</Button>
									) : null}
									{members.data?.length === 0 ? (
										<span className="text-muted-foreground">
											{localizeUiText(
												language,
												"没有可提及的成员",
												"No members to mention",
											)}
										</span>
									) : null}
									<FieldGroup>
										{members.data?.map((member) => (
											<Field key={member.id} orientation="horizontal">
												<Checkbox
													id={`mention-${member.id}`}
													checked={mentions.includes(member.id)}
													disabled={create.isPending}
													onCheckedChange={(checked) =>
														setMentions((previous) =>
															checked === true
																? [...new Set([...previous, member.id])]
																: previous.filter((id) => id !== member.id),
														)
													}
												/>
												<FieldLabel htmlFor={`mention-${member.id}`}>
													{member.name}
												</FieldLabel>
											</Field>
										))}
									</FieldGroup>
									{mentions.length ? (
										<Button
											type="button"
											variant="ghost"
											size="sm"
											onClick={() => setMentions([])}
										>
											{localizeUiText(language, "清空提及", "Clear mentions")}
										</Button>
									) : null}
								</div>
							</PopoverContent>
						</Popover>

						{rich && !isTask ? (
							<>
								<Button
									type="button"
									variant="ghost"
									size="icon-sm"
									aria-label={localizeUiText(
										language,
										"添加附件",
										"Add attachment",
									)}
									title={localizeUiText(language, "添加附件", "Add attachment")}
									disabled={working}
									onClick={() => filePicker.current?.click()}
								>
									<Icon icon={Attachment} />
								</Button>
								<Button
									type="button"
									variant="ghost"
									size="icon-sm"
									aria-label={localizeUiText(language, "添加图片", "Add image")}
									title={localizeUiText(language, "添加图片", "Add image")}
									disabled={working}
									onClick={() => imagePicker.current?.click()}
								>
									<Icon icon={ImageIcon} />
								</Button>
							</>
						) : null}

						<div className="ml-auto flex items-center gap-1">
							{rich && !isTask ? (
								<Popover
									open={emailPickerOpen}
									onOpenChange={setEmailPickerOpen}
								>
									<PopoverTrigger asChild>
										<Button
											type="button"
											variant="ghost"
											size="sm"
											className="text-muted-foreground"
										>
											{localizeUiText(language, "关联业务数据", "Link records")}
											{linkedEmails.length ? ` (${linkedEmails.length})` : ""}
										</Button>
									</PopoverTrigger>
									<PopoverContent size="fit" align="end">
										<div
											className="flex max-h-72 w-80 flex-col gap-1 overflow-y-auto"
											data-slot="followup-email-picker"
										>
											<p className="px-1 text-xs text-muted-foreground">
												{localizeUiText(
													language,
													"选择往来邮件进行关联",
													"Choose emails to link",
												)}
											</p>
											{mailTrail.isPending ? (
												<span className="flex items-center gap-2 px-1 text-muted-foreground">
													<Spinner />{" "}
													{localizeUiText(language, "正在读取…", "Loading…")}
												</span>
											) : null}
											{mailTrail.data?.rows.length ? (
												mailTrail.data.rows.map((mail) => {
													const linked = linkedEmails.some(
														(email) => email.id === mail.id,
													);
													return (
														<label
															key={mail.id}
															className="flex cursor-pointer items-start gap-2 rounded px-1 py-1 text-sm hover:bg-muted"
														>
															<input
																type="checkbox"
																className="mt-1"
																checked={linked}
																onChange={() =>
																	setLinkedEmails((current) =>
																		linked
																			? current.filter(
																					(email) => email.id !== mail.id,
																				)
																			: [
																					...current,
																					{
																						id: mail.id,
																						subject: mail.subject ?? "",
																						sentAt: mail.sentAt ?? null,
																						direction: mail.direction ?? "",
																					},
																				],
																	)
																}
															/>
															<span className="min-w-0 flex-1">
																<span className="block truncate">
																	{mail.subject || mail.id}
																</span>
																<span className="block truncate text-xs text-muted-foreground">
																	{mail.direction === "OUTBOUND"
																		? "发件"
																		: "收件"}{" "}
																	·{" "}
																	{new Intl.DateTimeFormat(locale, {
																		dateStyle: "short",
																	}).format(new Date(mail.sentAt))}
																</span>
															</span>
														</label>
													);
												})
											) : mailTrail.isSuccess ? (
												<span className="px-1 text-muted-foreground">
													{localizeUiText(
														language,
														"暂无可关联邮件",
														"No emails to link",
													)}
												</span>
											) : null}
										</div>
									</PopoverContent>
								</Popover>
							) : null}
							{rich && !isTask ? (
								<Popover>
									<PopoverTrigger asChild>
										<Button
											type="button"
											variant="ghost"
											size="sm"
											className="text-muted-foreground"
										>
											<Icon icon={Calendar} data-icon="inline-start" />
											{nextDate
												? nextAllDay || !nextTime
													? dueFormat.format(nextDate)
													: `${dueFormat.format(nextDate)} ${nextTime}`
												: localizeUiText(
														language,
														"下次跟进日程",
														"Next follow-up",
													)}
										</Button>
									</PopoverTrigger>
									<PopoverContent size="fit" align="end">
										<div className="flex w-72 flex-col gap-2">
											<DayPicker
												mode="single"
												selected={nextDate}
												onSelect={setNextDate}
												autoFocus
											/>
											<Field orientation="horizontal">
												<Checkbox
													id={`${id}-schedule-all-day`}
													checked={nextAllDay}
													onCheckedChange={(checked) =>
														setNextAllDay(checked === true)
													}
												/>
												<FieldLabel htmlFor={`${id}-schedule-all-day`}>
													{localizeUiText(language, "全天", "All day")}
												</FieldLabel>
											</Field>
											{!nextAllDay ? (
												<Input
													type="time"
													value={nextTime}
													aria-label={localizeUiText(
														language,
														"跟进时间",
														"Follow-up time",
													)}
													onChange={(event) => setNextTime(event.target.value)}
												/>
											) : null}
											{nextDate ? (
												<Button
													type="button"
													variant="ghost"
													size="sm"
													onClick={() => {
														setNextDate(undefined);
														setNextTime("");
														setNextAllDay(true);
													}}
												>
													{localizeUiText(
														language,
														"清除日程",
														"Clear schedule",
													)}
												</Button>
											) : null}
										</div>
									</PopoverContent>
								</Popover>
							) : null}
							{isTask ? (
								<Popover>
									<PopoverTrigger asChild>
										<Button type="button" variant="ghost" size="sm">
											<Icon icon={Calendar} data-icon="inline-start" />
											{dueAt ? dueFormat.format(dueAt) : t("timeline.dueDate")}
										</Button>
									</PopoverTrigger>
									<PopoverContent size="fit" align="end">
										<DayPicker
											mode="single"
											selected={dueAt}
											onSelect={setDueAt}
											autoFocus
										/>
									</PopoverContent>
								</Popover>
							) : null}

							{rich ? (
								<Popover>
									<PopoverTrigger asChild>
										<Button
											type="button"
											variant="ghost"
											size="sm"
											className="max-w-full text-muted-foreground"
										>
											<span className="truncate">
												{localizeUiText(language, "跟进联系人: ", "Contact: ")}
												{contactName ??
													localizeUiText(
														language,
														"暂无关联联系人",
														"No contact",
													)}
											</span>
											<Icon icon={ChevronDown} data-icon="inline-end" />
										</Button>
									</PopoverTrigger>
									<PopoverContent size="fit" align="end">
										<div className="flex max-h-64 w-72 flex-col gap-1 overflow-y-auto">
											<button
												type="button"
												className="rounded px-2 py-1 text-left text-sm hover:bg-muted"
												onClick={() => setContactId(undefined)}
											>
												{localizeUiText(
													language,
													"暂无关联联系人",
													"No contact",
												)}
											</button>
											{contacts.isPending ? (
												<span className="flex items-center gap-2 px-2 py-1 text-muted-foreground">
													<Spinner />{" "}
													{localizeUiText(
														language,
														"正在读取联系人…",
														"Loading contacts…",
													)}
												</span>
											) : null}
											{contacts.data?.rows.map((contact) => {
												const name =
													[contact.firstName, contact.lastName]
														.filter(Boolean)
														.join(" ") ||
													contact.nickname ||
													contact.email;
												return (
													<button
														key={contact.id}
														type="button"
														className="rounded px-2 py-1 text-left text-sm hover:bg-muted"
														onClick={() => setContactId(contact.id)}
													>
														<span className="block truncate">{name}</span>
														<span className="block truncate text-xs text-muted-foreground">
															{contact.email}
														</span>
													</button>
												);
											})}
											{contacts.data?.rows.length === 0 ? (
												<span className="px-2 py-1 text-muted-foreground">
													{localizeUiText(
														language,
														"暂无联系人",
														"No contacts",
													)}
												</span>
											) : null}
										</div>
									</PopoverContent>
								</Popover>
							) : null}
						</div>
					</div>
				</fieldset>

				{scheduleRetry ? (
					<div
						role="status"
						className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
					>
						<span>
							{localizeUiText(
								language,
								"跟进已保存；下次跟进日程未创建。",
								"Follow-up saved; the next follow-up schedule was not created.",
							)}
						</span>
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={createSchedule.isPending}
							onClick={() => {
								createSchedule.mutate(
									{
										...(scheduleRetry.input as {
											companyId: string;
											title: string;
											description: string | null;
											startsAt: string;
											endsAt: string;
											isAllDay: boolean;
											timezone: string;
											participantIds: string[];
										}),
										requestId: scheduleRetry.requestId,
									},
									{
										onSuccess: () => {
											setScheduleRetry(null);
											toast.success(
												localizeUiText(
													language,
													"下次跟进日程已创建",
													"Next follow-up schedule created",
												),
											);
											void cache.activity();
										},
										onError: (failure) => toast.error(failure.message),
									},
								);
							}}
						>
							{localizeUiText(language, "重试创建日程", "Retry schedule")}
						</Button>
					</div>
				) : null}
				{error ? (
					<p role="alert" className="mt-2 text-sm text-destructive">
						{error}
					</p>
				) : null}
				{editorError ? (
					<p role="alert" className="mt-2 text-sm text-destructive">
						{editorError}
					</p>
				) : null}

				<div className="mt-2 flex justify-end gap-2 border-t pt-2">
					<Button
						type="button"
						variant="outline"
						className="min-w-[74px] rounded"
						disabled={create.isPending || working}
						onClick={reset}
					>
						{localizeUiText(language, "取消", "Cancel")}
					</Button>
					<Button
						type="submit"
						className="min-w-[74px] rounded"
						disabled={
							create.isPending ||
							working ||
							!canCreate ||
							!text ||
							Boolean(editorError)
						}
					>
						{create.isPending ? <Spinner /> : null}
						{localizeUiText(language, "提交", "Submit")}
					</Button>
				</div>
			</div>

			<input
				ref={filePicker}
				type="file"
				hidden
				disabled={working}
				onChange={(event) => {
					const file = event.target.files?.[0];
					if (file) void uploadFile(file, false);
					event.target.value = "";
				}}
			/>
			<input
				ref={imagePicker}
				type="file"
				accept="image/png,image/jpeg,image/webp,image/gif"
				hidden
				disabled={working}
				onChange={(event) => {
					const file = event.target.files?.[0];
					if (file) void uploadFile(file, true);
					event.target.value = "";
				}}
			/>
		</form>
	);
}

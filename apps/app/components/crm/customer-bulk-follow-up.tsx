"use client";
import At from "@carbon/icons-react/es/At";
import Attachment from "@carbon/icons-react/es/Attachment";
import ChevronDown from "@carbon/icons-react/es/ChevronDown";
import ImageIcon from "@carbon/icons-react/es/Image";
import {
	insertMailQuickText,
	type MailDocument,
	mailDocumentText,
	plainMailDocument,
} from "@crm/db/mail-content";
import { Alert, AlertDescription } from "@crm/ui/components/alert";
import { Button } from "@crm/ui/components/button";
import { Calendar } from "@crm/ui/components/calendar";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	CustomerBatchDialogBody,
	CustomerBatchDialogContent,
} from "@crm/ui/components/customer-batch-dialog";
import {
	Dialog,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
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
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Spinner } from "@crm/ui/components/spinner";
import { Textarea } from "@crm/ui/components/textarea";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { useId, useRef, useState } from "react";
import { customerDocumentUploadReceipt } from "@/lib/customer-document-upload-receipt";
import { useLanguage } from "@/lib/i18n";
import { localeFor } from "@/lib/i18n-core";
import { keyedOccurrences } from "@/lib/keyed-occurrences";
import { useMailEditorLabels } from "@/lib/mail-editor-labels";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";

function localDate(value: Date) {
	return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
}

export function CustomerBulkFollowUp({
	companyIds,
	disabled,
	onPendingChange,
	onComplete,
}: {
	companyIds: string[];
	disabled: boolean;
	onPendingChange: (pending: boolean) => void;
	onComplete: () => void;
}) {
	const trpc = useTRPC();
	const client = useQueryClient();
	const cache = useCrmCache();
	const access = useAccess();
	const { language } = useLanguage();
	const editorLabels = useMailEditorLabels();
	const zh = language !== "en";
	const id = useId();
	const [open, setOpen] = useState(false);
	const [targets, setTargets] = useState<string[]>([]);
	const [body, setBody] = useState("");
	const [document, setDocument] = useState<MailDocument>(() =>
		plainMailDocument(""),
	);
	const editor = useRef<MailEditorHandle>(null);
	const [editorError, setEditorError] = useState<string | null>(null);
	const [attachments, setAttachments] = useState<
		{
			companyId: string;
			documentId: string;
			assetId?: string;
			inline: boolean;
			name: string;
		}[]
	>([]);
	const [mentionedUserIds, setMentionedUserIds] = useState<string[]>([]);
	const [contactChoices, setContactChoices] = useState<Record<string, string>>(
		{},
	);
	const [contactsOpen, setContactsOpen] = useState(false);
	const [nextTime, setNextTime] = useState("");
	const [snippetDraft, setSnippetDraft] = useState("");
	const imagePicker = useRef<HTMLInputElement>(null);
	const attachmentPicker = useRef<HTMLInputElement>(null);
	const [quickOpen, setQuickOpen] = useState(false);
	const [mentionsOpen, setMentionsOpen] = useState(false);
	const [attachmentsOpen, setAttachmentsOpen] = useState(false);
	const snippets = useQuery({
		...trpc.companies.followUpSnippets.queryOptions(),
		enabled: open,
	});
	const users = useQuery({
		...trpc.users.list.queryOptions(),
		enabled: open && access.can("user", "read"),
	});
	const saveSnippets = useMutation(
		trpc.companies.saveFollowUpSnippets.mutationOptions(),
	);
	const [nextDate, setNextDate] = useState<Date | undefined>(undefined);
	const [picking, setPicking] = useState(false);
	const [requestId, setRequestId] = useState("");
	const [working, setWorking] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const lock = useRef(false);
	const save = useMutation(trpc.companies.bulkFollowUp.mutationOptions());
	const allowed =
		access.can("company", "read") &&
		access.can("company", "bulk_followup") &&
		access.can("followup", "create");
	if (!allowed) return null;
	const dateLabel = nextDate
		? new Intl.DateTimeFormat(localeFor(language), {
				dateStyle: "medium",
			}).format(nextDate)
		: zh
			? localizeUiText(language, "选择日期后创建日程")
			: "Pick a date to create a schedule";
	async function uploadFile(file: File, inline: boolean) {
		if (working) return;
		setWorking(true);
		setError(null);
		const completed: typeof attachments = [];
		try {
			if (
				inline &&
				!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(
					file.type,
				)
			)
				throw new Error(
					zh
						? localizeUiText(language, "请选择PNG、JPEG、WebP或GIF图片")
						: "Choose a PNG, JPEG, WebP, or GIF image",
				);
			let assetId: string | undefined;
			for (const companyId of targets) {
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
						zh
							? localizeUiText(language, "附件上传失败，请检查客户文档")
							: "Attachment upload failed; check customer documents",
					);
				const receipt = customerDocumentUploadReceipt(
					await response.json(),
					[file.name],
					false,
				)?.[0];
				if (!receipt)
					throw new Error(
						zh
							? localizeUiText(language, "附件上传结果未确认")
							: "Attachment upload result was not confirmed",
					);
				assetId ??= receipt.id;
				completed.push({
					companyId,
					documentId: receipt.id,
					assetId,
					inline,
					name: receipt.name,
				});
			}
			setAttachments((current) => [...current, ...completed]);
			if (inline && assetId) editor.current?.image(assetId, file.name);
		} catch (failure) {
			setAttachments((current) => [...current, ...completed]);
			setError(failure instanceof Error ? failure.message : String(failure));
		} finally {
			setWorking(false);
		}
	}
	async function submit() {
		if (lock.current || !body.trim()) return;
		lock.current = true;
		setWorking(true);
		onPendingChange(true);
		setError(null);
		try {
			await save.mutateAsync({
				requestId,
				companyIds: targets,
				body: body.trim(),
				document,
				attachments: attachments.map(
					({ name: _name, ...attachment }) => attachment,
				),
				mentionedUserIds,
				contacts: Object.entries(contactChoices).map(
					([companyId, contactId]) => ({
						companyId,
						contactId,
					}),
				),
				nextFollowUp: nextDate
					? {
							date: localDate(nextDate),
							...(nextTime
								? {
										startsAt: new Date(
											`${localDate(nextDate)}T${nextTime}:00`,
										).toISOString(),
										endsAt: new Date(
											new Date(
												`${localDate(nextDate)}T${nextTime}:00`,
											).getTime() + 1800000,
										).toISOString(),
									}
								: {}),
							timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
						}
					: null,
			});
			await Promise.all([
				cache.activity(),
				client.invalidateQueries({ queryKey: trpc.companies.pathKey() }),
			]);
			setOpen(false);
			onComplete();
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
			if (
				failure instanceof TRPCClientError &&
				["UNAUTHORIZED", "FORBIDDEN", "NOT_FOUND"].includes(
					failure.data?.code ?? "",
				)
			)
				await Promise.allSettled([
					access.retry(),
					client.invalidateQueries({ queryKey: trpc.companies.pathKey() }),
				]);
		} finally {
			lock.current = false;
			setWorking(false);
			onPendingChange(false);
		}
	}
	return (
		<>
			<Button
				variant="outline"
				disabled={disabled || !companyIds.length}
				onClick={() => {
					setTargets(companyIds);
					setBody("");
					setDocument(plainMailDocument(""));
					setAttachments([]);
					setMentionedUserIds([]);
					setContactChoices({});
					setNextTime("");
					setEditorError(null);
					setNextDate(undefined);
					setRequestId(crypto.randomUUID());
					setError(null);
					setQuickOpen(false);
					setMentionsOpen(false);
					setAttachmentsOpen(false);
					setOpen(true);
				}}
			>
				{zh ? localizeUiText(language, "写跟进") : "Write follow-up"}
			</Button>
			<Dialog
				open={open}
				onOpenChange={(next) => {
					if (!working) setOpen(next);
				}}
			>
				<CustomerBatchDialogContent
					kind="follow-up"
					onOpenAutoFocus={(event) => event.preventDefault()}
				>
					<DialogHeader>
						<DialogTitle>
							{targets.length > 1
								? zh
									? localizeUiText(language, "批量写跟进")
									: "Bulk follow-up"
								: zh
									? localizeUiText(language, "写跟进")
									: "Write follow-up"}
						</DialogTitle>
						<DialogDescription className="sr-only">
							{zh
								? localizeUiText(language, {
										parts: ["将为 ", " 个客户各写入一条跟进记录。"],
										values: [targets.length],
									})
								: `One follow-up note will be written to each of ${targets.length} customers.`}
						</DialogDescription>
					</DialogHeader>
					<CustomerBatchDialogBody>
						{error && (
							<Alert variant="destructive">
								<AlertDescription>{error}</AlertDescription>
							</Alert>
						)}
						<div className="flex flex-col gap-2">
							<span className="text-sm text-muted-foreground">
								{zh ? localizeUiText(language, "写跟进") : "Follow-up"}
							</span>
							<fieldset
								aria-label={zh ? "跟进内容" : "Follow-up editor"}
								data-slot="bulk-followup-editor"
								onDragOver={(event) => {
									if (!working) event.preventDefault();
								}}
								onDrop={(event) => {
									if (working) return;
									event.preventDefault();
									const file = event.dataTransfer.files?.[0];
									if (file)
										void uploadFile(file, file.type.startsWith("image/"));
								}}
							>
								<div data-slot="bulk-followup-quicktext">
									<Popover open={quickOpen} onOpenChange={setQuickOpen}>
										<PopoverTrigger asChild>
											<button
												type="button"
												disabled={working}
												className="flex min-w-0 items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60"
											>
												<span className="truncate">
													{zh
														? localizeUiText(language, "快捷文本分组: 个人分组")
														: "Quick text: Personal"}
												</span>
												<Icon icon={ChevronDown} className="size-4 shrink-0" />
											</button>
										</PopoverTrigger>
										<PopoverContent
											align="start"
											data-slot="customer-followup-options"
											aria-label={
												zh ? localizeUiText(language, "快捷文本") : "Quick text"
											}
										>
											{snippets.data?.length ? (
												keyedOccurrences(snippets.data, (item) => item).map(
													({ key, value: snippet }) => (
														<Button
															key={key}
															variant="outline"
															disabled={working}
															onClick={() => {
																if (editor.current) {
																	editor.current.replace(
																		insertMailQuickText(
																			editor.current.document(),
																			snippet,
																		),
																	);
																	setQuickOpen(false);
																}
															}}
														>
															{snippet}
														</Button>
													),
												)
											) : (
												<span className="text-muted-foreground">
													{zh
														? localizeUiText(language, "暂无快捷文本")
														: "No quick text yet"}
												</span>
											)}
											<Textarea
												value={snippetDraft}
												maxLength={5000}
												disabled={working}
												aria-label={
													zh
														? localizeUiText(language, "新建快捷文本")
														: "New quick text"
												}
												onChange={(event) =>
													setSnippetDraft(event.target.value)
												}
											/>
											<Button
												variant="outline"
												disabled={
													working ||
													!snippetDraft.trim() ||
													saveSnippets.isPending
												}
												onClick={() => {
													void saveSnippets
														.mutateAsync({
															snippets: [
																...(snippets.data ?? []),
																snippetDraft.trim(),
															],
														})
														.then(async () => {
															setSnippetDraft("");
															setQuickOpen(false);
															await snippets.refetch();
														})
														.catch((failure: Error) =>
															setError(failure.message),
														);
												}}
											>
												{zh
													? localizeUiText(language, "保存快捷文本")
													: "Save quick text"}
											</Button>
										</PopoverContent>
									</Popover>
								</div>
								<div className="relative">
									<MailEditor
										key={requestId}
										ref={editor}
										initialContent={document}
										autofocus="start"
										defaultFormatting={{ fontFamily: "Arial", fontSize: 14 }}
										imageUrl={(assetId) =>
											`/api/customer-documents/private/${encodeURIComponent(targets[0] ?? "")}/${encodeURIComponent(assetId)}`
										}
										onChange={(value) => {
											setDocument(value);
											setBody(mailDocumentText(value));
										}}
										onInvalid={setEditorError}
										disabled={working}
										onImage={() => imagePicker.current?.click()}
										labels={{
											...editorLabels,
											body: zh
												? localizeUiText(language, "跟进正文")
												: "Follow-up body",
										}}
									/>
									{body.trim() === "" ? (
										<p className="pointer-events-none absolute left-2 top-2 text-sm leading-[22px] text-muted-foreground">
											{zh
												? localizeUiText(
														language,
														"记录最新跟进进展，可将文件拖拽至此快速上传，也可@某人同步通知TA...",
													)
												: "Record the latest progress, drop files here to upload, or @ someone to notify them..."}
										</p>
									) : null}
								</div>
								{editorError ? (
									<Alert variant="destructive">
										<AlertDescription>{editorError}</AlertDescription>
									</Alert>
								) : null}
								<Input
									hidden
									ref={imagePicker}
									type="file"
									accept="image/png,image/jpeg,image/webp,image/gif"
									aria-label={
										zh
											? localizeUiText(language, "上传跟进图片")
											: "Upload follow-up image"
									}
									disabled={working}
									onChange={(event) => {
										const file = event.target.files?.[0];
										if (file) void uploadFile(file, true);
										event.target.value = "";
									}}
								/>
								<Input
									hidden
									ref={attachmentPicker}
									type="file"
									aria-label={
										zh
											? localizeUiText(language, "上传跟进附件")
											: "Upload follow-up attachment"
									}
									disabled={working}
									onChange={(event) => {
										const file = event.target.files?.[0];
										if (file) void uploadFile(file, false);
										event.target.value = "";
									}}
								/>
								{attachments.length ? (
									<div data-slot="bulk-followup-attachments">
										{attachments
											.filter(
												(attachment) => attachment.companyId === targets[0],
											)
											.map((attachment) => (
												<span
													key={attachment.documentId}
													className="inline-flex max-w-full items-center gap-1 rounded border bg-muted/40 px-2 py-1 text-xs"
												>
													<span className="truncate">{attachment.name}</span>
													<Button
														type="button"
														variant="ghost"
														size="icon-xs"
														aria-label={
															zh
																? localizeUiText(language, "移除附件")
																: "Remove attachment"
														}
														disabled={working}
														onClick={() => {
															setAttachments((current) =>
																current.filter(
																	(entry) =>
																		entry.documentId !== attachment.documentId,
																),
															);
															if (attachment.inline)
																editor.current?.removeImage(
																	attachment.assetId ?? attachment.documentId,
																);
														}}
													>
														×
													</Button>
												</span>
											))}
									</div>
								) : null}
								<div data-slot="bulk-followup-toolbar">
									<div className="flex items-center gap-1">
										<Popover open={mentionsOpen} onOpenChange={setMentionsOpen}>
											<PopoverTrigger asChild>
												<Button
													type="button"
													variant="ghost"
													size="icon-sm"
													aria-label={
														zh
															? localizeUiText(language, "提及成员")
															: "Mention members"
													}
													title={
														zh
															? localizeUiText(language, "提及成员")
															: "Mention members"
													}
												>
													<Icon icon={At} />
												</Button>
											</PopoverTrigger>
											<PopoverContent size="fit" align="start">
												<div className="flex max-h-64 w-56 flex-col gap-2 overflow-y-auto">
													<span className="text-muted-foreground">
														{zh
															? localizeUiText(
																	language,
																	"@提醒成员（需能读取全部所选客户）",
																)
															: "Mention members who can read every selected customer"}
													</span>
													{users.data?.length === 0 ? (
														<span className="text-muted-foreground">
															{zh
																? localizeUiText(language, "没有可提及的成员")
																: "No members to mention"}
														</span>
													) : null}
													<FieldGroup>
														{users.data?.map((user) => (
															<Field key={user.id} orientation="horizontal">
																<Checkbox
																	id={`${id}-mention-${user.id}`}
																	disabled={working}
																	checked={mentionedUserIds.includes(user.id)}
																	onCheckedChange={(checked) =>
																		setMentionedUserIds((current) =>
																			checked
																				? [...current, user.id]
																				: current.filter(
																						(value) => value !== user.id,
																					),
																		)
																	}
																/>
																<FieldLabel
																	htmlFor={`${id}-mention-${user.id}`}
																>
																	{user.name}
																</FieldLabel>
															</Field>
														))}
													</FieldGroup>
													{mentionedUserIds.length ? (
														<Button
															type="button"
															variant="ghost"
															size="sm"
															onClick={() => setMentionedUserIds([])}
														>
															{zh
																? localizeUiText(language, "清空提及")
																: "Clear mentions"}
														</Button>
													) : null}
												</div>
											</PopoverContent>
										</Popover>
										<Popover
											open={attachmentsOpen}
											onOpenChange={setAttachmentsOpen}
										>
											<PopoverTrigger asChild>
												<Button
													type="button"
													variant="ghost"
													size="icon-sm"
													aria-label={
														zh
															? localizeUiText(language, "添加附件")
															: "Add attachment"
													}
													title={
														zh
															? localizeUiText(language, "添加附件")
															: "Add attachment"
													}
												>
													<Icon icon={Attachment} />
												</Button>
											</PopoverTrigger>
											<PopoverContent size="fit" align="start">
												<div className="flex w-56 flex-col gap-2">
													<Button
														variant="outline"
														disabled={working}
														onClick={() => attachmentPicker.current?.click()}
													>
														{zh
															? localizeUiText(language, "上传附件")
															: "Upload attachment"}
													</Button>
													<span className="text-xs text-muted-foreground">
														{zh
															? localizeUiText(
																	language,
																	"每个客户分别保存一份附件。",
																)
															: "Each customer gets its own copy."}
													</span>
												</div>
											</PopoverContent>
										</Popover>
										<Button
											type="button"
											variant="ghost"
											size="icon-sm"
											aria-label={
												zh ? localizeUiText(language, "添加图片") : "Add image"
											}
											title={
												zh ? localizeUiText(language, "添加图片") : "Add image"
											}
											disabled={working}
											onClick={() => imagePicker.current?.click()}
										>
											<Icon icon={ImageIcon} />
										</Button>
									</div>
									<Popover open={contactsOpen} onOpenChange={setContactsOpen}>
										<PopoverTrigger asChild>
											<Button
												type="button"
												variant="ghost"
												size="sm"
												className="max-w-[220px] justify-start text-muted-foreground"
												disabled={working}
											>
												<span className="truncate">
													{Object.keys(contactChoices).length
														? zh
															? localizeUiText(language, "跟进联系人已调整")
															: "Contacts adjusted"
														: zh
															? localizeUiText(language, "跟进联系人: 主联系人")
															: "Contact: main contact"}
												</span>
												<Icon icon={ChevronDown} data-icon="inline-end" />
											</Button>
										</PopoverTrigger>
										<PopoverContent size="fit" align="end">
											<BulkContactPicker
												companyIds={targets}
												choices={contactChoices}
												disabled={working}
												onChange={setContactChoices}
											/>
										</PopoverContent>
									</Popover>
								</div>
							</fieldset>
						</div>
						<div data-slot="bulk-followup-schedule">
							<span className="text-sm text-muted-foreground">
								{zh
									? localizeUiText(language, "下次跟进日程")
									: "Next follow-up"}
							</span>
							<div className="flex w-full items-center gap-2">
								<Popover open={picking} onOpenChange={setPicking}>
									<PopoverTrigger asChild>
										<Button
											id={`${id}-date`}
											variant="outline"
											size="sm"
											className="min-w-[140px] flex-1 justify-start"
											disabled={working}
										>
											<span className="truncate">{dateLabel}</span>
										</Button>
									</PopoverTrigger>
									<PopoverContent size="fit" align="start">
										<Calendar
											mode="single"
											selected={nextDate}
											onSelect={(value) => {
												setNextDate(value);
												setPicking(false);
											}}
											autoFocus
										/>
									</PopoverContent>
								</Popover>
								{nextDate ? (
									<Input
										type="time"
										className="w-24"
										value={nextTime}
										aria-label={
											zh
												? localizeUiText(language, "下次跟进时间（留空为全天）")
												: "Next follow-up time (blank for all day)"
										}
										disabled={working}
										onChange={(event) => setNextTime(event.target.value)}
									/>
								) : null}
								{nextDate ? (
									<Button
										variant="ghost"
										size="sm"
										disabled={working}
										onClick={() => setNextDate(undefined)}
									>
										{zh ? localizeUiText(language, "清除") : "Clear"}
									</Button>
								) : null}
							</div>
						</div>
					</CustomerBatchDialogBody>
					<DialogFooter>
						<Button
							variant="outline"
							disabled={working}
							onClick={() => setOpen(false)}
						>
							{zh ? localizeUiText(language, "取消") : "Cancel"}
						</Button>
						<Button
							disabled={
								working || !!editorError || !body.trim() || !targets.length
							}
							onClick={() => void submit()}
						>
							{zh ? localizeUiText(language, "确定") : "Confirm"}
						</Button>
					</DialogFooter>
				</CustomerBatchDialogContent>
			</Dialog>
		</>
	);
}

function BulkContactPicker({
	companyIds,
	choices,
	disabled,
	onChange,
}: {
	companyIds: string[];
	choices: Record<string, string>;
	disabled: boolean;
	onChange: (next: Record<string, string>) => void;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const companies = useQuery({
		...trpc.companies.lookup.queryOptions({ ids: companyIds }),
		enabled: companyIds.length > 0,
	});
	return (
		<div
			className="flex max-h-72 w-[360px] max-w-[calc(100vw-3rem)] flex-col gap-2 overflow-y-auto"
			data-slot="bulk-contact-picker"
		>
			<p className="text-xs text-muted-foreground">
				{zh
					? localizeUiText(
							language,
							"默认使用每个客户的主联系人；可为单个客户改选。",
						)
					: "Each customer uses its main contact unless you pick another."}
			</p>
			{companies.isPending ? (
				<span className="flex items-center gap-2 text-muted-foreground">
					<Spinner />{" "}
					{zh ? localizeUiText(language, "正在读取客户…") : "Loading…"}
				</span>
			) : null}
			{companies.isError ? (
				<Button
					variant="outline"
					size="sm"
					onClick={() => void companies.refetch()}
				>
					{zh
						? localizeUiText(language, "客户读取失败，重试")
						: "Could not load customers. Retry"}
				</Button>
			) : null}
			{companies.data?.map((company) => (
				<BulkContactRow
					key={company.id}
					companyId={company.id}
					name={company.name}
					primaryContactId={company.primaryContactId}
					value={choices[company.id]}
					disabled={disabled}
					onChange={(contactId) => {
						const next = { ...choices };
						if (contactId) next[company.id] = contactId;
						else delete next[company.id];
						onChange(next);
					}}
				/>
			))}
			{Object.keys(choices).length ? (
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onClick={() => onChange({})}
				>
					{zh
						? localizeUiText(language, "全部改回主联系人")
						: "Use main contacts"}
				</Button>
			) : null}
		</div>
	);
}

function BulkContactRow({
	companyId,
	name,
	primaryContactId,
	value,
	disabled,
	onChange,
}: {
	companyId: string;
	name: string;
	primaryContactId: string | null;
	value: string | undefined;
	disabled: boolean;
	onChange: (contactId: string | undefined) => void;
}) {
	const trpc = useTRPC();
	const { language } = useLanguage();
	const zh = language !== "en";
	const contacts = useQuery({
		...trpc.contacts.list.queryOptions({ company: companyId, pageSize: 100 }),
	});
	return (
		<div className="flex items-center gap-2" data-slot="bulk-contact-row">
			<span className="min-w-0 flex-1 truncate text-sm">{name}</span>
			<Select
				value={value ?? "primary"}
				disabled={disabled}
				onValueChange={(next) =>
					onChange(next === "primary" ? undefined : next)
				}
			>
				<SelectTrigger className="w-40 shrink-0" aria-label={name}>
					<SelectValue />
				</SelectTrigger>
				<SelectContent>
					<SelectItem value="primary">
						{zh ? localizeUiText(language, "主联系人") : "Main contact"}
					</SelectItem>
					{contacts.data?.rows.map((contact) => {
						const label =
							[contact.firstName, contact.lastName].filter(Boolean).join(" ") ||
							contact.nickname ||
							contact.email ||
							contact.id;
						return (
							<SelectItem key={contact.id} value={contact.id}>
								{contact.id === primaryContactId ? `${label} ·` : label}
							</SelectItem>
						);
					})}
				</SelectContent>
			</Select>
		</div>
	);
}

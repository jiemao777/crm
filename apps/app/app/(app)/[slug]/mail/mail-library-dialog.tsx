"use client";
import {
	MAIL_INLINE_IMAGE_TYPES,
	type MailDocument,
	plainMailDocument,
	readMailDocument,
} from "@crm/db/mail-content";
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
import { Badge } from "@crm/ui/components/badge";
import { Button } from "@crm/ui/components/button";
import { Checkbox } from "@crm/ui/components/checkbox";
import {
	Dialog,
	DialogContent,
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
import type { MailEditorHandle } from "@crm/ui/components/mail-editor";
import {
	SettingsActionBar,
	SettingsEmpty,
	SettingsRowActions,
} from "@crm/ui/components/settings-page";
import { Spinner } from "@crm/ui/components/spinner";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@crm/ui/components/table";
import { ToggleGroup, ToggleGroupItem } from "@crm/ui/components/toggle-group";
import { useDialogReturnFocus } from "@crm/ui/hooks/use-dialog-return-focus";
import {
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { lazy, Suspense, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/lib/i18n";
import { useMailEditorLabels } from "@/lib/mail-editor-labels";
import { mailErrorMessage } from "@/lib/mail-error-message";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";
import { workspaceUrl } from "@/lib/workspace-url";

const MailEditor = lazy(() =>
	import("@crm/ui/components/mail-editor").then((module) => ({
		default: module.MailEditor,
	})),
);
type Edit = {
	kind: "signature" | "template";
	id?: string;
	version?: number;
	name: string;
	subject: string;
	scope: "PERSONAL" | "TEAM";
	document: MailDocument;
};
const inlineImageTypes = new Set<string>(MAIL_INLINE_IMAGE_TYPES);

export type TemplateApplication = {
	templateId: string;
	templateVersion: number;
	mode: "insert" | "replace";
	values: { customerName: string; companyName: string };
};
type MailLibraryDialogProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onApply?: (application: TemplateApplication) => Promise<void>;
};

export function MailLibraryDialog(props: MailLibraryDialogProps) {
	return <MailLibrary {...props} />;
}

export function TeamMailTemplates() {
	return <MailLibrary open teamOnly />;
}

function MailLibrary({
	open,
	onOpenChange,
	onApply,
	teamOnly = false,
}: Omit<MailLibraryDialogProps, "onOpenChange"> & {
	onOpenChange?: MailLibraryDialogProps["onOpenChange"];
	teamOnly?: boolean;
}) {
	const trpc = useTRPC();
	const cache = useCrmCache();
	const client = useQueryClient();
	const { language, locale, t } = useLanguage();
	const slug = useParams<{ slug: string }>()?.slug;
	const teamManagementHref = slug
		? `${workspaceUrl(slug, "/settings/mail-admin")}?tab=templates`
		: undefined;
	const labels = useMailEditorLabels();
	const teamEditDialog = useDialogReturnFocus();
	const teamDeleteDialog = useDialogReturnFocus();
	const txt = (zh: UiText, en: string) => localizeUiText(language, zh, en);
	const settings = useQuery({
		...trpc.mailLibrary.settings.queryOptions(),
		enabled: open && !teamOnly,
	});
	const templates = useInfiniteQuery({
		...trpc.mailLibrary.templates.infiniteQueryOptions(
			teamOnly ? { scope: "TEAM" } : {},
			{ getNextPageParam: (page) => page.nextCursor },
		),
		enabled: open,
	});
	const images = useQuery({
		...trpc.mailLibrary.images.queryOptions(),
		enabled: open && !teamOnly,
	});
	const saveSignature = useMutation(
		trpc.mailLibrary.saveSignature.mutationOptions(),
	);
	const saveTemplate = useMutation(
		trpc.mailLibrary.saveTemplate.mutationOptions(),
	);
	const removeSignature = useMutation(
		trpc.mailLibrary.removeSignature.mutationOptions(),
	);
	const removeTemplate = useMutation(
		trpc.mailLibrary.removeTemplate.mutationOptions(),
	);
	const upload = useMutation(trpc.mailLibrary.uploadImage.mutationOptions());
	const removeImage = useMutation(
		trpc.mailLibrary.removeImage.mutationOptions(),
	);
	const preview = useMutation(
		trpc.mailLibrary.previewTemplate.mutationOptions(),
	);
	const [edit, setEdit] = useState<Edit | null>(null);
	const [invalid, setInvalid] = useState<string | null>(null);
	const [teamConfirmed, setTeamConfirmed] = useState(false);
	const [busy, setBusy] = useState(false);
	const [discard, setDiscard] = useState(false);
	const [deleting, setDeleting] = useState<{
		id: string;
		version: number;
		name: string;
	} | null>(null);
	const editor = useRef<MailEditorHandle | null>(null);
	const imageId = useId();
	const prefix = useId();
	const [selection, setSelection] = useState<{
		id: string;
		version: number;
		name: string;
	} | null>(null);
	const [values, setValues] = useState({ customerName: "", companyName: "" });
	const [mode, setMode] = useState<"insert" | "replace">("insert");
	const [prepared, setPrepared] = useState<{
		document: MailDocument;
		subject: string;
		fingerprint: string;
	} | null>(null);
	const rows = templates.data?.pages.flatMap((page) => page.rows) ?? [];
	const signature = settings.data?.signature;
	const managesTeamHere = settings.data?.canManageTeam && !teamManagementHref;
	async function run(action: () => Promise<void>) {
		if (busy) return;
		setBusy(true);
		editor.current?.setDisabled(true);
		try {
			await action();
		} catch (error) {
			toast.error(mailErrorMessage(error, language));
		} finally {
			setBusy(false);
			editor.current?.setDisabled(false);
		}
	}
	function startEdit(next: Edit) {
		setSelection(null);
		setPrepared(null);
		setInvalid(null);
		setTeamConfirmed(false);
		setEdit(next);
	}
	async function selectTemplate(id: string, copy: boolean) {
		await run(async () => {
			const row = await client.fetchQuery(
				trpc.mailLibrary.template.queryOptions({ id }),
			);
			if (teamOnly && row.scope !== "TEAM")
				throw new Error(
					txt(
						"该模板已离开团队资料库，请刷新。",
						"This template is no longer shared with the team. Refresh the list.",
					),
				);
			startEdit({
				kind: "template",
				id: copy ? undefined : row.id,
				version: copy ? undefined : row.version,
				scope: copy ? "PERSONAL" : row.scope,
				name: copy ? `${row.name} (${txt("副本", "copy")})` : row.name,
				subject: row.subject,
				document: readMailDocument(row.document),
			});
		});
	}
	async function save() {
		if (!edit || invalid) return;
		await run(async () => {
			const document = editor.current?.document() ?? edit.document;
			if (edit.kind === "signature")
				await saveSignature.mutateAsync({
					document,
					expectedVersion: edit.version ?? null,
				});
			else
				await saveTemplate.mutateAsync({
					id: edit.id,
					expectedVersion: edit.version,
					name: edit.name,
					subject: edit.subject,
					scope: edit.scope,
					document,
					confirmTeamSharing: teamConfirmed,
				});
			await cache.mailLibrary();
			setEdit(null);
		});
	}
	async function uploadImages(files: File[]) {
		if (!files.length || !edit) return;
		await run(async () => {
			for (const file of files) {
				if (!inlineImageTypes.has(file.type)) {
					toast.error(
						txt(
							"仅支持 PNG、JPEG、WebP 或 GIF 图片。",
							"Only PNG, JPEG, WebP, or GIF images are supported.",
						),
					);
					continue;
				}
				if (file.size > 2 * 1024 * 1024) {
					toast.error(
						txt("图片不得超过2 MiB", "Images must be 2 MiB or smaller"),
					);
					continue;
				}
				const bytes = new Uint8Array(await file.arrayBuffer());
				let binary = "";
				for (const byte of bytes) binary += String.fromCharCode(byte);
				const asset = await upload.mutateAsync({
					filename: file.name,
					mimeType: file.type as "image/png",
					contentBase64: btoa(binary),
				});
				editor.current?.image(asset.id, file.name);
			}
			await cache.mailLibrary();
		});
	}
	async function uploadImage(file: File | undefined) {
		if (file) await uploadImages([file]);
	}
	const editorPanel = edit ? (
		<FieldGroup>
			<FieldDescription>
				{edit.kind === "signature"
					? txt(
							"新写、回复、转发时复制此签名。修改不会改变已有草稿。",
							"Copied into new messages, replies and forwards. Changes do not alter existing drafts.",
						)
					: txt(
							"占位符：{{customerName}}、{{companyName}}、{{senderName}}；整段占位符需使用同一种格式。",
							"Placeholders: {{customerName}}, {{companyName}}, {{senderName}}. Keep each token in one formatting span.",
						)}
			</FieldDescription>
			{edit.kind === "template" ? (
				<>
					<Field>
						<FieldLabel htmlFor={`${prefix}-name`}>
							{txt("模板名称", "Template name")}
						</FieldLabel>
						<Input
							id={`${prefix}-name`}
							disabled={busy}
							value={edit.name}
							onChange={(event) =>
								setEdit({ ...edit, name: event.target.value })
							}
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor={`${prefix}-subject`}>
							{txt("主题", "Subject")}
						</FieldLabel>
						<Input
							id={`${prefix}-subject`}
							disabled={busy}
							value={edit.subject}
							onChange={(event) =>
								setEdit({ ...edit, subject: event.target.value })
							}
						/>
					</Field>
					{!teamOnly && (
						<ToggleGroup
							type="single"
							value={edit.scope}
							disabled={busy}
							onValueChange={(scope) => {
								if (scope === "PERSONAL" || scope === "TEAM") {
									setEdit({ ...edit, scope });
									setTeamConfirmed(false);
								}
							}}
						>
							<ToggleGroupItem value="PERSONAL">
								{txt("个人", "Personal")}
							</ToggleGroupItem>
							<ToggleGroupItem
								value="TEAM"
								disabled={!settings.data?.canManageTeam}
							>
								{txt("团队", "Team")}
							</ToggleGroupItem>
						</ToggleGroup>
					)}
					{edit.scope === "TEAM" ? (
						<Field orientation="horizontal">
							<Checkbox
								id={`${prefix}-share`}
								checked={teamConfirmed}
								disabled={busy}
								onCheckedChange={(checked) =>
									setTeamConfirmed(checked === true)
								}
							/>
							<FieldLabel htmlFor={`${prefix}-share`}>
								{txt(
									"确认正文及图片对所有团队成员可读，勿包含私人邮件内容。",
									"I confirm this content and its images may be read by all members; no private mail content is included.",
								)}
							</FieldLabel>
						</Field>
					) : null}
				</>
			) : null}
			<Suspense fallback={<Spinner />}>
				<MailEditor
					key={`${edit.kind}-${edit.id ?? "new"}-${edit.version ?? 0}`}
					ref={editor}
					initialContent={edit.document}
					labels={labels}
					disabled={busy}
					imageUrl={(id) =>
						`/api/mail/library/assets/${encodeURIComponent(id)}`
					}
					onNotice={() => toast.warning(t("mail.editor.pasteSimplified"))}
					onInvalid={setInvalid}
					onChange={(document) =>
						setEdit((current) => (current ? { ...current, document } : null))
					}
					onImage={() => document.getElementById(imageId)?.click()}
					onPasteImages={(files) => void uploadImages(files)}
				/>
			</Suspense>
			<input
				id={imageId}
				type="file"
				accept="image/png,image/jpeg,image/gif,image/webp"
				hidden
				onChange={(event) => {
					void uploadImage(event.target.files?.[0]);
					event.currentTarget.value = "";
				}}
			/>
			<div className="flex flex-wrap gap-2">
				<Button
					disabled={
						busy || !!invalid || (edit.scope === "TEAM" && !teamConfirmed)
					}
					onClick={() => void save()}
				>
					{busy ? <Spinner /> : null}
					{txt("保存", "Save")}
				</Button>
				<Button
					disabled={busy}
					variant="outline"
					onClick={() => setDiscard(true)}
				>
					{txt("放弃修改", "Discard edits")}
				</Button>
			</div>
		</FieldGroup>
	) : null;

	return (
		<>
			{teamOnly ? (
				<>
					<div
						className="grid min-w-0 gap-4"
						aria-busy={busy || templates.isPending}
					>
						<SettingsActionBar
							actions={
								<Button
									disabled={busy}
									onClick={(event) => {
										teamEditDialog.rememberTrigger(event.currentTarget);
										startEdit({
											kind: "template",
											name: "",
											subject: "",
											scope: "TEAM",
											document: plainMailDocument(""),
										});
									}}
								>
									{t("mailAdmin.newTeamTemplate")}
								</Button>
							}
						/>
						{templates.isPending && <p role="status">{t("common.loading")}</p>}
						{templates.isError && (
							<Alert variant="destructive">
								<AlertDescription>
									{txt("加载失败，请重试", "Loading failed. Please retry.")}
								</AlertDescription>
								<Button
									variant="outline"
									size="sm"
									onClick={() => void templates.refetch()}
								>
									{t("common.retry")}
								</Button>
							</Alert>
						)}
						{templates.data && (
							<Table density="settings" surface>
								<TableHeader>
									<TableRow>
										<TableHead scope="col">
											{txt("模板名称", "Template name")}
										</TableHead>
										<TableHead scope="col">{txt("主题", "Subject")}</TableHead>
										<TableHead scope="col" className="hidden sm:table-cell">
											{txt("最后修改", "Last modified")}
										</TableHead>
										<TableHead scope="col" className="text-right">
											{txt("操作", "Actions")}
										</TableHead>
									</TableRow>
								</TableHeader>
								<TableBody>
									{!rows.length && (
										<TableRow>
											<TableCell colSpan={4}>
												<SettingsEmpty>
													{txt("暂无企业邮件模板", "No team mail templates")}
												</SettingsEmpty>
											</TableCell>
										</TableRow>
									)}
									{rows.map((row) => (
										<TableRow key={row.id}>
											<TableCell className="whitespace-normal wrap-anywhere">
												{row.name}
											</TableCell>
											<TableCell className="whitespace-normal wrap-anywhere">
												{row.subject || "—"}
											</TableCell>
											<TableCell className="hidden sm:table-cell">
												{new Intl.DateTimeFormat(locale, {
													dateStyle: "short",
												}).format(new Date(row.updatedAt))}
											</TableCell>
											<TableCell className="text-right">
												<SettingsRowActions>
													<Button
														variant="link"
														size="sm"
														disabled={busy}
														onClick={(event) => {
															teamEditDialog.rememberTrigger(
																event.currentTarget,
															);
															void selectTemplate(row.id, false);
														}}
													>
														{t("common.edit")}
													</Button>
													<Button
														variant="destructive-link"
														size="sm"
														disabled={busy}
														onClick={(event) => {
															teamDeleteDialog.rememberTrigger(
																event.currentTarget,
															);
															setDeleting(row);
														}}
													>
														{txt("删除", "Delete")}
													</Button>
												</SettingsRowActions>
											</TableCell>
										</TableRow>
									))}
								</TableBody>
							</Table>
						)}
						{templates.hasNextPage && (
							<Button
								className="justify-self-end"
								variant="outline"
								onClick={() => void templates.fetchNextPage()}
								disabled={templates.isFetchingNextPage}
							>
								{txt("加载更多", "Load more")}
							</Button>
						)}
					</div>
					<Dialog
						open={!!edit}
						onOpenChange={(next) => {
							if (!next && !busy) setDiscard(true);
						}}
					>
						<DialogContent
							size="wide"
							scrollable
							onCloseAutoFocus={teamEditDialog.restoreFocus}
						>
							<DialogHeader>
								<DialogTitle>
									{t(
										edit?.id
											? "mailAdmin.editTeamTemplate"
											: "mailAdmin.newTeamTemplate",
									)}
								</DialogTitle>
							</DialogHeader>
							{editorPanel}
						</DialogContent>
					</Dialog>
					<AlertDialog
						open={!!deleting}
						onOpenChange={(next) => {
							if (!next && !busy) setDeleting(null);
						}}
					>
						<AlertDialogContent
							onCloseAutoFocus={teamDeleteDialog.restoreFocus}
						>
							<AlertDialogHeader>
								<AlertDialogTitle>
									{txt("删除企业邮件模板？", "Delete team mail template?")}
								</AlertDialogTitle>
								<AlertDialogDescription>
									{deleting?.name}
								</AlertDialogDescription>
							</AlertDialogHeader>
							<AlertDialogFooter>
								<AlertDialogCancel disabled={busy}>
									{t("common.cancel")}
								</AlertDialogCancel>
								<AlertDialogAction
									disabled={busy}
									onClick={(event) => {
										event.preventDefault();
										if (!deleting) return;
										void run(async () => {
											await removeTemplate.mutateAsync({
												id: deleting.id,
												expectedVersion: deleting.version,
											});
											await cache.mailLibrary();
											setDeleting(null);
										});
									}}
								>
									{txt("删除", "Delete")}
								</AlertDialogAction>
							</AlertDialogFooter>
						</AlertDialogContent>
					</AlertDialog>
				</>
			) : (
				<Dialog
					open={open}
					onOpenChange={(next) => {
						if (busy) return;
						if (!next && edit) setDiscard(true);
						else {
							setSelection(null);
							setPrepared(null);
							onOpenChange?.(next);
						}
					}}
				>
					<DialogContent size="wide" scrollable>
						<DialogHeader>
							<DialogTitle>
								{txt("签名与邮件模板", "Signature and mail templates")}
							</DialogTitle>
						</DialogHeader>
						{settings.isError || templates.isError ? (
							<Alert variant="destructive">
								<AlertDescription>
									{txt("加载失败，请重试", "Loading failed. Please retry.")}
									<Button
										variant="outline"
										onClick={() => {
											void settings.refetch();
											void templates.refetch();
										}}
									>
										{txt("重试", "Retry")}
									</Button>
								</AlertDescription>
							</Alert>
						) : null}
						{edit ? (
							editorPanel
						) : selection && onApply ? (
							<FieldGroup>
								<Badge>{selection.name}</Badge>
								<Field>
									<FieldLabel htmlFor={`${prefix}-customer`}>
										{txt("客户名", "Customer name")}
									</FieldLabel>
									<Input
										id={`${prefix}-customer`}
										value={values.customerName}
										disabled={busy}
										onChange={(event) =>
											setValues({ ...values, customerName: event.target.value })
										}
									/>
								</Field>
								<Field>
									<FieldLabel htmlFor={`${prefix}-company`}>
										{txt("公司名", "Company name")}
									</FieldLabel>
									<Input
										id={`${prefix}-company`}
										value={values.companyName}
										disabled={busy}
										onChange={(event) =>
											setValues({ ...values, companyName: event.target.value })
										}
									/>
								</Field>
								<ToggleGroup
									type="single"
									value={mode}
									onValueChange={(value) => {
										if (value === "insert" || value === "replace")
											setMode(value);
									}}
								>
									<ToggleGroupItem value="insert">
										{txt("插入正文末尾", "Insert at end")}
									</ToggleGroupItem>
									<ToggleGroupItem value="replace">
										{txt(
											"替换正文，保留签名/引文",
											"Replace body; retain signature/quote",
										)}
									</ToggleGroupItem>
								</ToggleGroup>
								<Button
									variant="outline"
									disabled={busy}
									onClick={() =>
										void run(async () => {
											const result = await preview.mutateAsync({
												id: selection.id,
												values,
											});
											setSelection({
												...selection,
												version: result.templateVersion,
											});
											setPrepared({
												document: readMailDocument(result.document),
												subject: result.subject,
												fingerprint: JSON.stringify(values),
											});
										})
									}
								>
									{txt("预览", "Preview")}
								</Button>
								{prepared ? (
									<>
										<Badge>{prepared.subject}</Badge>
										<Suspense fallback={<Spinner />}>
											<MailEditor
												key={JSON.stringify(prepared)}
												initialContent={prepared.document}
												imageUrl={(id) =>
													`/api/mail/library/assets/${encodeURIComponent(id)}`
												}
												labels={labels}
												disabled
												onChange={() => undefined}
												onInvalid={() => undefined}
											/>
										</Suspense>
									</>
								) : null}
								<div className="flex gap-2">
									<Button
										disabled={
											busy ||
											!prepared ||
											prepared.fingerprint !== JSON.stringify(values)
										}
										onClick={() =>
											void run(async () => {
												await onApply({
													templateId: selection.id,
													templateVersion: selection.version,
													mode,
													values,
												});
												setSelection(null);
												setPrepared(null);
												onOpenChange?.(false);
											})
										}
									>
										{txt("应用到草稿", "Apply to draft")}
									</Button>
									<Button
										variant="outline"
										disabled={busy}
										onClick={() => {
											setSelection(null);
											setPrepared(null);
										}}
									>
										{txt("返回", "Back")}
									</Button>
								</div>
							</FieldGroup>
						) : (
							<>
								<div className="flex flex-wrap gap-2">
									<Button
										variant="outline"
										disabled={busy || !settings.data}
										onClick={() =>
											startEdit({
												kind: "signature",
												version: settings.data?.signature?.version,
												name: "",
												subject: "",
												scope: "PERSONAL",
												document: settings.data?.signature
													? readMailDocument(settings.data.signature.document)
													: plainMailDocument(""),
											})
										}
									>
										{txt("编辑个人签名", "Edit personal signature")}
									</Button>
									{signature ? (
										<Button
											variant="outline"
											disabled={busy}
											onClick={() =>
												void run(async () => {
													await removeSignature.mutateAsync({
														expectedVersion: signature.version,
													});
													await cache.mailLibrary();
												})
											}
										>
											{txt("停用签名", "Disable signature")}
										</Button>
									) : null}
									<Button
										disabled={busy}
										onClick={() =>
											startEdit({
												kind: "template",
												name: "",
												subject: "",
												scope: "PERSONAL",
												document: plainMailDocument(""),
											})
										}
									>
										{txt("新建个人模板", "New personal template")}
									</Button>
									{settings.data?.canManageTeam && teamManagementHref && (
										<Button variant="outline" asChild>
											<a
												href={teamManagementHref}
												target="_blank"
												rel="noopener"
											>
												{t("mailAdmin.templates")}
											</a>
										</Button>
									)}
								</div>
								{rows.map((row) => (
									<div
										key={row.id}
										className="flex flex-wrap items-center gap-2"
									>
										<Badge variant="outline">
											{row.scope === "TEAM"
												? txt("团队", "Team")
												: txt("个人", "Personal")}
										</Badge>
										<span className="flex-1 truncate">{row.name}</span>
										{onApply ? (
											<Button
												size="sm"
												variant="outline"
												disabled={busy}
												onClick={() => {
													setSelection({
														id: row.id,
														version: row.version,
														name: row.name,
													});
													setPrepared(null);
												}}
											>
												{txt("使用", "Use")}
											</Button>
										) : null}
										{(row.scope === "PERSONAL" ||
											!settings.data?.canManageTeam ||
											managesTeamHere) && (
											<Button
												size="sm"
												variant="ghost"
												disabled={busy}
												onClick={() =>
													void selectTemplate(
														row.id,
														row.scope === "TEAM" && !managesTeamHere,
													)
												}
											>
												{row.scope === "TEAM" && !managesTeamHere
													? txt("另存个人副本", "Personal copy")
													: txt("编辑", "Edit")}
											</Button>
										)}
										{row.scope === "PERSONAL" || managesTeamHere ? (
											<Button
												size="sm"
												variant="destructive"
												disabled={busy}
												onClick={() => {
													if (
														window.confirm(
															txt(
																"删除此模板？已有草稿不受影响。",
																"Delete this template? Existing drafts are unchanged.",
															),
														)
													)
														void run(async () => {
															await removeTemplate.mutateAsync({
																id: row.id,
																expectedVersion: row.version,
															});
															await cache.mailLibrary();
														});
												}}
											>
												{txt("删除", "Delete")}
											</Button>
										) : null}
									</div>
								))}
								{templates.hasNextPage ? (
									<Button
										variant="outline"
										onClick={() => void templates.fetchNextPage()}
										disabled={templates.isFetchingNextPage}
									>
										{txt("加载更多", "Load more")}
									</Button>
								) : null}
								{images.data?.length ? (
									<>
										<FieldDescription>
											{txt(
												"可清理未使用图片；已被保存模板或签名引用的图片不可删除。",
												"Remove unused images. Images referenced by saved content cannot be removed.",
											)}
										</FieldDescription>
										{images.data.map((image) => (
											<div key={image.id} className="flex items-center gap-2">
												<span className="flex-1 truncate">
													{image.filename}
												</span>
												<Button
													variant="ghost"
													size="sm"
													disabled={
														busy ||
														(image.scope === "TEAM" &&
															!settings.data?.canManageTeam)
													}
													onClick={() =>
														void run(async () => {
															await removeImage.mutateAsync({ id: image.id });
															await cache.mailLibrary();
														})
													}
												>
													{txt("清理", "Remove")}
												</Button>
											</div>
										))}
									</>
								) : null}
							</>
						)}
					</DialogContent>
				</Dialog>
			)}
			<AlertDialog open={discard} onOpenChange={setDiscard}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							{txt("放弃尚未保存的库修改？", "Discard unsaved library edits?")}
						</AlertDialogTitle>
						<AlertDialogDescription>
							{txt(
								"草稿不会改变。关闭后不能恢复这些库修改。",
								"Drafts are unchanged. Unsaved library edits cannot be recovered after closing.",
							)}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>
							{txt("继续编辑", "Keep editing")}
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={() => {
								setEdit(null);
								setDiscard(false);
							}}
						>
							{txt("放弃修改", "Discard edits")}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

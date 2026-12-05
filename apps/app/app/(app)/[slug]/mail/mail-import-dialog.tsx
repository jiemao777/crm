"use client";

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
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@crm/ui/components/dialog";
import {
	Field,
	FieldContent,
	FieldDescription,
	FieldGroup,
	FieldLabel,
} from "@crm/ui/components/field";
import { Input } from "@crm/ui/components/input";
import {
	MailImportFilename,
	MailImportLedger,
	MailImportProgress,
} from "@crm/ui/components/mail-import-layout";
import {
	MailOrganizationActions,
	MailOrganizationFields,
	MailOrganizationHint,
	MailOrganizationRow,
	MailOrganizationStack,
} from "@crm/ui/components/mail-organization-layout";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@crm/ui/components/select";
import { Separator } from "@crm/ui/components/separator";
import { Spinner } from "@crm/ui/components/spinner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import type { Language } from "@/lib/i18n-core";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC } from "@/lib/trpc/client";
import { localizeUiText, type UiText } from "@/lib/ui-text";
import { useAccess } from "@/lib/use-access";
import {
	currentImportLedger,
	currentImportReview,
	currentImportSources,
	importAccessDenied,
	importHistoryQueryKey,
	importQueryKey,
	validImportTarget,
} from "./mail-import-state";

type Account = {
	id: string;
	email: string;
	label: string | null;
	enabled: boolean;
};
type Folder = {
	id: string;
	name: string;
	parentId: string | null;
	mailboxAccountId: string | null;
};
export type ImportOptions = {
	mailboxAccountId: string;
	folderId: string | null;
	skipRules: boolean;
	skipAutomation: boolean;
	autoCreate: false;
};
export type ImportJob = {
	id: string;
	mailboxAccountId: string | null;
	filename: string;
	size: string;
	status: string;
	version: number;
	total: number;
	imported: number;
	duplicates: number;
	failed: number;
	pending: number;
	lastError: string | null;
	cancelRequested: boolean;
	storageDeletedAt: Date | string | null;
	options: {
		mailboxAccountId: string | null;
		folderId: string | null;
		skipRules: boolean;
		skipAutomation: boolean;
		autoCreate: false;
	};
};
type Entry = {
	id: string;
	ordinal: number;
	entryKey: string;
	status: string;
	error: string | null;
	rfcMessageId: string | null;
};
export type ImportReviewAction = {
	type: "cancel" | "retry" | "cleanup";
	job: ImportJob;
};
export type MailImportDialogViewProps = {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	language: Language;
	locale: string;
	accounts: Account[];
	folders: Folder[];
	jobs: ImportJob[];
	historyPage?: number;
	historyLoading?: boolean;
	canPreviousHistory?: boolean;
	canNextHistory?: boolean;
	onPreviousHistory?: () => void;
	onNextHistory?: () => void;
	selectedId?: string;
	onSelectJob: (id: string) => void;
	entries: Entry[];
	ledgerLoading: boolean;
	ledgerError?: string;
	canPrevious: boolean;
	canNext: boolean;
	onPrevious: () => void;
	onNext: () => void;
	loading: boolean;
	error?: string | null;
	canWrite: boolean;
	busy: boolean;
	uploadProgress: number | null;
	onUpload: (file: File, options: ImportOptions) => Promise<void>;
	onAbortUpload: () => void;
	onAction: (action: ImportReviewAction) => Promise<void>;
	onRefresh: () => void;
};
function bytes(value: number, locale: string) {
	if (value >= 1024 ** 3)
		return `${(value / 1024 ** 3).toLocaleString(locale, { maximumFractionDigits: 2 })} GB`;
	return `${(value / 1024 ** 2).toLocaleString(locale, { maximumFractionDigits: 2 })} MB`;
}
function folderPath(folder: Folder, folders: Folder[]) {
	const names = [folder.name];
	const visited = new Set([folder.id]);
	let parent = folders.find((row) => row.id === folder.parentId);
	while (parent && !visited.has(parent.id)) {
		names.unshift(parent.name);
		visited.add(parent.id);
		parent = folders.find((row) => row.id === parent?.parentId);
	}
	return names.join(" / ");
}

export function MailImportDialogView(props: MailImportDialogViewProps) {
	const txt = (zh: UiText, en: string) =>
		localizeUiText(props.language, zh, en);
	const id = useId();
	const [file, setFile] = useState<File | null>(null);
	const [account, setAccount] = useState<string | null>(null);
	const [folder, setFolder] = useState<string | null>(null);
	const [applyRules, setApplyRules] = useState(false);
	const [triggerAutomation, setTriggerAutomation] = useState(false);
	const [validation, setValidation] = useState<string | null>(null);
	const [review, setReview] = useState<ImportReviewAction | "abort" | null>(
		null,
	);
	const enabledAccounts = props.accounts.filter((row) => row.enabled);
	const accountId = account ?? enabledAccounts[0]?.id ?? "";
	const target = enabledAccounts.find((row) => row.id === accountId);
	const availableFolders = props.folders.filter(
		(row) => !row.mailboxAccountId || row.mailboxAccountId === accountId,
	);
	const selected = props.jobs.find((row) => row.id === props.selectedId);
	const labels: Record<string, string> = {
		UPLOADING: txt("上传中", "Uploading"),
		PENDING: txt("等待导入", "Queued"),
		RUNNING: txt("扫描并导入中", "Scanning and importing"),
		COMPLETED: txt("导入完成", "Completed"),
		FAILED: txt("导入失败", "Failed"),
		BLOCKED: txt("权限或账户已变更", "Permissions or account changed"),
		CANCELLED: txt("已取消", "Cancelled"),
		IMPORTED: txt("已导入", "Imported"),
		DUPLICATE: txt("已跳过重复件", "Duplicate skipped"),
	};
	const state = (value: string) => labels[value] ?? value;
	const reviewedJob = currentImportReview(
		props.jobs,
		review && review !== "abort" ? review : null,
		props.canWrite,
	);
	const reviewOpen = review === "abort" || !!reviewedJob;
	const reviewTitle =
		review === "abort"
			? txt("取消当前上传？", "Cancel this upload?")
			: review?.type === "retry"
				? txt("重试此导入任务？", "Retry this import?")
				: review?.type === "cleanup"
					? txt("删除保存的原文件？", "Delete the saved source file?")
					: txt("取消此导入任务？", "Cancel this import?");
	const reviewDescription =
		review === "abort"
			? txt(
					"停止传输并清理本次部分上传文件。服务器会保留中断与清理记录。",
					"Stop the transfer and clean up the partial upload. The server keeps an interruption and cleanup record.",
				)
			: review?.type === "retry"
				? txt(
						"重新扫描原文件并重试失败或未完成的条目。此前已导入的邮件将保留。",
						"Scan the original file again and retry failed or unfinished entries. Previously imported messages are preserved.",
					)
				: review?.type === "cleanup"
					? txt(
							"删除服务器保存的原文件。已导入的邮件与逐条记录将保留，此任务之后不能重试。",
							"Delete the source file saved on the server. Imported messages and the entry ledger are preserved. This job can no longer be retried.",
						)
					: txt(
							"在当前邮件处理完后停止，清理保存的原文件。已导入的邮件将保留。",
							"Stop after the current message and clean up the source file. Messages already imported are preserved.",
						);
	async function submit() {
		if (!props.canWrite || props.busy || props.loading) return;
		setValidation(null);
		if (!file || !target) {
			setValidation(
				txt(
					"请选择文件与本人已启用的邮箱账户。",
					"Choose a file and an enabled mailbox account you own.",
				),
			);
			return;
		}
		if (
			!/\.(eml|zip|pst|mbox)$/i.test(file.name) ||
			!file.size ||
			file.size > 2 * 1024 ** 3
		) {
			setValidation(
				txt(
					"支持 EML、ZIP、PST、MBOX，文件大小须为 1 字节至 2 GB。",
					"Use an EML, ZIP, PST, or MBOX file between 1 byte and 2 GB.",
				),
			);
			return;
		}
		if (folder && !availableFolders.some((row) => row.id === folder)) {
			setValidation(
				txt(
					"所选文件夹已不可用，请重新选择。",
					"The selected folder is unavailable. Choose it again.",
				),
			);
			return;
		}
		await props.onUpload(file, {
			mailboxAccountId: target.id,
			folderId: folder,
			skipRules: !applyRules,
			skipAutomation: !triggerAutomation,
			autoCreate: false,
		});
	}
	async function confirmReview() {
		if (!review || (props.busy && review !== "abort")) return;
		if (review === "abort") props.onAbortUpload();
		else {
			if (!reviewedJob) return;
			await props.onAction({ ...review, job: reviewedJob });
		}
		setReview(null);
	}
	return (
		<>
			<Dialog
				open={props.open}
				onOpenChange={(open) => {
					if (props.uploadProgress === null) props.onOpenChange(open);
				}}
			>
				<DialogContent
					size="wide"
					scrollable
					showCloseButton={props.uploadProgress === null}
				>
					<DialogHeader>
						<DialogTitle>
							{txt("导入历史邮件", "Import historical mail")}
						</DialogTitle>
						<DialogDescription>
							{txt(
								"EML / ZIP 中的 EML / PST / MBOX · 单文件最多 2 GB，单封邮件最多 50 MB",
								"EML / EML files in ZIP / PST / MBOX · Up to 2 GB per file and 50 MB per message",
							)}
						</DialogDescription>
					</DialogHeader>
					<MailOrganizationStack>
						{props.error || validation ? (
							<Alert variant="destructive">
								<AlertDescription>{validation ?? props.error}</AlertDescription>
							</Alert>
						) : null}
						{props.loading ? (
							<MailOrganizationHint>
								<Spinner />{" "}
								{txt(
									"正在读取邮箱与导入记录…",
									"Loading mailboxes and import history…",
								)}
							</MailOrganizationHint>
						) : null}
						<FieldGroup>
							<Field>
								<FieldLabel htmlFor={`${id}-file`}>
									{txt("选择邮件文件", "Mail file")}
								</FieldLabel>
								<Input
									id={`${id}-file`}
									type="file"
									accept=".eml,.zip,.pst,.mbox"
									disabled={props.busy || !props.canWrite}
									onChange={(event) => {
										setFile(event.target.files?.[0] ?? null);
										setValidation(null);
									}}
								/>
								{file ? (
									<FieldDescription>
										{file.name} · {bytes(file.size, props.locale)}
									</FieldDescription>
								) : null}
							</Field>
							<MailOrganizationFields>
								<Field>
									<FieldLabel htmlFor={`${id}-account`}>
										{txt("导入到我的邮箱", "Import into my mailbox")}
									</FieldLabel>
									<Select
										value={accountId}
										disabled={props.busy || !props.canWrite}
										onValueChange={(value) => {
											setAccount(value);
											setFolder(null);
										}}
									>
										<SelectTrigger id={`${id}-account`}>
											<SelectValue
												placeholder={txt(
													"选择本人已启用的邮箱",
													"Choose an enabled mailbox you own",
												)}
											/>
										</SelectTrigger>
										<SelectContent>
											{enabledAccounts.map((row) => (
												<SelectItem key={row.id} value={row.id}>
													{row.label ? `${row.label} · ` : ""}
													{row.email}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</Field>
								<Field>
									<FieldLabel htmlFor={`${id}-folder`}>
										{txt("个人文件夹", "Personal folder")}
									</FieldLabel>
									<Select
										value={folder ?? "none"}
										disabled={props.busy || !props.canWrite}
										onValueChange={(value) =>
											setFolder(value === "none" ? null : value)
										}
									>
										<SelectTrigger id={`${id}-folder`}>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="none">
												{txt("保持默认位置", "Default location")}
											</SelectItem>
											{availableFolders.map((row) => (
												<SelectItem key={row.id} value={row.id}>
													{folderPath(row, props.folders)}
												</SelectItem>
											))}
										</SelectContent>
									</Select>
								</Field>
							</MailOrganizationFields>
							<Field orientation="horizontal">
								<Checkbox
									id={`${id}-rules`}
									checked={applyRules}
									onCheckedChange={(value) => setApplyRules(value === true)}
									disabled={props.busy || !props.canWrite}
								/>
								<FieldContent>
									<FieldLabel htmlFor={`${id}-rules`}>
										{txt(
											"对导入邮件应用个人规则与黑名单",
											"Apply personal rules and blacklist to imported messages",
										)}
									</FieldLabel>
									<FieldDescription>
										{txt(
											"默认关闭，避免历史邮件触发移动、标签或垃圾邮件处理。",
											"Off by default so historical mail does not trigger moves, labels, or spam handling.",
										)}
									</FieldDescription>
								</FieldContent>
							</Field>
							<Field orientation="horizontal">
								<Checkbox
									id={`${id}-automation`}
									checked={triggerAutomation}
									onCheckedChange={(value) =>
										setTriggerAutomation(value === true)
									}
									disabled={props.busy || !props.canWrite}
								/>
								<FieldContent>
									<FieldLabel htmlFor={`${id}-automation`}>
										{txt(
											"为历史邮件触发自动化",
											"Trigger automation for historical mail",
										)}
									</FieldLabel>
									<FieldDescription>
										{txt(
											"默认关闭。导入始终不会自动创建客户，也不会向收件人发送邮件。",
											"Off by default. Importing never creates customers automatically or sends mail to recipients.",
										)}
									</FieldDescription>
								</FieldContent>
							</Field>
						</FieldGroup>
						{!props.loading && !enabledAccounts.length ? (
							<Alert>
								<AlertDescription>
									{txt(
										"请先在邮箱设置中连接并启用一个属于自己的邮箱。",
										"Connect and enable a mailbox account you own in mail settings first.",
									)}
								</AlertDescription>
							</Alert>
						) : null}
						{props.uploadProgress !== null ? (
							<MailOrganizationStack>
								<MailImportProgress
									value={props.uploadProgress}
									label={
										props.uploadProgress < 100
											? `${txt("正在上传", "Uploading")} ${props.uploadProgress}%`
											: txt(
													"文件已传输，正在保存导入任务…",
													"File transferred. Saving the import job…",
												)
									}
								/>
								<Button variant="outline" onClick={() => setReview("abort")}>
									{txt("取消上传", "Cancel upload")}
								</Button>
							</MailOrganizationStack>
						) : (
							<MailOrganizationActions>
								<Button
									disabled={
										props.loading ||
										props.busy ||
										!props.canWrite ||
										!target ||
										!file
									}
									onClick={() => {
										void submit();
									}}
								>
									{txt("上传并导入", "Upload and import")}
								</Button>
								<MailOrganizationHint>
									{txt(
										"服务器保存的原文件最多占用 4 GB，可从历史任务中清理。",
										"Saved source files have a 4 GB quota. Clean them up from import history.",
									)}
								</MailOrganizationHint>
							</MailOrganizationActions>
						)}
						<Separator />
						<MailOrganizationActions>
							<strong>{txt("我的导入记录", "My imports")}</strong>
							<Button
								variant="ghost"
								size="sm"
								onClick={props.onRefresh}
								disabled={props.busy}
							>
								{txt("刷新", "Refresh")}
							</Button>
						</MailOrganizationActions>
						{props.historyLoading ? (
							<MailOrganizationHint>
								<Spinner />{" "}
								{txt("正在读取任务历史…", "Loading import history…")}
							</MailOrganizationHint>
						) : null}
						{!props.loading && !props.error && !props.jobs.length ? (
							<MailOrganizationHint>
								{txt("还没有导入记录。", "No imports yet.")}
							</MailOrganizationHint>
						) : (
							props.jobs.map((job) => (
								<MailOrganizationRow
									key={job.id}
									actions={
										<MailOrganizationActions>
											<Button
												size="sm"
												variant={
													props.selectedId === job.id ? "secondary" : "outline"
												}
												onClick={() => props.onSelectJob(job.id)}
											>
												{txt("逐条记录", "Entry ledger")}
											</Button>
											{props.canWrite &&
											["FAILED", "BLOCKED", "COMPLETED"].includes(job.status) &&
											!job.storageDeletedAt &&
											!job.cancelRequested ? (
												<Button
													size="sm"
													variant="outline"
													disabled={props.busy}
													onClick={() => setReview({ type: "retry", job })}
												>
													{txt("重试", "Retry")}
												</Button>
											) : null}
											{props.canWrite && !job.storageDeletedAt ? (
												<Button
													size="sm"
													variant="outline"
													disabled={
														props.busy ||
														(job.cancelRequested &&
															["RUNNING", "UPLOADING"].includes(job.status))
													}
													onClick={() =>
														setReview({
															type: [
																"RUNNING",
																"UPLOADING",
																"PENDING",
															].includes(job.status)
																? "cancel"
																: "cleanup",
															job,
														})
													}
												>
													{["RUNNING", "UPLOADING", "PENDING"].includes(
														job.status,
													)
														? txt("取消任务", "Cancel job")
														: txt("清理原文件", "Clean up source")}
												</Button>
											) : null}
										</MailOrganizationActions>
									}
								>
									<MailImportFilename>{job.filename}</MailImportFilename>
									<MailOrganizationActions>
										<Badge
											variant={
												["FAILED", "BLOCKED"].includes(job.status)
													? "destructive"
													: "secondary"
											}
										>
											{state(job.status)}
										</Badge>
										<span>{bytes(Number(job.size), props.locale)}</span>
										{job.cancelRequested &&
										["RUNNING", "UPLOADING"].includes(job.status) ? (
											<span>
												{txt(
													"等待当前条目完成后取消",
													"Cancelling after the current entry",
												)}
											</span>
										) : null}
									</MailOrganizationActions>
									<span>
										{txt("已发现", "Discovered")} {job.total} ·{" "}
										{txt("已导入", "Imported")} {job.imported} ·{" "}
										{txt("重复", "Duplicates")} {job.duplicates} ·{" "}
										{txt("失败", "Failed")} {job.failed}
										{job.pending
											? ` · ${txt("待处理", "Pending")} ${job.pending}`
											: ""}
									</span>
									{job.status === "RUNNING" ? (
										<MailOrganizationHint>
											{txt(
												"仍在扫描文件，条目总数会继续增加。",
												"The file is still being scanned. The discovered total can increase.",
											)}
										</MailOrganizationHint>
									) : null}
									<MailOrganizationHint>
										{job.storageDeletedAt
											? txt(
													"原文件已清理 · 已验证服务器删除",
													"Source cleaned up · Server deletion verified",
												)
											: txt(
													"原文件仍保留，可重试或手动清理",
													"Source file retained for retry or manual cleanup",
												)}
									</MailOrganizationHint>
									{job.lastError ? (
										<Alert variant="destructive">
											<AlertDescription>{job.lastError}</AlertDescription>
										</Alert>
									) : null}
								</MailOrganizationRow>
							))
						)}
						{props.historyPage ? (
							<MailOrganizationActions>
								<Button
									variant="outline"
									size="sm"
									disabled={
										props.busy ||
										props.historyLoading ||
										!props.canPreviousHistory
									}
									onClick={() => {
										setReview(null);
										props.onPreviousHistory?.();
									}}
								>
									{txt("上一页任务", "Previous imports")}
								</Button>
								<MailOrganizationHint>
									{txt("任务第", "Import page ")}
									{props.historyPage}
									{txt("页", "")}
								</MailOrganizationHint>
								<Button
									variant="outline"
									size="sm"
									disabled={
										props.busy || props.historyLoading || !props.canNextHistory
									}
									onClick={() => {
										setReview(null);
										props.onNextHistory?.();
									}}
								>
									{txt("下一页任务", "Next imports")}
								</Button>
							</MailOrganizationActions>
						) : null}
						{selected ? (
							<MailImportLedger>
								<strong>
									{txt("逐条记录", "Entry ledger")} · {selected.filename}
								</strong>
								{props.ledgerError ? (
									<Alert variant="destructive">
										<AlertDescription>{props.ledgerError}</AlertDescription>
									</Alert>
								) : props.ledgerLoading ? (
									<MailOrganizationHint>
										<Spinner /> {txt("正在读取…", "Loading…")}
									</MailOrganizationHint>
								) : !props.entries.length ? (
									<MailOrganizationHint>
										{txt(
											"尚未发现邮件条目。",
											"No message entries discovered yet.",
										)}
									</MailOrganizationHint>
								) : (
									props.entries.map((entry) => (
										<MailOrganizationRow key={entry.id}>
											<MailImportFilename>
												{entry.ordinal + 1}. {entry.entryKey}
											</MailImportFilename>
											<Badge
												variant={
													entry.status === "FAILED"
														? "destructive"
														: "secondary"
												}
											>
												{state(entry.status)}
											</Badge>
											{entry.rfcMessageId ? (
												<MailOrganizationHint>
													{entry.rfcMessageId}
												</MailOrganizationHint>
											) : null}
											{entry.error ? (
												<Alert variant="destructive">
													<AlertDescription>{entry.error}</AlertDescription>
												</Alert>
											) : null}
										</MailOrganizationRow>
									))
								)}
								<MailOrganizationActions>
									<Button
										variant="outline"
										size="sm"
										disabled={!props.canPrevious || props.ledgerLoading}
										onClick={props.onPrevious}
									>
										{txt("上一页", "Previous")}
									</Button>
									<Button
										variant="outline"
										size="sm"
										disabled={!props.canNext || props.ledgerLoading}
										onClick={props.onNext}
									>
										{txt("下一页", "Next")}
									</Button>
								</MailOrganizationActions>
							</MailImportLedger>
						) : null}
					</MailOrganizationStack>
					<DialogFooter>
						<Button
							variant="outline"
							disabled={props.uploadProgress !== null}
							onClick={() => props.onOpenChange(false)}
						>
							{txt("关闭", "Close")}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			<AlertDialog
				open={reviewOpen}
				onOpenChange={(open) => {
					if (!open) setReview(null);
				}}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>{reviewTitle}</AlertDialogTitle>
						<AlertDialogDescription>
							{reviewedJob
								? `${reviewedJob.filename} · ${props.accounts.find((row) => row.id === reviewedJob.mailboxAccountId)?.email ?? txt("个人归档", "Personal archive")} · ${txt("已导入", "Imported")} ${reviewedJob.imported} · ${txt("个人规则", "Personal rules")}: ${reviewedJob.options.skipRules ? txt("关闭", "off") : txt("开启", "on")} · ${txt("自动化", "Automation")}: ${reviewedJob.options.skipAutomation ? txt("关闭", "off") : txt("开启", "on")}。 `
								: ""}
							{reviewDescription}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>{txt("返回", "Back")}</AlertDialogCancel>
						<AlertDialogAction
							disabled={review !== "abort" && (props.busy || !reviewedJob)}
							onClick={(event) => {
								event.preventDefault();
								void confirmReview();
							}}
						>
							{txt("确认", "Confirm")}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}

export function MailImportDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const access = useAccess();
	const userId = access.permission?.userId;
	return (
		<MailImportSession
			key={`${userId ?? "unavailable"}:${open ? "open" : "closed"}`}
			userId={userId}
			canRead={access.can("mail", "read")}
			canWrite={access.can("mail", "update")}
			open={open}
			onOpenChange={onOpenChange}
		/>
	);
}

function MailImportSession({
	open,
	onOpenChange,
	userId,
	canRead,
	canWrite,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	userId: string | undefined;
	canRead: boolean;
	canWrite: boolean;
}) {
	const { language, locale } = useLanguage();
	const trpc = useTRPC();
	const queries = useQueryClient();
	const cache = useCrmCache();
	const [selectedId, setSelectedId] = useState<string>();
	const [cursors, setCursors] = useState<number[]>([]);
	const [jobCursors, setJobCursors] = useState<string[]>([]);
	const [historyGeneration, setHistoryGeneration] = useState(0);
	const [uploadProgress, setUploadProgress] = useState<number | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [accessDenied, setAccessDenied] = useState(false);
	const uploadRequest = useRef<XMLHttpRequest | null>(null);
	const organizationOptions = trpc.mailOrganization.list.queryOptions();
	const organization = useQuery({
		...organizationOptions,
		queryKey: importQueryKey(organizationOptions.queryKey, userId),
		enabled: open && !!userId && canRead,
		staleTime: 0,
		refetchOnMount: "always",
		retry: false,
	});
	const jobOptions = trpc.mailImport.listPage.queryOptions({
		cursor: jobCursors.at(-1),
		limit: 20,
	});
	const jobs = useQuery({
		...jobOptions,
		queryKey: importHistoryQueryKey(
			jobOptions.queryKey,
			userId,
			historyGeneration,
		),
		enabled: open && !!userId && canRead,
		refetchInterval: open ? 3000 : false,
		staleTime: 0,
		refetchOnMount: "always",
		retry: false,
	});
	const sources = currentImportSources(
		{ open, userId, canRead, accessDenied, organization, jobs },
		organization.data,
		jobs.data?.items,
	);
	const candidateJobs = sources?.jobs ?? [];
	const selection = selectedId
		? candidateJobs.find((job) => job.id === selectedId)?.id
		: candidateJobs[0]?.id;
	const ledgerOptions = trpc.mailImport.entries.queryOptions({
		id: selection ?? "",
		limit: 20,
		cursor: cursors.at(-1),
	});
	const ledger = useQuery({
		...ledgerOptions,
		queryKey: importQueryKey(ledgerOptions.queryKey, userId),
		enabled: !!sources && !!selection,
		refetchInterval: open ? 3000 : false,
		staleTime: 0,
		refetchOnMount: "always",
		retry: false,
	});
	const renderSources = importAccessDenied(ledger.error) ? undefined : sources;
	const visibleJobs = renderSources?.jobs ?? [];
	const visibleLedger = currentImportLedger(ledger, ledger.data, selection);
	const writable = !!renderSources && canWrite && !ledger.isError;
	const cancel = useMutation(trpc.mailImport.cancel.mutationOptions());
	const retry = useMutation(trpc.mailImport.retry.mutationOptions());
	const busy = uploadProgress !== null || cancel.isPending || retry.isPending;
	function historyPage(next: string[]) {
		setJobCursors(next);
		setSelectedId(undefined);
		setCursors([]);
		setHistoryGeneration((value) => value + 1);
		setError(null);
	}
	async function refresh(restoreAccess = false) {
		if (restoreAccess) {
			historyPage([]);
			setAccessDenied(false);
		}
		await Promise.all([
			cache.mailImport(),
			queries.invalidateQueries({
				queryKey: trpc.mailOrganization.list.queryKey(),
			}),
		]);
	}
	async function action(review: ImportReviewAction) {
		if (!currentImportReview(visibleJobs, review, writable)) return;
		setError(null);
		try {
			await (review.type === "retry" ? retry : cancel).mutateAsync({
				id: review.job.id,
				version: review.job.version,
			});
			await refresh();
		} catch (value) {
			if (importAccessDenied(value)) setAccessDenied(true);
			setError(value instanceof Error ? value.message : String(value));
			await queries.invalidateQueries({ queryKey: trpc.mailImport.pathKey() });
		}
	}
	async function upload(file: File, options: ImportOptions) {
		if (
			uploadRequest.current ||
			!validImportTarget(
				writable,
				renderSources?.organization.accounts ?? [],
				renderSources?.organization.folders ?? [],
				options,
			)
		)
			return;
		setError(null);
		setUploadProgress(0);
		try {
			const id = await new Promise<string>((resolve, reject) => {
				const request = new XMLHttpRequest();
				uploadRequest.current = request;
				request.open(
					"POST",
					`/api/mail/imports/upload?options=${encodeURIComponent(JSON.stringify(options))}`,
				);
				request.withCredentials = true;
				request.upload.onprogress = (event) => {
					if (event.lengthComputable)
						setUploadProgress(
							Math.min(100, Math.floor((event.loaded / event.total) * 100)),
						);
				};
				request.onerror = () =>
					reject(
						new Error(
							language !== "en"
								? localizeUiText(language, "上传连接失败，请检查 API 与网络。")
								: "Upload connection failed. Check the API and network.",
						),
					);
				request.onabort = () =>
					reject(
						new Error(
							language !== "en"
								? localizeUiText(
										language,
										"上传已取消，服务器正在清理部分文件。",
									)
								: "Upload cancelled. The server is cleaning up the partial file.",
						),
					);
				request.onload = () => {
					try {
						const response: unknown = JSON.parse(request.responseText);
						if (!response || typeof response !== "object")
							throw new Error("Invalid import response.");
						if (request.status < 200 || request.status >= 300)
							throw Object.assign(
								new Error(
									"message" in response && typeof response.message === "string"
										? response.message
										: `Upload failed (${request.status}).`,
								),
								{ status: request.status },
							);
						if (!("id" in response) || typeof response.id !== "string")
							throw new Error("Import job ID is missing.");
						resolve(response.id);
					} catch (value) {
						reject(value);
					}
				};
				const form = new FormData();
				form.append("file", file);
				request.send(form);
			});
			historyPage([]);
			setSelectedId(id);
			setCursors([]);
		} catch (value) {
			if (importAccessDenied(value)) setAccessDenied(true);
			setError(value instanceof Error ? value.message : String(value));
		} finally {
			uploadRequest.current = null;
			setUploadProgress(null);
			await refresh();
		}
	}
	return (
		<MailImportDialogView
			key={renderSources ? "available" : "unavailable"}
			open={open}
			onOpenChange={(value) => {
				if (!value) void cache.mailImport();
				onOpenChange(value);
			}}
			language={language}
			locale={locale}
			accounts={renderSources?.organization.accounts ?? []}
			folders={renderSources?.organization.folders ?? []}
			jobs={visibleJobs}
			historyPage={jobCursors.length + 1}
			historyLoading={jobs.isFetching && !renderSources}
			canPreviousHistory={
				!!renderSources && !jobs.isFetching && jobCursors.length > 0
			}
			canNextHistory={
				!!renderSources && !jobs.isFetching && !!jobs.data?.nextCursor
			}
			onPreviousHistory={() => {
				if (renderSources && !jobs.isFetching && jobCursors.length)
					historyPage(jobCursors.slice(0, -1));
			}}
			onNextHistory={() => {
				const next = jobs.data?.nextCursor;
				if (renderSources && !jobs.isFetching && next)
					historyPage([...jobCursors, next]);
			}}
			selectedId={ledger.isError ? undefined : selection}
			onSelectJob={(id) => {
				setSelectedId(id);
				setCursors([]);
			}}
			entries={visibleLedger?.items ?? []}
			ledgerLoading={!!selection && ledger.isFetching}
			ledgerError={ledger.error?.message}
			canPrevious={!!visibleLedger && cursors.length > 0}
			canNext={visibleLedger?.nextCursor !== undefined}
			onPrevious={() => {
				if (visibleLedger) setCursors((values) => values.slice(0, -1));
			}}
			onNext={() => {
				const next = visibleLedger?.nextCursor;
				if (next !== undefined) setCursors((values) => [...values, next]);
			}}
			loading={jobs.isLoading || organization.isLoading}
			error={
				error ??
				jobs.error?.message ??
				organization.error?.message ??
				ledger.error?.message
			}
			canWrite={writable}
			busy={busy}
			uploadProgress={uploadProgress}
			onUpload={upload}
			onAbortUpload={() => uploadRequest.current?.abort()}
			onAction={action}
			onRefresh={() => {
				void refresh(true);
			}}
		/>
	);
}

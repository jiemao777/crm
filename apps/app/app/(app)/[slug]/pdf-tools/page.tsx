"use client";

import type {
	PdfEditDocumentInput,
	PdfEditElement,
} from "@crm/db/pdf-tools-contracts";
import { PDF_PAGE_PLAN_MAX_SOURCES } from "@crm/db/pdf-tools-contracts";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@crm/ui/components/card";
import { Checkbox } from "@crm/ui/components/checkbox";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { AttachmentPreview } from "@/components/attachment-preview";
import {
	PageShell,
	PageShellHeader,
	PageShellTitle,
} from "@/components/page-shell";
import {
	ConvertDialog,
	ConvertJobStatus,
	isConvertJobActive,
	OfficeUploadButton,
	type PdfConvertJob,
	type PhaseThreeApi,
	pdfConvertArtifactUrl,
} from "@/components/pdf-convert";
import { OcrAction } from "@/components/pdf-editor/ocr-action";
import { OcrDialog } from "@/components/pdf-editor/ocr-dialog";
import { PdfEditor } from "@/components/pdf-editor/pdf-editor";
import {
	failureMessage,
	fileUrl,
	usePdfCapabilities,
} from "@/components/pdf-editor/pdf-tool-client";
import { pdfToolErrorMessage } from "@/components/pdf-editor/pdf-tool-errors";
import { PdfUpload } from "@/components/pdf-editor/pdf-upload";
import {
	type FormValues,
	phaseFourClient,
} from "@/components/pdf-editor/phase-four-client";
import { SealLibraryManager } from "@/components/pdf-editor/seal-library";
import { Organizer, SplitView } from "@/components/pdf-organizer/organizer";
import type { SourceFile } from "@/components/pdf-organizer/page-plan";
import { pageOperations } from "@/components/pdf-organizer/phase-two-client";
import { useLanguage } from "@/lib/i18n";
import { useCrmCache } from "@/lib/trpc/cache";
import { useTRPC, useTRPCClient } from "@/lib/trpc/client";
import { useAccess } from "@/lib/use-access";

type EditSession = {
	fileId: string;
	sha256: string;
	elements: PdfEditElement[];
	formValues?: FormValues;
	flattenForm?: boolean;
	name: string;
	draftKey: string;
};

type ConvertTarget = {
	id: string;
	name: string;
	sha256: string;
	pageCount: number;
};

export default function PdfToolsPage() {
	const { t, language, locale } = useLanguage();
	const capabilities = usePdfCapabilities();
	const access = useAccess();
	const trpc = useTRPC();
	const client = useTRPCClient();
	const api = client.pdfTools;
	const phaseFour = useMemo(() => phaseFourClient(client), [client]);
	const features = capabilities.data;
	const operations = pageOperations(api, () =>
		window.confirm(pdfToolErrorMessage("PDF_SIGNED", language)),
	);
	const { pdfFiles: refresh, pdfSourceAttachments } = useCrmCache();
	const list = useInfiniteQuery(
		trpc.pdfTools.list.infiniteQueryOptions(
			{ limit: 50 },
			{
				enabled: !!capabilities.data?.enabled,
				refetchInterval: (query) =>
					query.state.data?.pages.some((page) =>
						page.items.some((file) => file.ocrPending),
					)
						? 3000
						: false,
				getNextPageParam: (page) => page.nextCursor ?? undefined,
			},
		),
	);
	async function download(id: string, name: string) {
		const response = await fetch(fileUrl(id));
		if (!response.ok) {
			throw new Error(
				(await response.json().catch(() => null))?.code ??
					"PDF preview unavailable",
			);
		}
		const contentType =
			response.headers.get("content-type")?.toLowerCase() ?? "";
		let bytes: Uint8Array<ArrayBuffer>;
		if (contentType.includes("application/json")) {
			const result: { data?: unknown } = await response.json();
			if (typeof result.data !== "string")
				throw new Error("Invalid PDF preview");
			const decoded = Uint8Array.from(atob(result.data), (character) =>
				character.charCodeAt(0),
			);
			bytes = new Uint8Array(decoded.buffer.slice(0));
		} else {
			bytes = new Uint8Array(await response.arrayBuffer());
		}
		const url = URL.createObjectURL(
			new Blob([bytes], { type: "application/pdf" }),
		);
		const link = document.createElement("a");
		link.href = url;
		link.download = name;
		link.hidden = true;
		document.body.append(link);
		link.click();
		link.remove();
		setTimeout(() => URL.revokeObjectURL(url), 60000);
		await refresh();
	}
	const [ocrFile, setOcrFile] = useState<SourceFile | null>(null);
	const [ocrOpen, setOcrOpen] = useState(false);
	const [session, setSession] = useState<EditSession | null>(null);
	const fileId = session?.fileId;
	const images = useQuery({
		queryKey: ["pdf-tools", fileId, session?.sha256, "images"],
		enabled: false,
		queryFn: () => phaseFour.pageImages(fileId!),
	});
	const fields = useQuery({
		queryKey: ["pdf-tools", fileId, "fields"],
		enabled: !!fileId && features?.forms,
		queryFn: () => phaseFour.formFields(fileId!),
	});
	const [workspace, setWorkspace] = useState<{
		files: SourceFile[];
		split: boolean;
	} | null>(null);
	const [selectedFiles, setSelectedFiles] = useState<string[]>([]);
	function openPages(files: SourceFile[], split = false) {
		setError("");
		setMessage("");
		setWorkspace({ files, split });
	}
	const [message, setMessage] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const lock = useRef(false);
	const [editingUnavailable, setEditingUnavailable] = useState(false);
	const [convertFile, setConvertFile] = useState<ConvertTarget | null>(null);
	const convertCapabilities = useQuery(
		trpc.pdfToolsConvert.capabilities.queryOptions(undefined, {
			enabled: !!capabilities.data?.enabled,
			staleTime: 60000,
		}),
	);
	const convert = convertCapabilities.data;
	const convertReady =
		!!convert &&
		(convert.exportImages ||
			convert.compress ||
			convert.encrypt ||
			convert.decrypt ||
			convert.pdfToDocx);
	const convertApi = useMemo<PhaseThreeApi>(
		() => ({
			capabilities: () => client.pdfToolsConvert.capabilities.query(),
			startExportImages: (input) =>
				client.pdfToolsConvert.startExportImages.mutate(input),
			startCompress: (input) =>
				client.pdfToolsConvert.startCompress.mutate(input),
			startEncrypt: (input) =>
				client.pdfToolsConvert.startEncrypt.mutate(input),
			startDecrypt: (input) =>
				client.pdfToolsConvert.startDecrypt.mutate(input),
			startPdfToDocx: (input) =>
				client.pdfToolsConvert.startPdfToDocx.mutate(input),
			jobStatus: (jobId) => client.pdfToolsConvert.jobStatus.query({ jobId }),
			listJobs: () => client.pdfToolsConvert.listJobs.query(),
			cancelJob: (jobId) => client.pdfToolsConvert.cancelJob.mutate({ jobId }),
			uploadOffice: async (file) => {
				const body = new FormData();
				body.append("file", file);
				const response = await fetch("/api/pdf-tools/convert/office", {
					method: "POST",
					body,
				});
				if (!response.ok) {
					const payload: unknown = await response.json().catch(() => null);
					if (payload && typeof payload === "object" && "code" in payload)
						throw payload;
					throw new Error("CONVERT_FAILED");
				}
				const payload = (await response.json().catch(() => null)) as {
					jobId?: unknown;
				} | null;
				if (!payload || typeof payload.jobId !== "string")
					throw new Error("CONVERT_FAILED");
				return { jobId: payload.jobId };
			},
			artifactDownloadUrl: pdfConvertArtifactUrl,
		}),
		[client],
	);
	const convertJobs = useQuery(
		trpc.pdfToolsConvert.listJobs.queryOptions(undefined, {
			enabled: !!convert,
			refetchInterval: (query) =>
				query.state.data?.items.some((job) => isConvertJobActive(job.status))
					? 1500
					: false,
		}),
	);
	const trackedConvertJobs = useMemo(() => {
		const now = Date.now();
		return (convertJobs.data?.items ?? [])
			.filter(
				(job: PdfConvertJob) =>
					isConvertJobActive(job.status) ||
					(job.finishedAt !== undefined &&
						job.finishedAt !== null &&
						now - Date.parse(job.finishedAt) < 5 * 60_000),
			)
			.slice(0, 4);
	}, [convertJobs.data]);
	const notifiedConvertJobs = useRef(new Set<string>());
	const convertMountedAt = useRef(Date.now());
	useEffect(() => {
		let created = false;
		for (const job of convertJobs.data?.items ?? []) {
			if (job.status !== "completed" || !job.resultFileId) continue;
			if (notifiedConvertJobs.current.has(job.jobId)) continue;
			const finished = job.finishedAt ? Date.parse(job.finishedAt) : NaN;
			if (
				!Number.isFinite(finished) ||
				finished < convertMountedAt.current - 5000
			)
				continue;
			notifiedConvertJobs.current.add(job.jobId);
			created = true;
		}
		if (created) {
			setMessage("转换完成，文件列表已更新。");
			void refresh();
		}
	}, [convertJobs.data, refresh]);

	async function run(operation: () => Promise<void>) {
		if (lock.current) return;
		lock.current = true;
		setBusy(true);
		setError("");
		setMessage("");
		try {
			await operation();
		} catch (cause) {
			if (!(cause instanceof DOMException && cause.name === "AbortError"))
				setError(failureMessage(cause, language));
		} finally {
			lock.current = false;
			setBusy(false);
		}
	}

	async function save(edits: PdfEditDocumentInput, redactDpi?: number) {
		if (!session) return;
		setError("");
		const input = {
			fileId: session.fileId,
			baseSha256: session.sha256,
			edits,
			redactDpi,
		};
		try {
			await operations.saveEdits(input);
		} catch (cause) {
			if (
				cause instanceof Error &&
				cause.message === "PDF_EDITING_UNAVAILABLE"
			) {
				setEditingUnavailable(true);
				void capabilities.refetch();
			}
			if (
				cause instanceof Error &&
				["REDACTION_UNAVAILABLE", "SEAL_FORBIDDEN"].includes(cause.message)
			)
				void capabilities.refetch();
			throw cause;
		}
		setSession(null);
		setMessage(t("pdfTools.saved"));
		await refresh();
	}

	if (capabilities.isPending) return <p role="status">{t("common.loading")}</p>;
	if (capabilities.isError || !capabilities.data?.enabled)
		return (
			<p role="alert">{pdfToolErrorMessage("PDF_TOOL_DISABLED", language)}</p>
		);
	const available = capabilities.data;
	if (session)
		return (
			<PdfEditor
				sealsAvailable={
					available.seals && access.can("settings", "use_company_seal")
				}
				redactionAvailable={available.redaction}
				fileName={session.name}
				pdfUrl={fileUrl(session.fileId) + "?preview=1"}
				draftKey={session.draftKey}
				initialElements={session.elements}
				initialFormValues={session.formValues}
				initialFlattenForm={session.flattenForm}
				readLine={(o, signal) =>
					api.recognizeLine.mutate(
						{
							fileId: session.fileId,
							baseSha256: session.sha256,
							page: o.page,
							imageId: o.imageId,
							box: { x: o.x, y: o.y, width: o.width, height: o.height },
						},
						{ signal },
					)
				}
				sourceKey={session.fileId + ":" + session.sha256}
				loadPreview={(page, removals, signal) =>
					api.removalPreview.mutate(
						{
							fileId: session.fileId,
							baseSha256: session.sha256,
							page,
							removals,
						},
						{ signal },
					)
				}
				loadObjects={(page) =>
					api.pageObjects.query({
						fileId: session.fileId,
						baseSha256: session.sha256,
						page,
					})
				}
				loadImages={async () => {
					if (images.data) return images.data;
					const result = await images.refetch({ throwOnError: true });
					return result.data!;
				}}
				removeImageAvailable={features?.removeImage}
				images={features?.removeImage ? images.data : undefined}
				imageLoadError={images.isError}
				refreshImages={() => void images.refetch()}
				form={features?.forms ? fields.data : undefined}
				formLoadError={features?.forms && fields.isError}
				refreshForm={() => void fields.refetch()}
				library={features?.signatures ? phaseFour.signatures : undefined}
				onSave={save}
				onClose={() => {
					void refresh();
					setSession(null);
					setError("");
				}}
			/>
		);

	if (workspace && available.organize) {
		const common = {
			files: workspace.files,
			error,
			busy,
			onClose: () => {
				setWorkspace(null);
				setError("");
			},
		};
		async function finished(notice: string) {
			setSelectedFiles([]);
			setWorkspace(null);
			setMessage(notice);
			await refresh().catch(() => setError(t("pdfTools.refreshFailed")));
		}
		if (workspace.split)
			return (
				<SplitView
					{...common}
					onSave={(build) =>
						void run(async () => {
							const result = await operations.split(build());
							await finished(
								t("pdfPlan.splitSaved", { count: result.files.length }),
							);
						})
					}
				/>
			);
		return (
			<Organizer
				{...common}
				onSave={(build) =>
					void run(async () => {
						const input = build();
						await operations.organize(input);
						await finished(t("pdfTools.saved"));
					})
				}
			/>
		);
	}
	const rows = list.data?.pages.flatMap((page) => page.items) ?? [];
	const mergeFiles = selectedFiles.flatMap(
		(id) => rows.find((file) => file.id === id) ?? [],
	);
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellTitle>{t("nav.pdfTools")}</PageShellTitle>
			</PageShellHeader>
			{trackedConvertJobs.length > 0 && (
				<ConvertJobStatus
					jobs={trackedConvertJobs}
					api={convertApi}
					onRefresh={() => void refresh()}
				/>
			)}
			{available.manageSeals &&
				["admin", "owner"].includes(access.permission?.systemRole ?? "") && (
					<SealLibraryManager />
				)}
			{ocrFile && (
				<OcrDialog
					key={ocrFile.id}
					file={ocrFile}
					open={ocrOpen}
					onClose={() => setOcrOpen(false)}
					refresh={refresh}
				/>
			)}
			{convertFile && convert && (
				<ConvertDialog
					key={convertFile.id}
					open={!!convertFile}
					onOpenChange={(open) => {
						if (!open) setConvertFile(null);
					}}
					file={convertFile}
					capabilities={convert}
					api={convertApi}
					onPdfCreated={() => {
						setMessage("转换完成，文件列表已更新。");
						void refresh();
					}}
				/>
			)}
			<PdfUpload maxBytes={capabilities.data.maxBytes} onUploaded={refresh} />
			<Card>
				<CardHeader>
					<CardTitle>{t("pdfTools.files")}</CardTitle>
					<CardDescription>
						{t("pdfTools.retention", { days: capabilities.data.retentionDays })}
					</CardDescription>
				</CardHeader>
				<CardContent>
					<div className="flex flex-wrap items-center gap-2">
						{available.organize && rows.length > 1 && (
							<>
								<Button
									variant="outline"
									aria-label={t("pdfPlan.merge")}
									disabled={
										busy ||
										mergeFiles.length < 2 ||
										mergeFiles.length > PDF_PAGE_PLAN_MAX_SOURCES
									}
									onClick={() => openPages(mergeFiles)}
								>
									{t("pdfPlan.merge")} ({mergeFiles.length})
								</Button>
								{mergeFiles.length > PDF_PAGE_PLAN_MAX_SOURCES && (
									<p role="alert">
										{t("pdfPlan.sourceLimit", {
											count: PDF_PAGE_PLAN_MAX_SOURCES,
										})}
									</p>
								)}
							</>
						)}
						{convert?.officeToPdf && (
							<OfficeUploadButton
								enabled
								onUpload={convertApi.uploadOffice}
								onJobStarted={() => void convertJobs.refetch()}
							/>
						)}
					</div>
					{message && <p role="status">{message}</p>}
					{error && <p role="alert">{error}</p>}
					{list.isPending ? (
						<p role="status">{t("common.loading")}</p>
					) : list.isError ? (
						<p role="alert">
							{failureMessage(list.error, language)}{" "}
							<Button variant="outline" onClick={() => void list.refetch()}>
								{t("common.retry")}
							</Button>
						</p>
					) : rows.length === 0 ? (
						<p>{t("pdfTools.empty")}</p>
					) : (
						<SimpleTable
							columns={[
								...(available.organize
									? [{ header: t("pdfPlan.select") }]
									: []),
								...columnKeys.map((key) => ({ header: t(key) })),
							]}
						>
							{rows.map((file) => {
								const email =
									file.sourceKind === "emailAttachment" ||
									file.attachmentKind === "emailAttachment";
								const source = email
									? t("pdfEditor.email")
									: file.attachmentKind === "customerDocument"
										? t("pdfTools.customer")
										: file.attachmentKind === "supplierDocument"
											? t("pdfTools.supplier")
											: file.attachmentKind === "paymentRequestDocument"
												? t("pdfTools.payment")
												: file.sourceKind === "convert"
													? "格式转换"
													: file.sourceKind === "organize" ||
															file.sourceKind === "split"
														? t(`pdfPlan.${file.sourceKind}`)
														: t("pdfTools.local");
								return (
									<SimpleTableRow key={file.id}>
										{available.organize && (
											<TableCell>
												<Checkbox
													checked={selectedFiles.includes(file.id)}
													disabled={busy}
													aria-label={t("pdfPlan.selectFile", {
														name: file.name,
													})}
													onCheckedChange={(on) =>
														setSelectedFiles((ids) =>
															on
																? [...ids, file.id]
																: ids.filter((id) => id !== file.id),
														)
													}
												/>
											</TableCell>
										)}
										<TableCell>{file.name}</TableCell>
										<TableCell>
											{source}
											{(file.attachmentKind || email) &&
												(file.sourceLabel || file.sourceDocumentId) &&
												" · " + (file.sourceLabel ?? file.sourceDocumentId)}
										</TableCell>
										<TableCell>{file.pageCount}</TableCell>
										<TableCell>
											{new Intl.NumberFormat(locale, {
												style: "unit",
												unit: "kilobyte",
												maximumFractionDigits: 1,
											}).format(file.byteSize / 1000)}
										</TableCell>
										<TableCell>
											{new Date(file.lastUsedAt).toLocaleString(locale)}
										</TableCell>
										<TableCell>
											{file.parent?.name ??
												(file.sourceKind === "edit"
													? t("pdfTools.parentGone")
													: "—")}
										</TableCell>
										<TableCell>
											{available.organize &&
												(["organize", "split"] as const).map((key) => (
													<Button
														key={key}
														variant="ghost"
														size="sm"
														aria-label={t(`pdfPlan.${key}`)}
														disabled={busy}
														onClick={() => openPages([file], key === "split")}
													>
														{t(`pdfPlan.${key}`)}
													</Button>
												))}
											<OcrAction
												available={available.ocr || file.ocrPending}
												label={t(
													file.ocrPending
														? "pdfOcr.viewStatus"
														: "pdfOcr.title",
												)}
												onOpen={() => {
													setOcrFile(file);
													setOcrOpen(true);
												}}
											/>
											{convertReady && (
												<Button
													size="sm"
													variant="ghost"
													disabled={busy}
													onClick={() =>
														setConvertFile({
															id: file.id,
															name: file.name,
															sha256: file.sha256,
															pageCount: file.pageCount,
														})
													}
												>
													格式转换与压缩
												</Button>
											)}
											{capabilities.data.editingEnabled &&
												!editingUnavailable && (
													<Button
														size="sm"
														variant="ghost"
														disabled={busy}
														onClick={() =>
															void run(async () => {
																const base = await api.getEditSession.query({
																	fileId: file.id,
																});
																setSession({
																	...base,
																	name: file.name,
																	draftKey:
																		file.sourceKind === "edit" &&
																		base.fileId === file.id
																			? file.id + ":output"
																			: file.id,
																});
															})
														}
													>
														{file.sourceKind === "edit"
															? t("pdfTools.reedit")
															: t("common.edit")}
													</Button>
												)}
											<AttachmentPreview
												filename={file.name}
												label={t("pdfTools.preview")}
												mimeType="application/pdf"
												url={fileUrl(file.id)}
												onPreviewClose={() => void refresh()}
												downloadAction={
													<Button
														size="sm"
														variant="outline"
														disabled={busy}
														onClick={() =>
															void run(() => download(file.id, file.name))
														}
													>
														{t("common.download")}
													</Button>
												}
											/>
											<Button
												size="sm"
												variant="ghost"
												disabled={busy}
												onClick={() =>
													void run(() => download(file.id, file.name))
												}
											>
												{t("common.download")}
											</Button>
											<Button
												size="sm"
												variant="ghost"
												disabled={busy}
												onClick={() =>
													void run(async () => {
														const name = window
															.prompt(t("pdfTools.rename"), file.name)
															?.trim();
														if (!name || name === file.name) return;
														if (name.length > 200) {
															setError(t("pdfTools.nameLimit"));
															return;
														}
														await api.rename.mutate({ fileId: file.id, name });
														await refresh();
													})
												}
											>
												{t("pdfTools.rename")}
											</Button>
											<Button
												size="sm"
												variant="ghost"
												disabled={busy}
												onClick={() =>
													void run(async () => {
														if (
															!window.confirm(
																t("common.deleteConfirm", { name: file.name }),
															)
														)
															return;
														await api.delete.mutate({ fileId: file.id });
														setMessage(
															t("common.deleted", { name: file.name }),
														);
														await refresh();
													})
												}
											>
												{t("common.delete")}
											</Button>
											{!email &&
												file.attachmentKind &&
												file.sourceDocumentId && (
													<Button
														size="sm"
														variant="outline"
														disabled={busy}
														onClick={() =>
															void run(async () => {
																const result = await api.saveBack.mutate({
																	fileId: file.id,
																});
																setMessage(
																	t("pdfTools.returned", { name: result.name }),
																);
																await Promise.all([
																	refresh(),
																	pdfSourceAttachments(),
																]);
															})
														}
													>
														{t("pdfTools.return")}
													</Button>
												)}
										</TableCell>
									</SimpleTableRow>
								);
							})}
						</SimpleTable>
					)}
					{list.hasNextPage && (
						<Button
							variant="outline"
							disabled={list.isFetchingNextPage}
							onClick={() => void list.fetchNextPage()}
						>
							{t("pdfTools.more")}
						</Button>
					)}
				</CardContent>
			</Card>
		</PageShell>
	);
}

const columnKeys = [
	"pdfTools.name",
	"pdfTools.source",
	"pdfTools.pages",
	"pdfTools.size",
	"pdfTools.used",
	"pdfTools.parent",
	"pdfTools.actions",
] as const;

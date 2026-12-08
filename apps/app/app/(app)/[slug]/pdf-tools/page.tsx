"use client";

import type {
	PdfEditDocumentInput,
	PdfEditElement,
} from "@crm/db/pdf-tools-contracts";
import { Button } from "@crm/ui/components/button";
import {
	Card,
	CardHeader,
	CardContent,
	CardTitle,
	CardDescription,
} from "@crm/ui/components/card";
import { SimpleTable, SimpleTableRow } from "@crm/ui/components/simple-table";
import { TableCell } from "@crm/ui/components/table";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { AttachmentPreview } from "@/components/attachment-preview";
import {
	PageShell,
	PageShellHeader,
	PageShellTitle,
} from "@/components/page-shell";
import { useCrmCache } from "@/lib/trpc/cache";
import { PdfEditor } from "@/components/pdf-editor/pdf-editor";
import {
	downloadPdf,
	failureMessage,
	fileUrl,
	usePdfCapabilities,
} from "@/components/pdf-editor/pdf-tool-client";
import { pdfToolErrorMessage } from "@/components/pdf-editor/pdf-tool-errors";
import { PdfUpload } from "@/components/pdf-editor/pdf-upload";
import { useLanguage } from "@/lib/i18n";
import { useTRPC, useTRPCClient } from "@/lib/trpc/client";

type EditSession = {
	fileId: string;
	sha256: string;
	elements: PdfEditElement[];
	name: string;
	draftKey: string;
};

export default function PdfToolsPage() {
	const { t, language, locale } = useLanguage();
	const capabilities = usePdfCapabilities();
	const trpc = useTRPC();
	const api = useTRPCClient().pdfTools;
	const { pdfFiles: refresh, pdfSourceAttachments } = useCrmCache();
	const list = useInfiniteQuery(
		trpc.pdfTools.list.infiniteQueryOptions(
			{ limit: 50 },
			{
				enabled: !!capabilities.data?.enabled,
				getNextPageParam: (page) => page.nextCursor ?? undefined,
			},
		),
	);
	async function download(id: string, name: string) {
		await downloadPdf(id, name);
		await refresh();
	}
	const [session, setSession] = useState<EditSession | null>(null);
	const [message, setMessage] = useState("");
	const [error, setError] = useState("");
	const [busy, setBusy] = useState(false);
	const lock = useRef(false);
	const [editingUnavailable, setEditingUnavailable] = useState(false);

	async function run(operation: () => Promise<void>) {
		if (lock.current) return;
		lock.current = true;
		setBusy(true);
		setError("");
		setMessage("");
		try {
			await operation();
		} catch (cause) {
			setError(failureMessage(cause, language));
		} finally {
			lock.current = false;
			setBusy(false);
		}
	}

	async function save(edits: PdfEditDocumentInput) {
		if (!session) return;
		setError("");
		const input = { fileId: session.fileId, baseSha256: session.sha256, edits };
		try {
			try {
				await api.saveEdits.mutate(input);
			} catch (cause) {
				if (!(cause instanceof Error) || cause.message !== "PDF_SIGNED")
					throw cause;
				if (!window.confirm(pdfToolErrorMessage("PDF_SIGNED", language)))
					throw new DOMException("Cancelled", "AbortError");
				await api.saveEdits.mutate({
					...input,
					acknowledgeSignatureLoss: true,
				});
			}
		} catch (cause) {
			if (
				cause instanceof Error &&
				cause.message === "PDF_EDITING_UNAVAILABLE"
			) {
				setEditingUnavailable(true);
				void capabilities.refetch();
			}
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
	if (session)
		return (
			<PdfEditor
				fileName={session.name}
				pdfUrl={fileUrl(session.fileId) + "?preview=1"}
				draftKey={session.draftKey}
				initialElements={session.elements}
				onSave={save}
				onClose={() => {
					void refresh();
					setSession(null);
					setError("");
				}}
			/>
		);

	const rows = list.data?.pages.flatMap((page) => page.items) ?? [];
	return (
		<PageShell>
			<PageShellHeader>
				<PageShellTitle>{t("nav.pdfTools")}</PageShellTitle>
			</PageShellHeader>
			<PdfUpload maxBytes={capabilities.data.maxBytes} onUploaded={refresh} />
			<Card>
				<CardHeader>
					<CardTitle>{t("pdfTools.files")}</CardTitle>
					<CardDescription>
						{t("pdfTools.retention", { days: capabilities.data.retentionDays })}
					</CardDescription>
				</CardHeader>
				<CardContent>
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
							columns={columnKeys.map((key) => ({ header: t(key) }))}
						>
							{rows.map((file) => {
								const source =
									file.attachmentKind === "customerDocument"
										? t("pdfTools.customer")
										: file.attachmentKind === "supplierDocument"
											? t("pdfTools.supplier")
											: file.attachmentKind === "paymentRequestDocument"
												? t("pdfTools.payment")
												: t("pdfTools.local");
								return (
									<SimpleTableRow key={file.id}>
										<TableCell>{file.name}</TableCell>
										<TableCell>
											{source}
											{file.attachmentKind &&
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
																	draftKey: file.id,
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
											{file.attachmentKind && file.sourceDocumentId && (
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

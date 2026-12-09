"use client";

import { Button } from "@crm/ui/components/button";
import { useMountEffect } from "@crm/ui/hooks/use-mount-effect";
import type {
	PDFDocumentLoadingTask,
	PDFDocumentProxy,
	RenderTask,
} from "pdfjs-dist";
import { useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { localizeUiText } from "@/lib/ui-text";

async function loadPdfBytes(url: string, signal: AbortSignal) {
	const endpoint = new URL(url, window.location.origin);
	endpoint.searchParams.set("preview", "1");
	endpoint.searchParams.set("format", "base64");
	const response = await fetch(endpoint, { signal });
	if (!response.ok)
		throw new Error(
			(await response.json().catch(() => null))?.code ??
				"PDF preview unavailable",
		);
	const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
	if (contentType.includes("application/json")) {
		const result: { data?: unknown } = await response.json();
		if (typeof result.data !== "string") throw new Error("Invalid PDF preview");
		return Uint8Array.from(atob(result.data), (character) =>
			character.charCodeAt(0),
		);
	}
	return new Uint8Array(await response.arrayBuffer());
}

async function loadPdfDocument(url: string, signal: AbortSignal) {
	const [{ getDocument, GlobalWorkerOptions }, data] = await Promise.all([
		import("pdfjs-dist"),
		loadPdfBytes(url, signal),
	]);
	signal.throwIfAborted();
	GlobalWorkerOptions.workerSrc = new URL(
		"pdfjs-dist/build/pdf.worker.min.mjs",
		import.meta.url,
	).href;
	return getDocument({
		data,
		enableXfa: false,
	});
}

function PdfPreviewStatus({ failed }: { failed: boolean }) {
	const { language, t } = useLanguage();
	return (
		<p className="p-6 text-center text-sm text-muted-foreground" role="status">
			{failed
				? localizeUiText(
						language,
						"PDF 预览加载失败，可尝试下载。",
						"Unable to load the PDF preview. Try downloading it.",
					)
				: t("common.loading")}
		</p>
	);
}

function PdfPage({
	document,
	pageNumber,
	filename,
}: {
	document: PDFDocumentProxy;
	pageNumber: number;
	filename: string;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [status, setStatus] = useState<"loading" | "ready" | "failed">(
		"loading",
	);
	useMountEffect(() => {
		let closed = false;
		let renderTask: RenderTask | undefined;
		async function render() {
			const page = await document.getPage(pageNumber);
			const canvas = canvasRef.current;
			if (closed || !canvas) return;
			const size = page.getViewport({ scale: 1 });
			const viewport = page.getViewport({
				scale: Math.min(2, 1800 / Math.max(size.width, size.height)),
			});
			canvas.width = Math.ceil(viewport.width);
			canvas.height = Math.ceil(viewport.height);
			renderTask = page.render({ canvas, viewport });
			await renderTask.promise;
			if (!closed) setStatus("ready");
		}
		void render().catch(() => {
			if (!closed) setStatus("failed");
		});
		return () => {
			closed = true;
			renderTask?.cancel();
		};
	});
	return (
		<div
			className="min-h-0 overflow-auto rounded-md bg-muted p-2"
			aria-busy={status === "loading"}
		>
			{status !== "ready" && <PdfPreviewStatus failed={status === "failed"} />}
			<canvas
				ref={canvasRef}
				hidden={status !== "ready"}
				className="mx-auto h-auto max-w-full bg-white"
				role="img"
				aria-label={`${filename} · ${pageNumber}`}
			/>
		</div>
	);
}

export function PdfPreview({
	url,
	filename,
}: {
	url: string;
	filename: string;
}) {
	const { t } = useLanguage();
	const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
	const [failed, setFailed] = useState(false);
	const [page, setPage] = useState(1);
	useMountEffect(() => {
		let closed = false;
		let loadingTask: PDFDocumentLoadingTask | undefined;
		const controller = new AbortController();
		async function load() {
			loadingTask = await loadPdfDocument(url, controller.signal);
			if (closed) {
				await loadingTask.destroy();
				return;
			}
			const loaded = await loadingTask.promise;
			if (!closed) setDocument(loaded);
		}
		void load().catch(() => {
			if (!closed) setFailed(true);
		});
		return () => {
			closed = true;
			controller.abort();
			void loadingTask?.destroy().catch(() => {});
		};
	});
	if (!document) return <PdfPreviewStatus failed={failed} />;
	return (
		<div className="flex min-h-0 flex-col gap-2">
			{document.numPages > 1 && (
				<div className="flex shrink-0 items-center justify-center gap-3">
					<Button
						size="xs"
						variant="outline"
						disabled={page === 1}
						onClick={() => setPage(page - 1)}
					>
						{t("common.previous")}
					</Button>
					<span className="tabular-nums" aria-live="polite">
						{page} / {document.numPages}
					</span>
					<Button
						size="xs"
						variant="outline"
						disabled={page === document.numPages}
						onClick={() => setPage(page + 1)}
					>
						{t("common.next")}
					</Button>
				</div>
			)}
			<PdfPage
				key={page}
				document={document}
				pageNumber={page}
				filename={filename}
			/>
		</div>
	);
}

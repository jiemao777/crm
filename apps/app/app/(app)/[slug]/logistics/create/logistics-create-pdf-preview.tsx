"use client";

import { Button } from "@crm/ui/components/button";
import type {
	PDFDocumentLoadingTask,
	PDFDocumentProxy,
	RenderTask,
} from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";

export function LocalPdfPreview({ file }: { file: File }) {
	const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
	const [failed, setFailed] = useState(false);
	const [page, setPage] = useState(1);
	useEffect(() => {
		let closed = false;
		let task: PDFDocumentLoadingTask | undefined;
		async function load() {
			const [{ getDocument, GlobalWorkerOptions }, data] = await Promise.all([
				import("pdfjs-dist"),
				file.arrayBuffer(),
			]);
			if (closed) return;
			GlobalWorkerOptions.workerSrc = new URL(
				"pdfjs-dist/build/pdf.worker.min.mjs",
				import.meta.url,
			).href;
			task = getDocument({ data, enableXfa: false });
			const document = await task.promise;
			if (!closed) setPdf(document);
		}
		void load().catch(() => {
			if (!closed) setFailed(true);
		});
		return () => {
			closed = true;
			void task?.destroy().catch(() => {});
		};
	}, [file]);
	if (!pdf)
		return (
			<p role="status">
				{failed
					? "无法预览此 PDF，请检查文件是否损坏或加密。"
					: "正在加载 PDF…"}
			</p>
		);
	return (
		<div className="grid gap-2">
			{pdf.numPages > 1 && (
				<div className="flex items-center justify-center gap-3">
					<Button
						type="button"
						variant="outline"
						size="xs"
						disabled={page === 1}
						onClick={() => setPage(page - 1)}
					>
						上一页
					</Button>
					<span aria-live="polite">
						第 {page} 页 / 共 {pdf.numPages} 页
					</span>
					<Button
						type="button"
						variant="outline"
						size="xs"
						disabled={page === pdf.numPages}
						onClick={() => setPage(page + 1)}
					>
						下一页
					</Button>
				</div>
			)}
			<LocalPdfPage key={page} pdf={pdf} pageNumber={page} name={file.name} />
		</div>
	);
}

function LocalPdfPage({
	pdf,
	pageNumber,
	name,
}: {
	pdf: PDFDocumentProxy;
	pageNumber: number;
	name: string;
}) {
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [status, setStatus] = useState<"loading" | "ready" | "failed">(
		"loading",
	);
	useEffect(() => {
		let closed = false;
		let task: RenderTask | undefined;
		async function render() {
			const page = await pdf.getPage(pageNumber);
			const canvas = canvasRef.current;
			if (closed || !canvas) return;
			const { width, height } = page.getViewport({ scale: 1 });
			const viewport = page.getViewport({
				scale: Math.min(2, 1800 / Math.max(width, height)),
			});
			canvas.width = Math.ceil(viewport.width);
			canvas.height = Math.ceil(viewport.height);
			task = page.render({ canvas, viewport });
			await task.promise;
			if (!closed) setStatus("ready");
		}
		void render().catch(() => {
			if (!closed) setStatus("failed");
		});
		return () => {
			closed = true;
			task?.cancel();
		};
	}, [pdf, pageNumber]);
	return (
		<div className="max-h-[65svh] overflow-auto rounded-md bg-muted p-2">
			{status !== "ready" && (
				<p role="status">
					{status === "failed" ? "无法显示此页。" : "正在渲染页面…"}
				</p>
			)}
			<canvas
				ref={canvasRef}
				hidden={status !== "ready"}
				aria-label={`${name}，第 ${pageNumber} 页`}
				role="img"
				className="mx-auto h-auto max-w-full bg-white"
			/>
		</div>
	);
}

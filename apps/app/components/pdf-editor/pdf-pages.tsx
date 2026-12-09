"use client";

import {
	PageThumbnail,
	ThumbnailNav,
} from "@crm/ui/components/page-thumbnails";
import type {
	PDFDocumentLoadingTask,
	PDFDocumentProxy,
	PDFPageProxy,
	RenderTask,
} from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import { PdfPagePreview } from "@crm/ui/components/pdf-field-frame";
import { useRemovalPreview, type PreviewSource } from "./removal-preview";
import { useLanguage } from "@/lib/i18n";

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

export function usePdf(url: string) {
	const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		let closed = false;
		const controller = new AbortController();
		let task: PDFDocumentLoadingTask | undefined;
		async function load() {
			task = await loadPdfDocument(url, controller.signal);
			if (closed) {
				await task.destroy();
				return;
			}
			const document = await task.promise;
			if (!closed) setPdf(document);
		}
		void load().catch(() => {
			if (!closed) setFailed(true);
		});
		return () => {
			closed = true;
			controller.abort();
			void task?.destroy().catch(() => {});
		};
	}, [url]);
	return { pdf, failed };
}

export function usePage(
	pdf: PDFDocumentProxy | null,
	index: number,
	visible = true,
) {
	const [result, setResult] = useState<{
		pdf: PDFDocumentProxy;
		index: number;
		page: PDFPageProxy | null;
	}>();
	useEffect(() => {
		if (!pdf || !visible) return;
		let closed = false;
		void pdf.getPage(index + 1).then(
			(page) => {
				if (!closed) setResult({ pdf, index, page });
			},
			() => {
				if (!closed) setResult({ pdf, index, page: null });
			},
		);
		return () => {
			closed = true;
		};
	}, [pdf, index, visible]);
	if (!result || result.pdf !== pdf || result.index !== index) return undefined;
	return result.page;
}

export function PageCanvas({
	page,
	scale,
	rotation = page.rotate,
	previewUrl,
	label,
}: {
	page: PDFPageProxy;
	scale: number;
	rotation?: number;
	previewUrl?: string;
	label: string;
}) {
	const ref = useRef<HTMLCanvasElement>(null);
	const [failed, setFailed] = useState(false);
	const { t } = useLanguage();
	useEffect(() => {
		const canvas = ref.current;
		if (!canvas) return;
		const base = page.getViewport({ scale: 1 });
		const resolution = Math.min(
			scale * (window.devicePixelRatio || 1),
			4096 / Math.max(base.width, base.height),
		);
		const viewport = page.getViewport({ scale: resolution, rotation });
		let closed = false;
		let task: RenderTask | undefined;
		setFailed(false);
		async function paint(node: HTMLCanvasElement) {
			node.width = Math.ceil(viewport.width);
			node.height = Math.ceil(viewport.height);
			task = page.render({ canvas: node, viewport });
			await task.promise;
		}
		void paint(canvas).catch(() => {
			if (!closed) setFailed(true);
		});
		return () => {
			closed = true;
			task?.cancel();
		};
	}, [page, scale, rotation]);
	return (
		<>
			<canvas
				ref={ref}
				aria-hidden={previewUrl ? true : undefined}
				className="block size-full"
				aria-label={label}
				role="img"
			/>
			{previewUrl && <PdfPagePreview src={previewUrl} label={label} />}
			{failed && !previewUrl && (
				<span className="absolute inset-0" role="alert">
					{t("pdfEditor.loadFailed")}
				</span>
			)}
		</>
	);
}

function Thumbnail({
	previewSource,
	pdf,
	index,
	active,
	choose,
}: {
	pdf: PDFDocumentProxy;
	index: number;
	active: boolean;
	choose: () => void;
	previewSource?: PreviewSource;
}) {
	const ref = useRef<HTMLButtonElement>(null);
	const [visible, setVisible] = useState(false);
	const page = usePage(pdf, index, visible);
	const preview = useRemovalPreview(previewSource, index, visible);
	const { t } = useLanguage();
	const label = t("pdfEditor.page", { page: index + 1 });
	useEffect(() => {
		const node = ref.current;
		if (!node) return;
		const observer = new IntersectionObserver(
			([entry]) => setVisible(Boolean(entry?.isIntersecting)),
			{ rootMargin: "100px" },
		);
		observer.observe(node);
		return () => observer.disconnect();
	}, []);
	const size = page?.getViewport({ scale: 1 });
	const scale = size ? Math.min(96 / size.width, 128 / size.height) : 1;
	return (
		<PageThumbnail
			ref={ref}
			onClick={choose}
			label={label}
			current={active}
			width={size ? size.width * scale : 96}
			height={size ? size.height * scale : 128}
		>
			{visible && page && (
				<PageCanvas
					page={page}
					scale={scale}
					label={label}
					previewUrl={preview.url}
				/>
			)}
			{page === null && <span role="alert">{t("pdfEditor.loadFailed")}</span>}
		</PageThumbnail>
	);
}

export function PageThumbnails({
	previewSource,
	pdf,
	page,
	onPage,
}: {
	pdf: PDFDocumentProxy;
	page: number;
	onPage: (index: number) => void;
	previewSource?: PreviewSource;
}) {
	const { t } = useLanguage();
	return (
		<ThumbnailNav aria-label={t("pdfEditor.pages")}>
			{Array.from({ length: pdf.numPages }, (_, index) => (
				<Thumbnail
					previewSource={previewSource}
					key={index}
					pdf={pdf}
					index={index}
					active={index === page}
					choose={() => onPage(index)}
				/>
			))}
		</ThumbnailNav>
	);
}

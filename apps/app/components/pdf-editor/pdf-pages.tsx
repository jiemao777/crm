import { Button } from "@crm/ui/components/button";
import type {
	PDFDocumentLoadingTask,
	PDFDocumentProxy,
	PDFPageProxy,
	RenderTask,
} from "pdfjs-dist";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";

export function usePdf(url: string) {
	const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		let closed = false;
		let task: PDFDocumentLoadingTask | undefined;
		async function load() {
			const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist");
			if (closed) return;
			GlobalWorkerOptions.workerSrc = new URL(
				"pdfjs-dist/build/pdf.worker.min.mjs",
				import.meta.url,
			).href;
			task = getDocument({ url, enableXfa: false });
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
	}, [url]);
	return { pdf, failed };
}

export function usePage(pdf: PDFDocumentProxy | null, index: number) {
	const [result, setResult] = useState<{
		pdf: PDFDocumentProxy;
		index: number;
		page: PDFPageProxy | null;
	}>();
	useEffect(() => {
		if (!pdf) return;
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
	}, [pdf, index]);
	if (!result || result.pdf !== pdf || result.index !== index) return undefined;
	return result.page;
}

export function PageCanvas({
	page,
	scale,
	label,
}: {
	page: PDFPageProxy;
	scale: number;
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
		const viewport = page.getViewport({ scale: resolution });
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
	}, [page, scale]);
	return (
		<>
			<canvas
				ref={ref}
				className="block size-full"
				aria-label={label}
				role="img"
			/>
			{failed && (
				<span className="absolute inset-0" role="alert">
					{t("pdfEditor.loadFailed")}
				</span>
			)}
		</>
	);
}

function Thumbnail({
	pdf,
	index,
	active,
	choose,
}: {
	pdf: PDFDocumentProxy;
	index: number;
	active: boolean;
	choose: () => void;
}) {
	const ref = useRef<HTMLButtonElement>(null);
	const [visible, setVisible] = useState(false);
	const page = usePage(visible ? pdf : null, index);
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
	const scale = size ? Math.min(80 / size.width, 104 / size.height) : 1;
	return (
		<button
			type="button"
			ref={ref}
			onClick={choose}
			aria-label={label}
			aria-pressed={active}
			className="flex shrink-0 cursor-pointer flex-col items-center"
		>
			<Button asChild size="sm" variant={active ? "outline" : "ghost"}>
				<span>
					{active && <span aria-hidden="true">✓</span>}
					{index + 1}
				</span>
			</Button>
			<span className="relative grid h-28 w-24 place-items-center">
				{page && size && (
					<span
						style={{ width: size.width * scale, height: size.height * scale }}
					>
						<PageCanvas page={page} scale={scale} label={label} />
					</span>
				)}
			</span>
		</button>
	);
}

export function PageThumbnails({
	pdf,
	page,
	onPage,
}: {
	pdf: PDFDocumentProxy;
	page: number;
	onPage: (index: number) => void;
}) {
	const { t } = useLanguage();
	return (
		<nav
			aria-label={t("pdfEditor.pages")}
			className="flex gap-2 overflow-auto bg-muted p-2 sm:flex-col"
		>
			{Array.from({ length: pdf.numPages }, (_, index) => (
				<Thumbnail
					key={index}
					pdf={pdf}
					index={index}
					active={index === page}
					choose={() => onPage(index)}
				/>
			))}
		</nav>
	);
}

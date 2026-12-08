import {
	PdfPageGrid,
	PdfPlanPaper,
	PdfPlanTile,
} from "@crm/ui/components/pdf-page-grid";
import type { PDFDocumentProxy } from "pdfjs-dist";
import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type KeyboardEvent,
} from "react";
import { useLanguage } from "@/lib/i18n";
import { PageCanvas, usePage, usePdf } from "../pdf-editor/pdf-pages";
import { fileUrl } from "../pdf-editor/pdf-tool-client";
import type { Plan, PlanPage, Settings, SourceFile } from "./page-plan";
import { pageNumberText } from "./plan-settings";

type DocumentResult = PDFDocumentProxy | null;
function SourceDocument({
	id,
	ready,
}: {
	id: string;
	ready: (id: string, result: DocumentResult) => void;
}) {
	const { pdf, failed } = usePdf(fileUrl(id));
	useEffect(() => {
		if (pdf || failed) ready(id, pdf);
	}, [id, ready, pdf, failed]);
	return null;
}

function Tile({
	entry,
	file,
	doc,
	label,
	number,
	settings,
	selected,
	toggle,
	request,
	drop,
	disabled,
}: {
	entry: PlanPage;
	file?: SourceFile;
	doc?: DocumentResult;
	label: string;
	number: string;
	settings: Settings;
	selected: boolean;
	toggle: () => void;
	request: (id: string) => void;
	drop: (from: string, to: string) => void;
	disabled: boolean;
}) {
	const { t } = useLanguage();
	const ref = useRef<HTMLButtonElement>(null);
	const [visible, setVisible] = useState(false);
	useEffect(() => {
		const node = ref.current;
		if (!node) return;
		const observer = new IntersectionObserver(([item]) => {
			const showing = !!item?.isIntersecting;
			setVisible(showing);
			if (showing && file) request(file.id);
		});
		observer.observe(node);
		return () => observer.disconnect();
	}, [file, request]);
	const pdfPage = usePage(
		doc ?? null,
		entry.type === "source" ? entry.page : 0,
		visible,
	);
	const rotation =
		entry.type === "source" ? (entry.rotate + (pdfPage?.rotate ?? 0)) % 360 : 0;
	const size =
		entry.type === "blank"
			? entry
			: pdfPage?.getViewport({ scale: 1, rotation });
	const scale = size ? Math.min(144 / size.width, 156 / size.height) : 1;
	const source =
		entry.type === "source" && file
			? t("pdfPlan.source", { name: file.name, page: entry.page + 1 })
			: t("pdfPlan.blank");
	return (
		<PdfPlanTile
			ref={ref}
			label={label}
			source={source}
			selectedLabel={selected ? t("pdfPlan.selected") : undefined}
			aria-label={label + " · " + source}
			aria-pressed={selected}
			disabled={disabled}
			draggable={!disabled}
			onClick={toggle}
			onDragStart={(event) => {
				event.dataTransfer.effectAllowed = "move";
				event.dataTransfer.setData("application/x-crm-pdf-page", entry.id);
			}}
			onDragOver={(event) => {
				if (event.dataTransfer.types.includes("application/x-crm-pdf-page"))
					event.preventDefault();
			}}
			onDrop={(event) => {
				event.preventDefault();
				drop(
					event.dataTransfer.getData("application/x-crm-pdf-page"),
					entry.id,
				);
			}}
		>
			{visible &&
				(size ? (
					<PdfPlanPaper
						width={size.width}
						height={size.height}
						scale={scale}
						watermark={settings.watermark}
						number={
							settings.pageNumbers && { ...settings.pageNumbers, text: number }
						}
					>
						{pdfPage && (
							<PageCanvas
								label={label}
								page={pdfPage}
								rotation={rotation}
								scale={scale}
							/>
						)}
					</PdfPlanPaper>
				) : (
					<span>
						{t(
							doc === null || pdfPage === null
								? "pdfEditor.loadFailed"
								: "common.loading",
						)}
					</span>
				))}
		</PdfPlanTile>
	);
}

export function PlanGrid({
	files,
	plan,
	selected,
	toggle,
	drop,
	remove,
	disabled,
}: {
	files: SourceFile[];
	plan: Plan;
	selected: Set<string>;
	toggle: (id: string) => void;
	drop: (from: string, to: string) => void;
	remove: () => void;
	disabled: boolean;
}) {
	const { t } = useLanguage();
	const [documents, setDocuments] = useState<
		Record<string, DocumentResult | undefined>
	>({});
	const [requested, setRequested] = useState<Set<string>>(() => new Set());
	const request = useCallback(
		(id: string) =>
			setRequested((ids) => (ids.has(id) ? ids : new Set([...ids, id]))),
		[],
	);
	const ready = useCallback(
		(id: string, doc: DocumentResult) =>
			setDocuments((all) => ({ ...all, [id]: doc })),
		[],
	);
	function keyDown(event: KeyboardEvent<HTMLDivElement>) {
		if (disabled || !(event.target instanceof HTMLButtonElement)) return;
		const buttons = Array.from(event.currentTarget.querySelectorAll("button"));
		const index = buttons.indexOf(event.target);
		if (event.key === "Delete") {
			event.preventDefault();
			const next =
				buttons.find(
					(_, i) => i >= index && !selected.has(plan.pages[i]!.id),
				) ?? buttons.findLast((_, i) => !selected.has(plan.pages[i]!.id));
			next?.focus();
			remove();
			return;
		}
		const columns = getComputedStyle(
			event.currentTarget,
		).gridTemplateColumns.split(" ").length;
		const offsets: Record<string, number> = {
			ArrowLeft: -1,
			ArrowRight: 1,
			ArrowUp: -columns,
			ArrowDown: columns,
		};
		const offset = offsets[event.key];
		if (offset === undefined) return;
		event.preventDefault();
		buttons[Math.min(buttons.length - 1, Math.max(0, index + offset))]?.focus();
	}
	return (
		<>
			{[...requested].map((id) => (
				<SourceDocument key={id} id={id} ready={ready} />
			))}
			<PdfPageGrid
				role="group"
				aria-label={t("pdfEditor.pages")}
				onKeyDown={keyDown}
			>
				{plan.pages.map((entry, i) => {
					const file =
						entry.type === "source" ? files[entry.source] : undefined;
					const numbers = plan.settings.pageNumbers;
					return (
						<Tile
							key={entry.id}
							entry={entry}
							label={t("pdfEditor.page", { page: i + 1 })}
							file={file}
							doc={file ? documents[file.id] : undefined}
							settings={plan.settings}
							number={
								numbers
									? pageNumberText(
											numbers.format,
											numbers.startAt + i,
											plan.pages.length,
										)
									: ""
							}
							selected={selected.has(entry.id)}
							toggle={() => toggle(entry.id)}
							request={request}
							drop={drop}
							disabled={disabled}
						/>
					);
				})}
			</PdfPageGrid>
		</>
	);
}

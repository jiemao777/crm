"use client";

import {
	isSourceEdit,
	isPdfRemoval,
	type PdfRemoval,
	type PdfSourceObject,
	type ObjectBox,
	PDF_TOOL_ERROR_CODES,
	PDF_REDACT_DPI_DEFAULT,
	PDF_REDACT_DPI_MIN,
	PDF_REDACT_DPI_MAX,
	PDF_EDIT_MAX_ELEMENTS,
	type PdfEditDocumentInput,
	type PdfEditElement,
} from "@crm/db/pdf-tools-contracts";
import { useQuery } from "@tanstack/react-query";

import {
	editableLine,
	startInline,
	finishInline,
	InlineEditor,
	type InlineDraft,
	type ReadLine,
	type TextEdit,
} from "./inline-text";
import { InlineFonts } from "./inline-font";
import { DeletedItems } from "./deleted-items";
import { useRemovalPreview, type LoadRemovalPreview } from "./removal-preview";
import { SourceObjectLayer } from "./source-object-layer";
import {
	deletion,
	displayBox,
	matchingImages,
	removed,
} from "./source-objects";
import { elementId } from "./editor-state";
import { PdfInlineBackground } from "@crm/ui/components/pdf-inline-text";
import { Button } from "@crm/ui/components/button";
import { PageEditorLayout } from "@crm/ui/components/page-thumbnails";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogTitle,
} from "@crm/ui/components/dialog";
import {
	ShieldMinus,
	Stamp,
	ImageMinus,
	Calendar,
	Check,
	CheckCheck,
	Highlighter,
	Image as ImageIcon,
	Maximize,
	Minus,
	MousePointer2,
	PenLine,
	Plus,
	Redo2,
	Square,
	SquareDashed,
	Type,
	Undo2,
	X,
} from "lucide-react";
import {
	useEffect,
	useEffectEvent,
	useMemo,
	useReducer,
	useRef,
	useState,
} from "react";
import { useLanguage, type TranslationKey } from "@/lib/i18n";
import { SealPicker } from "./seal-library";
import { AssetDialog } from "./asset-dialog";
import { arrowDelta, EditLayer } from "./edit-layer";
import {
	createElement,
	dateText,
	editorReducer,
	editorState,
	imagesFit,
	serializeEdits,
	redactedPages,
	type ImageAsset,
	type SealAsset,
	type Tool,
} from "./editor-state";
import { clamp, transformElement, type Point, type Size } from "./geometry";
import { useLocalDraft } from "./local-draft";
import { failureMessage } from "./pdf-tool-client";
import { sharedRedactionPages } from "./pdf-tool-errors";
import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
import { PageThumbnails, usePage } from "./pdf-pages";

async function loadEditorPdfDocument(url: string, signal: AbortSignal) {
	const endpoint = new URL(url, window.location.origin);
	endpoint.searchParams.set("preview", "1");
	endpoint.searchParams.set("format", "base64");
	const [{ getDocument, GlobalWorkerOptions }, response] = await Promise.all([
		import("pdfjs-dist"),
		fetch(endpoint, { signal }),
	]);
	if (!response.ok)
		throw new Error(
			(await response.json().catch(() => null))?.code ??
				"PDF preview unavailable",
		);
	const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
	let data: Uint8Array;
	if (contentType.includes("application/json")) {
		const result: { data?: unknown } = await response.json();
		if (typeof result.data !== "string") throw new Error("Invalid PDF preview");
		data = Uint8Array.from(atob(result.data), (character) =>
			character.charCodeAt(0),
		);
	} else {
		data = new Uint8Array(await response.arrayBuffer());
	}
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

function useEditorPdf(url: string) {
	const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
	const [failed, setFailed] = useState(false);
	useEffect(() => {
		let closed = false;
		const controller = new AbortController();
		let task: PDFDocumentLoadingTask | undefined;
		async function load() {
			task = await loadEditorPdfDocument(url, controller.signal);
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
import { DateFormat, NumberField, Properties } from "./properties";

import { changeField, imageRemoval, missingRequired } from "./pdf-field-state";
import { FormPanel, focusField } from "./form-panel";
import { ImageFrames, FormFrames } from "./document-frames";
import type {
	FormValues,
	FormFields,
	PageImage,
	PageImages,
	SignatureLibrary,
} from "./phase-four-client";

const tools = {
	select: MousePointer2,
	text: Type,
	date: Calendar,
	check: Check,
	cross: X,
	signature: PenLine,
	seal: Stamp,
	image: ImageIcon,
	removeImage: ImageMinus,
	whiteout: SquareDashed,
	redact: ShieldMinus,
	highlight: Highlighter,
	rectangle: Square,
	line: Minus,
} satisfies Record<Tool, typeof Type>;
const toolNames = Object.keys(tools) as Tool[];
const empty: PdfEditElement[] = [];

const emptyValues: FormValues = {};

export type PdfEditorProps = {
	fileName: string;
	pdfUrl: string;
	initialElements?: PdfEditElement[];
	initialFormValues?: FormValues;
	initialFlattenForm?: boolean;
	form?: FormFields;
	formLoadError?: boolean;
	refreshForm?: () => void;
	images?: PageImages;
	sourceKey?: string;
	readLine?: ReadLine;
	loadPreview?: LoadRemovalPreview;
	loadObjects?: (page: number) => Promise<PdfSourceObject[]>;
	loadImages?: () => Promise<PageImages>;
	removeImageAvailable?: boolean;
	imageLoadError?: boolean;
	refreshImages?: () => void;
	library?: SignatureLibrary;
	sealsAvailable?: boolean;
	saving?: boolean;
	redactionAvailable?: boolean;
	draftKey?: string;
	onSave: (
		edits: PdfEditDocumentInput,
		redactDpi?: number,
	) => void | Promise<void>;
	onClose: () => void;
};

export function PdfEditor(props: PdfEditorProps) {
	return (
		<InlineFonts url={props.pdfUrl}>
			<EditorSession
				key={JSON.stringify([props.pdfUrl, props.draftKey])}
				{...props}
			/>
		</InlineFonts>
	);
}

function EditorSession({
	fileName,
	pdfUrl,
	initialElements = empty,
	initialFormValues = emptyValues,
	initialFlattenForm = false,
	form,
	formLoadError,
	refreshForm,
	images,
	loadImages,
	loadPreview,
	loadObjects,
	readLine,
	sourceKey,
	removeImageAvailable,
	imageLoadError,
	refreshImages,
	library,
	sealsAvailable,
	saving = false,
	redactionAvailable = false,
	draftKey,
	onSave,
	onClose,
}: PdfEditorProps) {
	const { t, language } = useLanguage();
	const [state, dispatch] = useReducer(
		editorReducer,
		initialElements,
		editorState,
	);
	const [saved, setSaved] = useState(initialElements);
	const [values, setValues] = useState(initialFormValues);
	const [flatten, setFlatten] = useState(initialFlattenForm);
	const [savedForm, setSavedForm] = useState({
		values: initialFormValues,
		flatten: initialFlattenForm,
	});
	const dirty =
		state.elements !== saved ||
		JSON.stringify(values) !== JSON.stringify(savedForm.values) ||
		flatten !== savedForm.flatten;
	const draft = useLocalDraft(draftKey, state.elements, dirty, values, flatten);
	const [activeField, setActiveField] = useState<string | null>(null);
	const [scan, setScan] = useState<PageImage | null>(null);
	const [imageNotice, setImageNotice] = useState<TranslationKey | null>(null);
	const { pdf, failed } = useEditorPdf(pdfUrl);
	const [index, setIndex] = useState(0);
	const page = usePage(pdf, index);
	const [editing, setEditing] = useState<InlineDraft | null>(null);
	const [inlineNotice, setInlineNotice] = useState("");
	useEffect(() => {
		void document.fonts?.load("16px PdfEditorCJK").catch(() => {});
	}, []);
	const modified = state.elements.filter(
		(e): e is TextEdit => e.kind === "text" && !!e.replaces,
	);
	const linked = new Set(modified.map((e) => e.replaces));
	const deletedPages = useMemo(() => {
		const pages = new Map<number, PdfRemoval[]>();
		const removals = state.elements.filter(isPdfRemoval);
		if (editing && !editing.existing && isPdfRemoval(editing.removal))
			removals.push(editing.removal);
		for (const e of removals) {
			const list = pages.get(e.page) ?? [];
			list.push(e);
			pages.set(e.page, list);
		}
		return pages;
	}, [state.elements, editing]);
	const recoverablePages = new Map<number, PdfRemoval[]>();
	for (const [page, rows] of deletedPages) {
		const recoverable = rows.filter(
			(e) => !linked.has(e.id) && e.id !== editing?.removal.id,
		);
		if (recoverable.length) recoverablePages.set(page, recoverable);
	}
	const previewSource = {
		sourceKey: sourceKey ?? pdfUrl,
		pages: deletedPages,
		load: loadPreview,
	};
	const preview = useRemovalPreview(previewSource, index);
	const [deletedId, setDeletedId] = useState<string | null>(null);
	const size = page?.getViewport({ scale: 1 });
	const [ids, setIds] = useState<string[]>([]);
	const selection = ids.length === 1 ? ids[0] : null;
	function setSelection(id: string | null) {
		setDeletedId(null);
		setIds(id ? [id] : []);
	}
	function selectIds(next: string[], additive = false) {
		setDeletedId(null);
		setIds((prev) =>
			additive
				? [
						...prev.filter((id) => !next.includes(id)),
						...next.filter((id) => !prev.includes(id)),
					]
				: next,
		);
	}
	const selected = state.elements.find(
		(el) =>
			el.id === selection &&
			el.page === index &&
			(el.kind !== "seal" || sealsAvailable),
	);
	const [tool, setTool] = useState<Tool>("select");
	const [dialog, setDialog] = useState<"image" | "signature" | "seal" | null>(
		null,
	);
	const [seal, setSeal] = useState<SealAsset>();
	const [asset, setAsset] = useState<ImageAsset>();
	const [iso, setIso] = useState(false);
	const [zoom, setZoom] = useState<number | null>(null);
	const [width, setWidth] = useState(0);
	const [submitting, setSubmitting] = useState(false);
	const saveLock = useRef(false);
	const [checking, setChecking] = useState(false);
	const busy = saving || submitting || checking;
	const objects = useQuery({
		queryKey: ["pdf-objects", sourceKey, index],
		queryFn: () => loadObjects!(index),
		enabled: !!loadObjects && tool === "select",
		staleTime: Infinity,
	});
	const visible = (objects.data ?? []).filter(
		(o) => o.id !== editing?.source?.id && !removed(o, state.elements),
	);
	const picked = visible.filter((o) => ids.includes(o.id));
	const [batch, setBatch] = useState<{
		chosen: PdfSourceObject[];
		others: PdfSourceObject[];
	} | null>(null);
	const [relatedPages, setRelatedPages] = useState<number[]>([]);
	const [error, setError] = useState<TranslationKey | null>(null);
	const editor = useRef<HTMLElement>(null);
	const viewport = useRef<HTMLDivElement>(null);
	const textRef = useRef<HTMLTextAreaElement>(null);
	const scale = zoom ?? (size && width > 0 ? width / size.width : 1);
	useEffect(() => {
		const node = viewport.current;
		if (!node) return;
		const observer = new ResizeObserver(([entry]) => {
			if (entry) setWidth(entry.contentRect.width);
		});
		observer.observe(node);
		return () => observer.disconnect();
	}, []);
	function choose(next: Tool) {
		setImageNotice(null);
		setActiveField(null);
		setError(null);
		if (next === "image" || next === "signature" || next === "seal") {
			setDialog(next);
			return;
		}
		setTool(next);
		if (next === "removeImage" && !images) refreshImages?.();
		setAsset(undefined);
		if (next !== "select") setSelection(null);
	}
	function place(position: Point, bounds?: Size, savedSignature?: ImageAsset) {
		const placing = savedSignature ? "signature" : tool;
		if (!size || placing === "select" || placing === "removeImage" || busy)
			return;
		if (state.elements.length >= PDF_EDIT_MAX_ELEMENTS) {
			setError("pdfEditor.elementLimit");
			return;
		}
		if (placing === "seal" && !sealsAvailable) return;
		if (tool === "redact" && !redactionAvailable) return;
		const element = createElement(
			placing,
			index,
			position,
			size,
			tool === "date" ? dateText(new Date(), iso) : t("pdfEditor.text"),
			savedSignature ?? asset,
			seal,
		);
		if (!element) return;
		if (element.kind === "image" && !imagesFit([...state.elements, element])) {
			setError("pdfEditor.imageLimit");
			return;
		}
		dispatch({
			type: "add",
			element:
				element.kind === "redact" && bounds
					? { ...element, ...position, ...bounds }
					: element,
		});
		setSelection(element.id);
		setTool("select");
		setAsset(undefined);
		setError(null);
	}
	const pageElements = state.elements.filter(
		(el) => el.page === index && (el.kind !== "seal" || sealsAvailable),
	);
	const waiting = pageElements
		.filter(isPdfRemoval)
		.filter((e) => linked.has(e.id) && !preview.applied?.includes(e.id));
	const displayElements = pageElements.filter(
		(e) =>
			e.id !== editing?.element.id &&
			!(
				preview.failed &&
				e.kind === "text" &&
				waiting.some((r) => r.id === e.replaces)
			),
	);
	const pageImages = images?.pages.find((p) => p.page === index)?.images ?? [];
	function commitObjects(chosen: PdfSourceObject[]) {
		const imageIds = new Set(
			chosen.filter((o) => o.kind === "image").map((o) => o.id),
		);
		const keep = state.elements.filter(
			(e) =>
				!(e.page === index && ids.includes(e.id)) &&
				!(e.kind === "moveImage" && imageIds.has(e.imageId)) &&
				!(e.kind === "eraseRegion" && imageIds.has(e.imageId)),
		);
		const removedLinks = new Set(
			state.elements
				.filter((e) => e.kind === "eraseRegion" && imageIds.has(e.imageId))
				.map((e) => e.id),
		);
		const edits = [
			...keep.filter(
				(e) =>
					!(e.kind === "text" && e.replaces && removedLinks.has(e.replaces)),
			),
			...chosen
				.filter((o) => o.kind !== "scan" || !imageIds.has(o.imageId))
				.map(deletion),
		];
		if (edits.length > PDF_EDIT_MAX_ELEMENTS) {
			setError("pdfEditor.elementLimit");
			return;
		}
		dispatch({ type: "restore", elements: edits });
		setIds([]);
	}
	async function deleteSelection() {
		if (busy || !ids.length) return;
		if (picked.some((o) => !o.deletable)) {
			setError("pdfEditor.IMAGE_SHARED_CONTENT");
			return;
		}
		if (
			picked.some((o) => o.kind === "text" && o.fallback) &&
			!redactionAvailable
		) {
			setError("pdfEditor.REDACTION_UNAVAILABLE");
			return;
		}
		if (
			picked.some((o) => o.kind === "image" && o.coversPage) &&
			!window.confirm(t("pdfEditor.scan"))
		)
			return;
		if (loadImages && picked.some((o) => o.kind === "image" && o.fingerprint)) {
			setChecking(true);
			try {
				const others = matchingImages(
					picked,
					await loadImages(),
					state.elements,
				);
				if (others.length) {
					setBatch({ chosen: picked, others });
					return;
				}
			} catch {
				setError("pdfEditor.loadFailed");
				return;
			} finally {
				setChecking(false);
			}
		}
		commitObjects(picked);
	}
	function moveObject(o: PdfSourceObject, destination: ObjectBox) {
		const previous = state.elements.find(
			(e) => e.kind === "moveImage" && e.imageId === o.id && e.page === index,
		);
		const { x, y, width, height, page } = o;
		dispatch({
			type: previous ? "replace" : "add",
			element: {
				kind: "moveImage",
				id: previous?.id ?? elementId(),
				imageId: o.id,
				page,
				x,
				y,
				width,
				height,
				destination,
			},
		});
	}
	function endInline() {
		setEditing(null);
		setInlineNotice("");
	}
	function editObject(o: PdfSourceObject, click?: Point, seed?: string) {
		if (!editableLine(o) || busy) return;
		if (o.kind === "text" && o.fallback && !redactionAvailable) {
			setError("pdfEditor.REDACTION_UNAVAILABLE");
			return;
		}
		if (state.elements.length + 2 > PDF_EDIT_MAX_ELEMENTS) {
			setError("pdfEditor.elementLimit");
			return;
		}
		setSelection(o.id);
		setInlineNotice("");
		setEditing(startInline(o, displayBox(o, state.elements), seed, click));
	}
	function editOverlay(id: string, click?: Point, seed?: string) {
		const element = modified.find((e) => e.id === id);
		const removal =
			element && state.elements.find((e) => e.id === element.replaces);
		if (element && removal) {
			setSelection(id);
			setInlineNotice("");
			setEditing({ element, removal, existing: true, click, seed });
		} else {
			textRef.current?.focus();
			textRef.current?.select();
		}
	}
	function acceptInline(text: string, element: TextEdit, history: TextEdit[]) {
		if (!editing) return;
		for (const step of history)
			dispatch({
				type: "restore",
				elements: finishInline(
					{ ...editing, element: step },
					step.text,
					state.elements,
				),
			});
		const elements = finishInline(
			{ ...editing, element },
			text,
			state.elements,
		);
		dispatch({ type: "restore", elements });
		endInline();
		setSelection(text.trim() ? editing.element.id : null);
	}
	function restoreModified(element: TextEdit) {
		dispatch({
			type: "restore",
			elements: state.elements.filter(
				(e) => e.id !== element.id && e.id !== element.replaces,
			),
		});
		setSelection(null);
	}
	function pickImage(image: PageImage, confirmed = false) {
		setImageNotice(null);
		const action = imageRemoval(state.elements, index, image, confirmed);
		if (action.type === "confirm") setScan(image);
		else if (action.type === "unavailable")
			setImageNotice(
				image.reason === "inline" ? "pdfEditor.inline" : "pdfEditor.shared",
			);
		else if (
			action.type === "add" &&
			state.elements.length >= PDF_EDIT_MAX_ELEMENTS
		)
			setError("pdfEditor.elementLimit");
		else if (action.type === "add" && images) {
			const chosen: PdfSourceObject = {
				...image,
				id: image.imageId,
				kind: "image",
				page: index,
			};
			const others = matchingImages([chosen], images, state.elements);
			if (others.length) setBatch({ chosen: [chosen], others });
			else commitObjects([chosen]);
		} else dispatch(action);
	}
	function locateField(name: string, page: number) {
		setTool("select");
		setSelection(null);
		setActiveField(name);
		if (page >= 0) setIndex(page);
	}
	function replace(element: PdfEditElement) {
		dispatch({ type: "replace", element });
	}
	function close() {
		if (!busy && (!dirty || window.confirm(t("pdfEditor.discard")))) onClose();
	}
	const [confirmRedaction, setConfirmRedaction] = useState(false);
	const [redactDpi, setRedactDpi] = useState<number>(PDF_REDACT_DPI_DEFAULT);
	const affectedPages = redactedPages(state.elements);
	async function save(confirmed = false) {
		if (busy || saveLock.current) return;
		const edits = serializeEdits(state.elements, {
			formValues: Object.keys(values).length ? values : undefined,
			flattenForm: flatten,
		});
		if (!edits) {
			setError("pdfEditor.invalid");
			return;
		}
		if (affectedPages.length && !redactionAvailable) {
			setError("pdfEditor.REDACTION_UNAVAILABLE");
			return;
		}
		if (affectedPages.length && !confirmed) {
			setConfirmRedaction(true);
			return;
		}
		setConfirmRedaction(false);
		const missing = missingRequired(form?.fields ?? [], values);
		if (
			missing.length &&
			!window.confirm(t("pdfEditor.missing", { names: missing.join("、") }))
		)
			return;
		saveLock.current = true;
		setSubmitting(true);
		setError(null);
		try {
			await onSave(edits, affectedPages.length ? redactDpi : undefined);
			setSaved(state.elements);
			setSavedForm({ values, flatten });
			draft.clearSaved();
		} catch (error) {
			if (error instanceof DOMException && error.name === "AbortError") return;
			const code = PDF_TOOL_ERROR_CODES.find(
				(value) => error instanceof Error && error.message === value,
			);
			if (code === "IMAGE_SHARED_CONTENT" || code === "IMAGE_NOT_FOUND") {
				refreshImages?.();
				setTool("removeImage");
				setSelection(null);
			}
			setRelatedPages(sharedRedactionPages(error));
			setError(code ? `pdfEditor.${code}` : "pdfEditor.saveFailed");
		} finally {
			saveLock.current = false;
			setSubmitting(false);
		}
	}
	const shortcuts = useEffectEvent((event: KeyboardEvent) => {
		if (
			busy ||
			dialog ||
			confirmRedaction ||
			editing ||
			batch ||
			scan ||
			draft.pending ||
			event.defaultPrevented ||
			event.isComposing
		)
			return;
		const target = event.target as HTMLElement;
		if (
			!(target instanceof HTMLElement) ||
			(target !== document.body && !editor.current?.contains(target)) ||
			target.closest("input, textarea, select, [contenteditable=true]")
		)
			return;
		const key = event.key.toLowerCase();
		if ((event.ctrlKey || event.metaKey) && (key === "z" || key === "y")) {
			event.preventDefault();
			dispatch({ type: key === "y" || event.shiftKey ? "redo" : "undo" });
		} else if (key === "escape") {
			setSelection(null);
			setActiveField(null);
		} else if ((key === "delete" || key === "backspace") && ids.length) {
			event.preventDefault();
			void deleteSelection();
		} else if (
			!event.ctrlKey &&
			!event.metaKey &&
			!event.altKey &&
			(!target.closest("button") || !!target.closest("[data-object]")) &&
			(key === "enter" || event.key.length === 1 || event.key === "Process") &&
			((picked.length === 1 && picked[0] && editableLine(picked[0])) ||
				(selected?.kind === "text" && selected.replaces))
		) {
			const seed = event.key.length === 1 ? event.key : undefined;
			event.preventDefault();
			if (picked[0]) editObject(picked[0], undefined, seed);
			else if (selected) editOverlay(selected.id, undefined, seed);
		} else if (selected && size) {
			const delta = arrowDelta(event);
			if (delta) {
				event.preventDefault();
				replace(transformElement(selected, "move", delta, size));
			}
		}
	});
	useEffect(() => {
		const handleKey = (event: KeyboardEvent) => shortcuts(event);
		window.addEventListener("keydown", handleKey);
		return () => window.removeEventListener("keydown", handleKey);
	}, []);
	function changeZoom(multiplier: number) {
		setZoom(clamp(scale * multiplier, 0.1, 8));
	}
	return (
		<section
			aria-label={fileName}
			ref={editor}
			className="fixed inset-0 z-50 flex flex-col bg-background text-foreground"
		>
			<header className="grid shrink-0 gap-2 border-b p-2">
				<div className="flex items-center justify-between gap-2">
					<h1 className="min-w-0 truncate font-medium" title={fileName}>
						{fileName}
					</h1>
					<div className="flex gap-2">
						<Button
							size="sm"
							aria-label={t(busy ? "pdfEditor.saving" : "common.save")}
							disabled={
								busy ||
								!page ||
								(!editing &&
									!state.elements.length &&
									!Object.keys(values).length &&
									!flatten)
							}
							onClick={() => void save()}
						>
							{t(busy ? "pdfEditor.saving" : "common.save")}
						</Button>
						<Button
							size="sm"
							variant="outline"
							disabled={busy}
							aria-label={t("common.close")}
							onClick={close}
						>
							{t("common.close")}
						</Button>
					</div>
				</div>
				<div className="flex items-center gap-1 overflow-x-auto">
					{tool === "select" && (
						<Button
							size="sm"
							variant="outline"
							aria-label={t("common.delete")}
							disabled={busy || !ids.length}
							onClick={() => void deleteSelection()}
						>
							{t("common.delete")}
						</Button>
					)}
					{toolNames.map((name) => {
						if (name === "seal" && !sealsAvailable) return null;
						if (name === "redact" && !redactionAvailable) return null;
						if (name === "removeImage" && !removeImageAvailable) return null;
						const Icon = tools[name];
						const label = t(`pdfEditor.${name}`);
						return (
							<Button
								key={name}
								size="sm"
								variant={tool === name ? "outline" : "ghost"}
								title={name === "redact" ? t("pdfEditor.redactHint") : label}
								aria-label={label}
								aria-pressed={tool === name}
								disabled={busy || !page}
								onClick={() => choose(name)}
							>
								<Icon aria-hidden="true" />
								{label}
								{tool === name && <CheckCheck aria-hidden="true" />}
							</Button>
						);
					})}
					<Button
						variant="ghost"
						size="icon-sm"
						title={t("pdfEditor.undo")}
						aria-label={t("pdfEditor.undo")}
						disabled={busy || !state.past.length}
						onClick={() => dispatch({ type: "undo" })}
					>
						<Undo2 />
					</Button>
					<Button
						variant="ghost"
						size="icon-sm"
						title={t("pdfEditor.redo")}
						aria-label={t("pdfEditor.redo")}
						disabled={busy || !state.future.length}
						onClick={() => dispatch({ type: "redo" })}
					>
						<Redo2 />
					</Button>
					<Button
						variant={zoom === null ? "outline" : "ghost"}
						size="sm"
						aria-label={t("pdfEditor.fit")}
						aria-pressed={zoom === null}
						onClick={() => setZoom(null)}
					>
						<Maximize />
						{t("pdfEditor.fit")}
					</Button>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={t("pdfEditor.zoomOut")}
						disabled={scale <= 0.1}
						onClick={() => changeZoom(0.8)}
					>
						<Minus />
					</Button>
					<output>{Math.round(scale * 100)}%</output>
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={t("pdfEditor.zoomIn")}
						disabled={scale >= 8}
						onClick={() => changeZoom(1.25)}
					>
						<Plus />
					</Button>
				</div>
			</header>
			{error && (
				<p role="alert">
					{t(error)}
					{error === "pdfEditor.REDACTION_SHARED_CONTENT" &&
						relatedPages.length > 0 &&
						" " +
							t("pdfEditor.relatedPages", { pages: relatedPages.join(", ") })}
				</p>
			)}
			{draft.failed && <p role="alert">{t("pdfEditor.draftFailed")}</p>}
			<PageEditorLayout>
				{pdf ? (
					<PageThumbnails
						previewSource={previewSource}
						pdf={pdf}
						page={index}
						onPage={(next) => {
							if (busy) return;
							setIndex(next);
							setImageNotice(null);
							setActiveField(null);
							setSelection(null);
							viewport.current?.scrollTo(0, 0);
						}}
					/>
				) : (
					<div />
				)}
				<div
					ref={viewport}
					className="min-h-0 min-w-0 overflow-auto bg-muted p-2 [scrollbar-gutter:stable]"
				>
					{page && size ? (
						<EditLayer
							previewUrl={preview.url}
							key={index}
							page={page}
							size={size}
							scale={scale}
							selected={selected?.id ?? null}
							selectionIds={ids}
							onToggle={(id) => selectIds([id], true)}
							tool={tool}
							disabled={busy}
							elements={displayElements}
							onSelect={setSelection}
							onPlace={place}
							onReplace={replace}
							onEditText={editOverlay}
							inline={
								editing && (
									<InlineEditor
										key={editing.element.id}
										draft={editing}
										scale={scale}
										size={size}
										ready={!!preview.applied?.includes(editing.removal.id)}
										readLine={readLine}
										onFinish={acceptInline}
										onCancel={endInline}
										onNotice={setInlineNotice}
									/>
								)
							}
						>
							{tool === "select" && loadObjects && (
								<SourceObjectLayer
									objects={visible}
									onDeleted={(id) => {
										setIds([]);
										setDeletedId(id);
									}}
									selected={ids}
									overlays={pageElements.filter((e) => !isSourceEdit(e))}
									elements={pageElements}
									scale={scale}
									size={size}
									disabled={busy}
									onSelect={selectIds}
									onMove={moveObject}
									onEdit={editObject}
								/>
							)}
							{!preview.failed &&
								waiting.map((e) => (
									<PdfInlineBackground
										key={e.id}
										style={{
											left: e.x,
											top: e.y,
											width: e.width,
											height: e.height,
										}}
									/>
								))}
							{tool === "removeImage" && removeImageAvailable && (
								<ImageFrames
									images={pageImages}
									elements={pageElements}
									busy={busy}
									onPick={pickImage}
								/>
							)}
							{form?.supported && (
								<FormFrames
									interactive={tool === "select"}
									fields={form.fields}
									values={values}
									page={index}
									selected={activeField}
									busy={busy}
									onChoose={(field) => {
										locateField(field.name, index);
										focusField(field, index);
									}}
								/>
							)}
						</EditLayer>
					) : (
						<p role="status">
							{t(
								failed || page === null
									? "pdfEditor.loadFailed"
									: "common.loading",
							)}
						</p>
					)}
				</div>
				<aside className="max-h-[28dvh] overflow-auto border-t p-3 sm:max-h-none sm:border-t-0 sm:border-l">
					<fieldset disabled={busy} className="grid min-w-0 gap-3">
						<legend>{t("pdfEditor.properties")}</legend>
						{preview.loading && (
							<p role="status">{t("pdfEditor.previewLoading")}</p>
						)}
						{preview.failed && (
							<p role="status">{t("pdfEditor.previewUnavailable")}</p>
						)}
						{inlineNotice && <p role="status">{inlineNotice}</p>}
						{modified.length > 0 && (
							<section>
								<h2>已修改 {modified.length} 项</h2>
								<ul>
									{modified.map((e) => (
										<li key={e.id}>
											第 {e.page + 1} 页 ·{" "}
											{Array.from(e.text).slice(0, 16).join("")}{" "}
											<Button
												size="sm"
												variant="outline"
												onClick={() => restoreModified(e)}
											>
												恢复
											</Button>
										</li>
									))}
								</ul>
							</section>
						)}
						<DeletedItems
							pages={recoverablePages}
							sourceKey={sourceKey}
							loadObjects={loadObjects}
							active={
								tool === "select"
									? recoverablePages.get(index)?.find((e) => e.id === deletedId)
									: undefined
							}
							onRestore={(id) => {
								setDeletedId(null);
								dispatch({ type: "remove", id });
							}}
						/>
						{tool === "select" && loadObjects && objects.isPending && (
							<p role="status">{t("common.loading")}</p>
						)}
						{tool === "select" && objects.isError && (
							<p role="alert">
								{failureMessage(objects.error, language)}{" "}
								<Button
									onClick={() => void objects.refetch()}
									aria-label={t("common.retry")}
								>
									{t("common.retry")}
								</Button>
							</p>
						)}
						{picked.some((o) => o.kind === "text" && o.fallback) && (
							<p>{t("pdfEditor.fallback")}</p>
						)}
						{picked.length === 1 && editableLine(picked[0]!) && (
							<Button
								variant="outline"
								aria-label={t("pdfEditor.editBlock")}
								disabled={!picked[0]!.deletable}
								onClick={() => editObject(picked[0]!)}
							>
								{t("pdfEditor.editBlock")}
							</Button>
						)}
						{picked.length > 0 && picked.some((o) => !o.deletable) && (
							<p>{t("pdfEditor.shared")}</p>
						)}
						{(tool === "redact" || selected?.kind === "redact") && (
							<p>{t("pdfEditor.redactHint")}</p>
						)}
						{tool === "date" && (
							<DateFormat date={new Date()} iso={iso} onChange={setIso} />
						)}
						{tool === "removeImage" && (
							<>
								{imageNotice && <p role="status">{t(imageNotice)}</p>}
								{imageLoadError ? (
									<Button
										aria-label={t("common.retry")}
										variant="outline"
										onClick={refreshImages}
									>
										{t("common.retry")}
									</Button>
								) : !images ? (
									<p role="status">{t("common.loading")}</p>
								) : (
									!pageImages.length && <p>{t("pdfEditor.noImages")}</p>
								)}
							</>
						)}
						{selected && !(selected.kind === "text" && selected.replaces) ? (
							<Properties
								key={selected.id}
								element={selected}
								onChange={replace}
								onDelete={() => dispatch({ type: "remove", id: selected.id })}
								textRef={textRef}
							/>
						) : ids.length ? (
							<p role="status">
								{t("pdfEditor.selectionCount", { count: ids.length })}{" "}
								{picked.length === 1 &&
									picked[0]?.kind === "image" &&
									t("pdfEditor.moveHint")}
							</p>
						) : (
							<p>
								{t(
									tool === "removeImage"
										? "pdfEditor.pickImage"
										: tool === "select"
											? "pdfEditor.chooseElement"
											: tool === "redact"
												? "pdfEditor.redactDraw"
												: "pdfEditor.place",
								)}
							</p>
						)}
					</fieldset>
					{formLoadError && (
						<p role="alert">
							{t("pdfTools.failed")}{" "}
							<Button aria-label={t("common.retry")} onClick={refreshForm}>
								{t("common.retry")}
							</Button>
						</p>
					)}
					{form && (
						<FormPanel
							form={form}
							values={values}
							flatten={flatten}
							busy={busy}
							onFlatten={setFlatten}
							onChoose={locateField}
							onChange={(field, value) =>
								setValues((prev) => changeField(prev, field, value))
							}
						/>
					)}
				</aside>
			</PageEditorLayout>
			{dialog === "seal" && sealsAvailable && (
				<SealPicker
					onClose={() => setDialog(null)}
					onPick={(value) => {
						setSeal(value);
						setTool("seal");
						setSelection(null);
						setDialog(null);
					}}
				/>
			)}
			{(dialog === "image" || dialog === "signature") && (
				<AssetDialog
					signature={dialog === "signature"}
					library={dialog === "signature" ? library : undefined}
					onClose={() => setDialog(null)}
					onAccept={(image, insertNow) => {
						if (insertNow && size) {
							place(
								{ x: size.width / 3, y: size.height / 3 },
								undefined,
								image,
							);
							setDialog(null);
							return;
						}
						setAsset(image);
						setTool(dialog);
						setSelection(null);
						setDialog(null);
					}}
				/>
			)}
			{batch && (
				<Dialog
					open
					onOpenChange={(open) => {
						if (!open) setBatch(null);
					}}
				>
					<DialogContent>
						<DialogTitle>{t("pdfEditor.removeImage")}</DialogTitle>
						<DialogDescription>
							{t("pdfEditor.batchImages", {
								count: new Set(batch.others.map((o) => o.page)).size,
							})}
						</DialogDescription>
						<DialogFooter>
							<Button
								aria-label={t("common.cancel")}
								variant="ghost"
								onClick={() => setBatch(null)}
							>
								{t("common.cancel")}
							</Button>
							<Button
								aria-label={t("pdfEditor.onlySelection")}
								variant="outline"
								onClick={() => {
									commitObjects(batch.chosen);
									setBatch(null);
								}}
							>
								{t("pdfEditor.onlySelection")}
							</Button>
							<Button
								aria-label={t("pdfEditor.removeAll")}
								onClick={() => {
									commitObjects([...batch.chosen, ...batch.others]);
									setBatch(null);
								}}
							>
								{t("pdfEditor.removeAll")}
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			)}
			{scan && (
				<Dialog
					open
					onOpenChange={(open) => {
						if (!open) setScan(null);
					}}
				>
					<DialogContent showCloseButton={false}>
						<DialogTitle>{t("pdfEditor.removeImage")}</DialogTitle>
						<DialogDescription>{t("pdfEditor.scan")}</DialogDescription>
						<DialogFooter>
							<Button
								variant="outline"
								aria-label={t("common.cancel")}
								onClick={() => setScan(null)}
							>
								{t("common.cancel")}
							</Button>
							<Button
								aria-label={t("common.confirm")}
								onClick={() => {
									pickImage(scan, true);
									setScan(null);
								}}
							>
								{t("common.confirm")}
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			)}
			{confirmRedaction && (
				<Dialog open onOpenChange={setConfirmRedaction}>
					<DialogContent showCloseButton={false} scrollable>
						<DialogTitle>{t("pdfEditor.redactConfirm")}</DialogTitle>
						<DialogDescription>{t("pdfEditor.redactHint")}</DialogDescription>
						<ul>
							{affectedPages.map((page) => (
								<li key={page}>{t("pdfEditor.redactPage", { page })}</li>
							))}
						</ul>
						<NumberField
							label={t("pdfEditor.redactDpi")}
							integer
							value={redactDpi}
							min={PDF_REDACT_DPI_MIN}
							max={PDF_REDACT_DPI_MAX}
							step={1}
							onChange={setRedactDpi}
						/>
						<DialogFooter>
							<Button
								variant="outline"
								aria-label={t("common.cancel")}
								onClick={() => setConfirmRedaction(false)}
							>
								{t("common.cancel")}
							</Button>
							<Button
								aria-label={t("common.confirm")}
								onClick={() => void save(true)}
							>
								{t("common.confirm")}
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			)}
			{draft.pending && (
				<Dialog
					open
					onOpenChange={(open) => {
						if (!open) draft.dismiss();
					}}
				>
					<DialogContent showCloseButton={false}>
						<DialogTitle>{t("pdfEditor.restore")}</DialogTitle>
						<DialogDescription>{fileName}</DialogDescription>
						<DialogFooter>
							<Button
								variant="outline"
								aria-label={t("common.cancel")}
								onClick={draft.dismiss}
							>
								{t("common.cancel")}
							</Button>
							<Button
								aria-label={t("common.confirm")}
								onClick={() => {
									if (draft.pending) {
										dispatch({
											type: "restore",
											elements: draft.pending.elements.filter(
												(el) => el.kind !== "seal" || sealsAvailable,
											),
										});
										setValues(draft.pending.formValues ?? initialFormValues);
										setFlatten(draft.pending.flattenForm ?? initialFlattenForm);
									}
									draft.dismiss();
								}}
							>
								{t("common.confirm")}
							</Button>
						</DialogFooter>
					</DialogContent>
				</Dialog>
			)}
		</section>
	);
}

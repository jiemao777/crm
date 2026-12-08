"use client";

import {
	PDF_TOOL_ERROR_CODES,
	PDF_REDACT_DPI_DEFAULT,
	PDF_REDACT_DPI_MIN,
	PDF_REDACT_DPI_MAX,
	PDF_EDIT_MAX_ELEMENTS,
	type PdfEditDocumentInput,
	type PdfEditElement,
} from "@crm/db/pdf-tools-contracts";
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
import { useEffect, useEffectEvent, useReducer, useRef, useState } from "react";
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
import { sharedRedactionPages } from "./pdf-tool-errors";
import { PageThumbnails, usePage, usePdf } from "./pdf-pages";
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
		<EditorSession
			key={JSON.stringify([props.pdfUrl, props.draftKey])}
			{...props}
		/>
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
	const { t } = useLanguage();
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
	const { pdf, failed } = usePdf(pdfUrl);
	const [index, setIndex] = useState(0);
	const page = usePage(pdf, index);
	const size = page?.getViewport({ scale: 1 });
	const [selection, setSelection] = useState<string | null>(null);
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
	const busy = saving || submitting;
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
	const pageImages = images?.pages.find((p) => p.page === index)?.images ?? [];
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
		else dispatch(action);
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
		} else if (key === "delete" && selected) {
			event.preventDefault();
			dispatch({ type: "remove", id: selected.id });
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
								(!state.elements.length &&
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
							key={index}
							page={page}
							size={size}
							scale={scale}
							selected={selected?.id ?? null}
							tool={tool}
							disabled={busy}
							elements={pageElements}
							onSelect={setSelection}
							onPlace={place}
							onReplace={replace}
							onEditText={() => {
								textRef.current?.focus();
								textRef.current?.select();
							}}
						>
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
								{images &&
									pageElements
										.filter(
											(el) =>
												el.kind === "removeImage" &&
												!pageImages.some((im) => im.imageId === el.imageId),
										)
										.map((el) => (
											<Button
												key={el.id}
												aria-label={t("pdfEditor.staleImage")}
												variant="outline"
												onClick={() => dispatch({ type: "remove", id: el.id })}
											>
												{t("pdfEditor.staleImage")}
											</Button>
										))}
							</>
						)}
						{selected ? (
							<Properties
								key={selected.id}
								element={selected}
								onChange={replace}
								onDelete={() => dispatch({ type: "remove", id: selected.id })}
								textRef={textRef}
							/>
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

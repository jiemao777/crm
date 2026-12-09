"use client";

import {
	applyMailDefaultFormatting,
	insertMailSignature,
	MAIL_HIGHLIGHT_COLORS,
	MAIL_LINE_HEIGHTS,
	type MailDocument,
	type MailNode,
	readMailDocument,
	readMailTextStyle,
	safeMailLink,
} from "@crm/db/mail-content";
import {
	MAIL_FONT_COLORS,
	MAIL_FONT_FAMILIES,
	MAIL_FONT_SIZES,
	type MailPreferences,
} from "@crm/db/mail-preferences";
import {
	type Editor,
	Extension,
	Mark,
	mergeAttributes,
	Node,
} from "@tiptap/core";
import {
	Table,
	TableCell,
	TableHeader,
	TableKit,
} from "@tiptap/extension-table";
import type { Slice } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
	AlignCenter,
	AlignJustify,
	AlignLeft,
	AlignRight,
	Bold,
	Highlighter,
	ImagePlus,
	Italic,
	Link2,
	ListEnd,
	List,
	ListOrdered,
	PaintRoller,
	Redo2,
	RemoveFormatting,
	Table2,
	Underline,
	Undo2,
} from "lucide-react";
import {
	type ReactNode,
	type Ref,
	useId,
	useImperativeHandle,
	useRef,
	useState,
} from "react";
import { createMailImageNodeView } from "../lib/mail-image-node-view";
import {
	type MailEditorDefaultFormatting,
	mailTypingStyle,
} from "../lib/mail-editor-formatting";
import {
	mailClipboardImageFiles,
	mailPasteTransaction,
} from "../lib/mail-editor-paste";
import { Alert, AlertDescription } from "./alert";
import { Button } from "./button";
import {
	Dialog,
	DialogContent,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "./dialog";
import { Field, FieldGroup, FieldLabel } from "./field";
import { Input } from "./input";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "./select";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group";

export type MailEditorHandle = {
	isComposing: () => boolean;
	document: () => MailDocument;
	setDisabled: (disabled: boolean) => void;
	replace: (document: MailDocument) => void;
	insert: (nodes: MailNode[]) => void;
	image: (assetId: string, alt: string) => void;
	positionImageDrop: (left: number, top: number) => void;
	removeImage: (assetId: string) => void;
	recovery: () => { document: unknown; text: string };
	signature: (signature: MailNode) => void;
};
export type MailEditorLabels = {
	body: string;
	bold: string;
	italic: string;
	underline: string;
	bullets: string;
	numbers: string;
	link: string;
	linkUrl: string;
	apply: string;
	cancel: string;
	table: string;
	image: string;
	imageResize?: string;
	undo: string;
	redo: string;
	fontFamily?: string;
	fontSize?: string;
	fontColor?: string;
	highlight?: string;
	noHighlight?: string;
	lineSpacing?: string;
	defaultSpacing?: string;
	formatPainter?: string;
	alignLeft?: string;
	alignCenter?: string;
	alignRight?: string;
	alignJustify?: string;
	clearFormatting?: string;
	pasteTitle?: string;
	pastePreserve?: string;
	pastePlain?: string;
	pasteStale?: string;
};
export type { MailEditorDefaultFormatting } from "../lib/mail-editor-formatting";

const paintableMarks = ["bold", "italic", "underline", "strike", "textStyle"];
type CopiedFormatting = {
	marks: readonly import("@tiptap/pm/model").Mark[];
	paragraph: { textAlign: string | null; lineHeight: string | null };
};

function omitMarksFromInlineNodes({ tr }: { tr: Transaction }) {
	const { from, to } = tr.selection;
	if (from === to) return true;
	tr.doc.nodesBetween(from, to, (node, position) => {
		if (node.isInline && !node.isText && node.marks.length)
			tr.removeMark(position, position + node.nodeSize);
	});
	return true;
}

export function MailEditor({
	initialContent,
	imageUrl,
	onChange,
	onInvalid,
	onNotice,
	onImage,
	onPasteImages,
	disabled = false,
	autofocus = false,
	defaultFormatting,
	pasteFormat = "preserve",
	spellCheck = true,
	labels,
	toolbarEnd,
	ref,
}: {
	initialContent: MailDocument;
	imageUrl: (assetId: string) => string;
	onChange: (document: MailDocument) => void;
	onInvalid: (error: string | null) => void;
	onNotice?: (notice: string) => void;
	onImage?: () => void;
	onPasteImages?: (files: File[]) => void;
	disabled?: boolean;
	autofocus?: false | "start" | "end";
	defaultFormatting?: MailEditorDefaultFormatting;
	pasteFormat?: MailPreferences["pasteFormat"];
	spellCheck?: boolean;
	labels: MailEditorLabels;
	toolbarEnd?: ReactNode;
	ref?: Ref<MailEditorHandle>;
}) {
	const editorLock = useRef(false);
	const live = useRef({
		imageUrl,
		onChange,
		onInvalid,
		onNotice,
		onPasteImages,
		disabled: disabled || editorLock.current,
		propDisabled: disabled,
		defaultFormatting,
		pasteFormat,
	});
	live.current = {
		imageUrl,
		onChange,
		onInvalid,
		onNotice,
		onPasteImages,
		disabled: disabled || editorLock.current,
		propDisabled: disabled,
		defaultFormatting,
		pasteFormat,
	};
	const linkInputId = useId();
	const [linkOpen, setLinkOpen] = useState(false);
	const [linkUrl, setLinkUrl] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [painting, setPainting] = useState(false);
	const copiedFormatting = useRef<CopiedFormatting | null>(null);
	const clipboardHasImages = useRef(false);
	const [pendingPaste, setPendingPaste] = useState<{
		view: Editor["view"];
		document: Editor["state"]["doc"];
		from: number;
		to: number;
		slice: Slice;
		text: string;
	} | null>(null);
	const pendingPasteRef = useRef(pendingPaste);
	if (disabled) pendingPasteRef.current = null;
	const editor = useEditor({
		immediatelyRender: false,
		autofocus,
		editable: !disabled,
		content: initialContent,
		extensions: [
			StarterKit.configure({
				heading: false,
				codeBlock: false,
				horizontalRule: false,
				trailingNode: false,
				hardBreak: { keepMarks: false },
				link: {
					openOnClick: false,
					autolink: false,
					isAllowedUri: (url) => {
						try {
							safeMailLink(url);
							return true;
						} catch {
							return false;
						}
					},
				},
			}),
			TableKit.configure({ table: false, tableCell: false, tableHeader: false }),
			Table.extend({
				addAttributes() {
					return {
						...this.parent?.(),
						layout: {
							default: null,
							parseHTML: (element) => {
								const layout = element.getAttribute("data-mail-layout");
								return layout === "plain" || layout === "banner" ? layout : null;
							},
							renderHTML: (attrs) =>
								attrs.layout === "plain" || attrs.layout === "banner"
									? {
											"data-mail-layout": attrs.layout,
											class: `mail-plain-table mail-${attrs.layout}-table`,
										}
									: {},
						},
					};
				},
			}).configure({ resizable: false }),
			...[TableCell, TableHeader].map((cell) =>
				cell.extend({
					addAttributes() {
						return {
							...this.parent?.(),
							background: {
								default: null,
								parseHTML: (element) => {
									const value = normalizeColor(element.style.backgroundColor);
									return value && /^#[\da-f]{6}$/i.test(value)
										? value.toUpperCase()
										: null;
								},
								renderHTML: (attrs) =>
									attrs.background
										? { style: `background-color:${attrs.background}` }
										: {},
							},
						};
					},
				}),
			),
			Mark.create({
				name: "textStyle",
				addAttributes: () => ({
					fontFamily: { default: null, rendered: false },
					fontSize: { default: null, rendered: false },
					color: { default: null, rendered: false },
					backgroundColor: { default: null, rendered: false },
				}),
				parseHTML: () => [
					{
						tag: "span[style]",
						getAttrs: (element) => {
							const backgroundColor = normalizeColor(
								element.style.backgroundColor,
							);
							const attrs = {
								fontFamily:
									element.style.fontFamily.replace(/["']/g, "") || null,
								fontSize: element.style.fontSize || null,
								color: normalizeColor(element.style.color),
								backgroundColor:
									backgroundColor && /^#[\da-f]{6}$/i.test(backgroundColor)
										? backgroundColor
										: null,
							};
							try {
								return readMailTextStyle(attrs);
							} catch {
								return false;
							}
						},
					},
				],
				renderHTML: ({ mark }) => {
					const attrs = readMailTextStyle(mark.attrs);
					const style = [
						attrs.fontFamily ? `font-family:${attrs.fontFamily}` : "",
						attrs.fontSize ? `font-size:${attrs.fontSize}` : "",
						attrs.color ? `color:${attrs.color}` : "",
						attrs.backgroundColor
							? `background-color:${attrs.backgroundColor}`
							: "",
					]
						.filter(Boolean)
						.join(";");
					return ["span", style ? { style } : {}, 0];
				},
			}),
			Extension.create({
				name: "mailParagraphFormatting",
				addGlobalAttributes: () => [
					{
						types: ["paragraph"],
						attributes: {
							textAlign: {
								default: null,
								parseHTML: (element) =>
									["left", "center", "right", "justify"].includes(
										element.style.textAlign,
									)
										? element.style.textAlign
										: null,
								renderHTML: (attrs) =>
									attrs.textAlign
										? { style: `text-align:${attrs.textAlign}` }
										: {},
							},
							lineHeight: {
								default: null,
								parseHTML: (element) =>
									MAIL_LINE_HEIGHTS.find(
										(value) => value === element.style.lineHeight,
									) ?? null,
								renderHTML: (attrs) =>
									attrs.lineHeight ? { style: `line-height:${attrs.lineHeight}` } : {},
							},
						},
					},
				],
			}),
			Node.create({
				name: "image",
				inline: true,
				group: "inline",
				atom: true,
				addAttributes: () => ({
					assetId: { default: null },
					alt: { default: "" },
					width: { default: null },
				}),
				parseHTML: () => [
					{
						tag: "img[data-mail-asset]",
						getAttrs: (element) => ({
							assetId: element.getAttribute("data-mail-asset"),
							alt: element.getAttribute("alt") ?? "",
							width: Number(element.getAttribute("width")) || null,
						}),
					},
				],
				renderHTML: ({ node }) => [
					"img",
					{
						"data-mail-asset": node.attrs.assetId,
						src: live.current.imageUrl(node.attrs.assetId),
						alt: node.attrs.alt,
						width: node.attrs.width,
					},
				],
				addNodeView() {
					return ({ node, getPos, editor }) =>
						createMailImageNodeView({
							node,
							getPos,
							editor,
							imageUrl: (assetId) => live.current.imageUrl(assetId),
							resizeLabel: labels.imageResize ?? "调整图片大小",
						});
				},
			}),
			Node.create({
				name: "signature",
				group: "block",
				content: "block+",
				defining: true,
				addAttributes: () => ({ key: { default: null } }),
				parseHTML: () => [
					{
						tag: "div[data-mail-signature]",
						getAttrs: (element) => ({
							key: element.getAttribute("data-mail-signature"),
						}),
					},
				],
				renderHTML: ({ node, HTMLAttributes }) => [
					"div",
					mergeAttributes(HTMLAttributes, {
						"data-mail-signature": node.attrs.key,
					}),
					0,
				],
			}),
		],
		editorProps: {
			handlePaste: (view, event, slice) => {
				if (live.current.disabled || !view.editable || view.composing)
					return true;
				const format = live.current.pasteFormat;
				const clipboard = event.clipboardData;
				const imageFiles = mailClipboardImageFiles(clipboard);
				if (imageFiles.length && live.current.onPasteImages) {
					event.preventDefault();
					clipboardHasImages.current = false;
					live.current.onPasteImages(imageFiles);
					return true;
				}
				const text =
					clipboard?.getData("text/plain") ||
					slice.content.textBetween(0, slice.content.size, "\n");
				if (format === "ask" && clipboard?.getData("text/html")) {
					const pending = {
						view,
						document: view.state.doc,
						from: view.state.selection.from,
						to: view.state.selection.to,
						slice,
						text,
					};
					pendingPasteRef.current = pending;
					setPendingPaste(pending);
					return true;
				}
				insertPaste(
					view,
					format === "plain" ? "plain" : "preserve",
					text,
					slice,
					!clipboard?.getData("text/html") && !!clipboard?.getData("text/plain"),
				);
				return true;
			},
			handleTextInput: (view, from, to, text) => {
				if (live.current.disabled || !view.editable) return false;
				const attrs = typingStyle(view.state, live.current.defaultFormatting);
				const mark = view.state.schema.marks.textStyle;
				if (!attrs || !mark) return false;
				const transaction = view.state.tr.insertText(text, from, to);
				transaction.addMark(from, from + text.length, mark.create(attrs));
				view.dispatch(transaction);
				return true;
			},
			handleDOMEvents: {
				paste: (_view, event) => {
					clipboardHasImages.current =
						Boolean(live.current.onPasteImages) &&
						mailClipboardImageFiles((event as ClipboardEvent).clipboardData)
							.length > 0;
					return false;
				},
				beforeinput: (view, event) => {
					if (
						live.current.disabled ||
						!view.editable ||
						!event.inputType.startsWith("insert")
					)
						return false;
					const attrs = typingStyle(view.state, live.current.defaultFormatting);
					const mark = view.state.schema.marks.textStyle;
					if (attrs && mark && view.state.selection.empty)
						view.dispatch(view.state.tr.addStoredMark(mark.create(attrs)));
					return false;
				},
			},
			transformPastedHTML: (html) => {
				if (
					/<(?:img|h[1-6]|pre|iframe|svg)\b/i.test(html) &&
					!clipboardHasImages.current
				)
					live.current.onNotice?.(
						"Unsupported paste formatting was simplified. Clipboard images were not imported; use Insert image to upload them.",
					);
				return html.replace(/<img\b[^>]*>/gi, "");
			},
			attributes: {
				role: "textbox",
				spellcheck: String(spellCheck),
				"aria-label": labels.body,
				"aria-multiline": "true",
				class:
					"mail-editor-body min-h-48 p-3 outline-none [&_p]:my-0 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_table]:w-full [&_table]:table-fixed [&_table]:border-collapse [&_td]:border [&_td]:p-2 [&_th]:border [&_th]:p-2 [&_blockquote]:border-l [&_blockquote]:pl-3 [&_img]:max-w-full",
			},
		},
		onCreate: ({ editor }) =>
			applyTypingDefaults(editor, live.current.defaultFormatting),
		onFocus: ({ editor }) =>
			applyTypingDefaults(editor, live.current.defaultFormatting),
		onSelectionUpdate: ({ editor }) => {
			if (editor.state.selection.$from.parent.content.size === 0)
				applyTypingDefaults(editor, live.current.defaultFormatting);
		},
		onUpdate: ({ editor }) => {
			try {
				const document = readMailDocument(editor.getJSON());
				live.current.onInvalid(null);
				live.current.onChange(document);
				setError(null);
			} catch (error) {
				const message =
					error instanceof Error ? error.message : "Invalid mail content.";
				live.current.onInvalid(message);
				setError(message);
			}
		},
	});
	const state = useEditorState({
		editor,
		selector: ({ editor }) =>
			editor
				? {
						bold: editor.isActive("bold"),
						italic: editor.isActive("italic"),
						underline: editor.isActive("underline"),
						fontFamily: editor.getAttributes("textStyle").fontFamily,
						fontSize: editor.getAttributes("textStyle").fontSize,
						color: editor.getAttributes("textStyle").color,
						backgroundColor: editor.getAttributes("textStyle").backgroundColor,
						textAlign: editor.getAttributes("paragraph").textAlign,
						lineHeight: editor.getAttributes("paragraph").lineHeight,
						undo: editor.can().undo(),
						redo: editor.can().redo(),
					}
				: null,
	});
	useImperativeHandle(ref, () => {
		const locked = disabled || editorLock.current;
		if (editor && editor.isEditable === locked)
			editor.setEditable(!locked, false);
		return {
			isComposing: () => editor?.view.composing ?? false,
			document: () => {
				if (editor?.view.composing)
					throw new Error(
						"Finish the current text composition before saving or sending.",
					);
				return readMailDocument(editor?.getJSON() ?? initialContent);
			},
			setDisabled: (disabled) => {
				editorLock.current = disabled;
				live.current.disabled = disabled || live.current.propDisabled;
				if (disabled) {
					pendingPasteRef.current = null;
					setPendingPaste(null);
					copiedFormatting.current = null;
					setPainting(false);
				}
				editor?.setEditable(!live.current.disabled, false);
			},
			recovery: () => ({
				document: editor?.getJSON() ?? initialContent,
				text: editor?.view.dom.innerText ?? "",
			}),
			replace: (document) => {
				if (editor) {
					editor.commands.setContent(document);
					if (editor.state.selection.$from.parent.content.size === 0)
						applyTypingDefaults(editor, live.current.defaultFormatting);
				}
			},
			insert: (nodes) => {
				if (!editor) return;
				if (editor.view.composing)
					throw new Error(
						"Finish the current text composition before inserting text.",
					);
				const formatting = live.current.defaultFormatting;
				const fontFamily = MAIL_FONT_FAMILIES.find(
					(font) => font === formatting?.fontFamily,
				);
				const fontSize = MAIL_FONT_SIZES.find(
					(size) => size === formatting?.fontSize,
				);
				const fontColor = MAIL_FONT_COLORS.find(
					(color) =>
						color === (formatting?.color ?? formatting?.fontColor ?? "#000000"),
				);
				const content =
					fontFamily && fontSize && fontColor
						? applyMailDefaultFormatting(
								{ type: "doc", content: nodes },
								{ fontFamily, fontSize, fontColor },
							).content
						: nodes;
				editor.chain().focus().insertContent(content).run();
			},
			image: (assetId, alt) => {
				if (editor)
					editor
						.chain()
						.focus()
						.insertContent({ type: "image", attrs: { assetId, alt } })
						.run();
			},
			positionImageDrop: (left, top) => {
				if (!editor?.isEditable || editor.view.composing) return;
				const position =
					editor.view.posAtCoords({ left, top })?.pos ?? editor.state.selection.to;
				const point = editor.state.doc.resolve(position);
				editor.view.dispatch(
					editor.state.tr.setSelection(TextSelection.between(point, point)),
				);
			},
			removeImage: (assetId) => {
				if (!editor) return;
				const transaction = editor.state.tr;
				const positions: { position: number; size: number }[] = [];
				editor.state.doc.descendants((node, position) => {
					if (node.type.name === "image" && node.attrs.assetId === assetId)
						positions.push({ position, size: node.nodeSize });
				});
				for (const item of positions.reverse())
					transaction.delete(item.position, item.position + item.size);
				editor.view.dispatch(transaction);
			},
			signature: (signature) => {
				if (editor)
					editor.commands.setContent(
						insertMailSignature(readMailDocument(editor.getJSON()), signature),
					);
			},
		};
	}, [editor, initialContent, disabled]);
	const unavailable = disabled || editorLock.current || !editor;
	const highlightColors: readonly string[] = state?.backgroundColor
		? [...new Set([...MAIL_HIGHLIGHT_COLORS, state.backgroundColor])]
		: MAIL_HIGHLIGHT_COLORS;
	function stopPainting() {
		copiedFormatting.current = null;
		setPainting(false);
	}
	function togglePainter() {
		if (!editor || unavailable) return;
		if (copiedFormatting.current) {
			stopPainting();
			return;
		}
		const { selection, storedMarks } = editor.state;
		const marks = selection.empty
			? storedMarks ?? selection.$from.marks()
			: selection.$from.nodeAfter?.marks ?? selection.$from.marks();
		copiedFormatting.current = {
			marks: marks.filter((mark) => paintableMarks.includes(mark.type.name)),
			paragraph: {
				textAlign: state?.textAlign ?? null,
				lineHeight: state?.lineHeight ?? null,
			},
		};
		setPainting(true);
	}
	function paintSelection() {
		const formatting = copiedFormatting.current;
		if (!editor || unavailable || !formatting || editor.view.composing) return;
		const { selection } = editor.state;
		if (selection.empty) return;
		const chain = editor.chain();
		for (const name of paintableMarks) chain.unsetMark(name);
		for (const mark of formatting.marks) chain.setMark(mark.type, mark.attrs);
		chain
			.command(omitMarksFromInlineNodes)
			.updateAttributes("paragraph", formatting.paragraph)
			.run();
		stopPainting();
	}
	function insertPaste(
		view: Editor["view"],
		format: "plain" | "preserve",
		text: string,
		slice: Slice,
		textOnly = false,
	) {
		try {
			if (
				live.current.disabled ||
				view.isDestroyed ||
				!view.editable ||
				view.composing
			)
				return;
			const transaction = mailPasteTransaction(
				view.state,
				format,
				text,
				slice,
				typingStyle(view.state, live.current.defaultFormatting),
				textOnly,
			);
			if (!transaction) return;
			view.dispatch(transaction);
			view.focus();
			setError(null);
		} catch (error) {
			setError(
				error instanceof Error ? error.message : "Invalid pasted mail content.",
			);
		}
	}
	function confirmPaste(format: "plain" | "preserve") {
		const pending = pendingPaste;
		const current = pendingPasteRef.current;
		pendingPasteRef.current = null;
		setPendingPaste(null);
		if (!pending || pending !== current) return;
		if (
			pending.view.isDestroyed ||
			pending.view.state.doc !== pending.document ||
			pending.view.state.selection.from !== pending.from ||
			pending.view.state.selection.to !== pending.to
		) {
			setError(
				labels.pasteStale ??
					"The mail changed. Paste again at the current cursor.",
			);
			return;
		}
		insertPaste(pending.view, format, pending.text, pending.slice);
	}
	function applyLink() {
		try {
			if (!editor || disabled) return;
			if (linkUrl.trim())
				editor
					.chain()
					.focus()
					.extendMarkRange("link")
					.setLink({ href: safeMailLink(linkUrl) })
					.run();
			else editor.chain().focus().extendMarkRange("link").unsetLink().run();
			setError(null);
			setLinkOpen(false);
		} catch (error) {
			setError(error instanceof Error ? error.message : "Invalid mail link.");
		}
	}
	return (
		<div
			data-slot="mail-editor"
			className="flex min-w-0 flex-col rounded-md border bg-background"
		>
			<div
				role="toolbar"
				aria-label={labels.body}
				className="flex flex-wrap items-center gap-1 border-b p-2"
			>
				<Select
					value={
						state?.fontFamily ?? defaultFormatting?.fontFamily ?? "Calibri"
					}
					disabled={unavailable}
					onValueChange={(value) =>
						editor
							?.chain()
							.focus()
							.setMark("textStyle", { fontFamily: value })
							.run()
					}
				>
					<SelectTrigger
						size="sm"
						aria-label={labels.fontFamily ?? "Font family"}
						className="w-auto"
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectGroup>
							{MAIL_FONT_FAMILIES.map((font) => (
								<SelectItem key={font} value={font}>
									{font}
								</SelectItem>
							))}
						</SelectGroup>
					</SelectContent>
				</Select>
				<Select
					value={state?.fontSize ?? `${defaultFormatting?.fontSize ?? 16}px`}
					disabled={unavailable}
					onValueChange={(value) =>
						editor
							?.chain()
							.focus()
							.setMark("textStyle", { fontSize: value })
							.run()
					}
				>
					<SelectTrigger
						size="sm"
						aria-label={labels.fontSize ?? "Font size"}
						className="w-auto"
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectGroup>
							{MAIL_FONT_SIZES.map((size) => (
								<SelectItem key={size} value={`${size}px`}>
									{size}
								</SelectItem>
							))}
						</SelectGroup>
					</SelectContent>
				</Select>
				<Select
					value={
						state?.color ??
						defaultFormatting?.color ??
						defaultFormatting?.fontColor ??
						"#000000"
					}
					disabled={unavailable}
					onValueChange={(value) =>
						editor?.chain().focus().setMark("textStyle", { color: value }).run()
					}
				>
					<SelectTrigger
						size="sm"
						aria-label={labels.fontColor ?? "Text color"}
						data-mail-editor-color
						className="w-auto"
					>
						<SelectValue>
							<span
								aria-hidden="true"
								style={{
									color:
										state?.color ??
										defaultFormatting?.color ??
										defaultFormatting?.fontColor ??
										"#000000",
								}}
							>
								A
							</span>
						</SelectValue>
					</SelectTrigger>
					<SelectContent>
						<SelectGroup>
							{MAIL_FONT_COLORS.map((color) => (
								<SelectItem key={color} value={color}>
									<span
										aria-hidden="true"
										className="size-3 rounded-sm border"
										style={{ backgroundColor: color }}
									/>
									{color}
								</SelectItem>
							))}
						</SelectGroup>
					</SelectContent>
				</Select>
				<Select
					value={state?.backgroundColor ?? "none"}
					disabled={unavailable}
					onValueChange={(value) =>
						editor
							?.chain()
							.focus()
							.setMark("textStyle", {
								backgroundColor: value === "none" ? null : value,
							})
							.command(omitMarksFromInlineNodes)
							.run()
					}
				>
					<SelectTrigger
						size="sm"
						aria-label={labels.highlight ?? "Text highlight"}
						title={labels.highlight ?? "Text highlight"}
						className="w-auto"
					>
						<SelectValue>
							<Highlighter
								aria-hidden="true"
								style={{ backgroundColor: state?.backgroundColor }}
							/>
						</SelectValue>
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="none">
							{labels.noHighlight ?? "No highlight"}
						</SelectItem>
						{highlightColors.map((color) => (
							<SelectItem key={color} value={color}>
								<span
									aria-hidden="true"
									className="size-3 rounded-sm border"
									style={{ backgroundColor: color }}
								/>
								{color}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<Select
					value={state?.lineHeight ?? "default"}
					disabled={unavailable}
					onValueChange={(value) =>
						editor
							?.chain()
							.focus()
							.updateAttributes("paragraph", {
								lineHeight: value === "default" ? null : value,
							})
							.run()
					}
				>
					<SelectTrigger
						size="sm"
						aria-label={labels.lineSpacing ?? "Line spacing"}
						title={labels.lineSpacing ?? "Line spacing"}
						className="w-auto"
					>
						<SelectValue>
							<ListEnd aria-hidden="true" />
						</SelectValue>
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="default">
							{labels.defaultSpacing ?? "Default spacing"}
						</SelectItem>
						{MAIL_LINE_HEIGHTS.map((value) => (
							<SelectItem key={value} value={value}>
								{value}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<Button
					type="button"
					size="icon-sm"
					variant={painting ? "secondary" : "ghost"}
					disabled={unavailable}
					aria-label={labels.formatPainter ?? "Format painter"}
					title={labels.formatPainter ?? "Format painter"}
					aria-pressed={painting}
					onMouseDown={(event) => event.preventDefault()}
					onClick={togglePainter}
				>
					<PaintRoller />
				</Button>
				<ToggleGroup
					type="multiple"
					size="sm"
					variant="outline"
					disabled={unavailable}
					value={[
						...(state?.bold ? ["bold"] : []),
						...(state?.italic ? ["italic"] : []),
						...(state?.underline ? ["underline"] : []),
					]}
					onValueChange={(values) => {
						if (!editor || disabled) return;
						if (values.includes("bold") !== state?.bold)
							editor.chain().focus().toggleBold().run();
						if (values.includes("italic") !== state?.italic)
							editor.chain().focus().toggleItalic().run();
						if (values.includes("underline") !== state?.underline)
							editor.chain().focus().toggleUnderline().run();
					}}
				>
					<ToggleGroupItem value="bold" aria-label={labels.bold}>
						<Bold />
					</ToggleGroupItem>
					<ToggleGroupItem value="italic" aria-label={labels.italic}>
						<Italic />
					</ToggleGroupItem>
					<ToggleGroupItem value="underline" aria-label={labels.underline}>
						<Underline />
					</ToggleGroupItem>
				</ToggleGroup>
				<ToggleGroup
					type="single"
					size="sm"
					variant="outline"
					disabled={unavailable}
					value={state?.textAlign ?? "left"}
					onValueChange={(value) => {
						if (value)
							editor
								?.chain()
								.focus()
								.updateAttributes("paragraph", { textAlign: value })
								.run();
					}}
				>
					<ToggleGroupItem
						value="left"
						aria-label={labels.alignLeft ?? "Align left"}
					>
						<AlignLeft />
					</ToggleGroupItem>
					<ToggleGroupItem
						value="center"
						aria-label={labels.alignCenter ?? "Align center"}
					>
						<AlignCenter />
					</ToggleGroupItem>
					<ToggleGroupItem
						value="right"
						aria-label={labels.alignRight ?? "Align right"}
					>
						<AlignRight />
					</ToggleGroupItem>
					<ToggleGroupItem
						value="justify"
						aria-label={labels.alignJustify ?? "Justify"}
					>
						<AlignJustify />
					</ToggleGroupItem>
				</ToggleGroup>
				<Button
					type="button"
					size="icon-sm"
					variant="ghost"
					disabled={unavailable}
					aria-label={labels.clearFormatting ?? "Clear formatting"}
					onClick={() => {
						editor
							?.chain()
							.focus()
							.unsetAllMarks()
							.updateAttributes("paragraph", {
								textAlign: null,
								lineHeight: null,
							})
							.run();
						if (editor) applyTypingDefaults(editor, defaultFormatting);
					}}
				>
					<RemoveFormatting />
				</Button>
				<Button
					type="button"
					size="icon-sm"
					variant="ghost"
					disabled={unavailable}
					aria-label={labels.bullets}
					onClick={() => editor?.chain().focus().toggleBulletList().run()}
				>
					<List />
				</Button>
				<Button
					type="button"
					size="icon-sm"
					variant="ghost"
					disabled={unavailable}
					aria-label={labels.numbers}
					onClick={() => editor?.chain().focus().toggleOrderedList().run()}
				>
					<ListOrdered />
				</Button>
				<Button
					type="button"
					size="icon-sm"
					variant="ghost"
					disabled={unavailable}
					aria-label={labels.link}
					onClick={() => {
						setLinkUrl(editor?.getAttributes("link").href ?? "");
						setLinkOpen(true);
					}}
				>
					<Link2 />
				</Button>
				<Button
					type="button"
					size="icon-sm"
					variant="ghost"
					disabled={unavailable}
					aria-label={labels.table}
					onClick={() =>
						editor
							?.chain()
							.focus()
							.insertTable({ rows: 3, cols: 2, withHeaderRow: true })
							.run()
					}
				>
					<Table2 />
				</Button>
				{onImage ? (
					<Button
						type="button"
						size="icon-sm"
						variant="ghost"
						disabled={unavailable}
						aria-label={labels.image}
						onClick={onImage}
					>
						<ImagePlus />
					</Button>
				) : null}
				<Button
					type="button"
					size="icon-sm"
					variant="ghost"
					disabled={unavailable || !state?.undo}
					aria-label={labels.undo}
					onClick={() => editor?.chain().focus().undo().run()}
				>
					<Undo2 />
				</Button>
				<Button
					type="button"
					size="icon-sm"
					variant="ghost"
					disabled={unavailable || !state?.redo}
					aria-label={labels.redo}
					onClick={() => editor?.chain().focus().redo().run()}
				>
					<Redo2 />
				</Button>
				{toolbarEnd}
			</div>
			<EditorContent
				data-slot="mail-editor-document"
				editor={editor}
				className={painting ? "[&_.ProseMirror]:cursor-crosshair" : undefined}
				onMouseUp={() => {
					if (copiedFormatting.current) requestAnimationFrame(paintSelection);
				}}
				onKeyUp={(event) => {
					if (!copiedFormatting.current) return;
					if (event.key === "Escape") stopPainting();
					else if (event.key === "Shift") paintSelection();
				}}
				ref={(element) => {
					if (element)
						editor?.setEditable(!(disabled || editorLock.current), false);
				}}
			/>
			{error ? (
				<Alert variant="destructive">
					<AlertDescription>{error}</AlertDescription>
				</Alert>
			) : null}
			<Dialog open={linkOpen} onOpenChange={setLinkOpen}>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>{labels.link}</DialogTitle>
					</DialogHeader>
					<FieldGroup>
						<Field>
							<FieldLabel htmlFor={linkInputId}>{labels.linkUrl}</FieldLabel>
							<Input
								id={linkInputId}
								value={linkUrl}
								onChange={(event) => setLinkUrl(event.target.value)}
								autoFocus
							/>
						</Field>
					</FieldGroup>
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => setLinkOpen(false)}
						>
							{labels.cancel}
						</Button>
						<Button type="button" disabled={disabled} onClick={applyLink}>
							{labels.apply}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
			<Dialog
				open={
					!!pendingPaste &&
					pendingPaste === pendingPasteRef.current &&
					!disabled
				}
				onOpenChange={(open) => {
					if (!open) {
						pendingPasteRef.current = null;
						setPendingPaste(null);
					}
				}}
			>
				<DialogContent>
					<DialogHeader>
						<DialogTitle>{labels.pasteTitle ?? "Paste formatting"}</DialogTitle>
					</DialogHeader>
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => {
								pendingPasteRef.current = null;
								setPendingPaste(null);
							}}
						>
							{labels.cancel}
						</Button>
						<Button
							type="button"
							variant="outline"
							disabled={unavailable}
							onClick={() => confirmPaste("plain")}
						>
							{labels.pastePlain ?? "Paste as plain text"}
						</Button>
						<Button
							type="button"
							disabled={unavailable}
							onClick={() => confirmPaste("preserve")}
						>
							{labels.pastePreserve ?? "Keep formatting"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>
		</div>
	);
}

function normalizeColor(value: string): string | null {
	if (!value) return null;
	if (/^#[\da-f]{6}$/i.test(value)) return value.toUpperCase();
	const match = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(value);
	return match
		? `#${match
				.slice(1)
				.map((part) => Number(part).toString(16).padStart(2, "0"))
				.join("")}`.toUpperCase()
		: value;
}
function applyTypingDefaults(
	editor: import("@tiptap/core").Editor,
	formatting?: MailEditorDefaultFormatting,
) {
	if (
		!formatting ||
		!editor.isEditable ||
		editor.isActive("signature") ||
		editor.isActive("blockquote") ||
		!editor.state.selection.empty
	)
		return;
	const attrs = typingStyle(editor.state, formatting);
	if (attrs) editor.commands.setMark("textStyle", attrs);
}

function typingStyle(
	state: import("@tiptap/core").Editor["state"],
	formatting?: MailEditorDefaultFormatting,
) {
	const position = state.selection.$from;
	const ancestors = Array.from(
		{ length: position.depth },
		(_, index) => position.node(index + 1).type.name,
	);
	const current =
		(state.storedMarks ?? position.marks()).find(
			(mark) => mark.type.name === "textStyle",
		)?.attrs ?? {};
	return mailTypingStyle(formatting, current, ancestors);
}

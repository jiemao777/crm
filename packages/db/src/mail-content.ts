import {
	MAIL_FONT_COLORS,
	MAIL_FONT_FAMILIES,
	MAIL_FONT_SIZES,
	type MailPreferences,
} from "./mail-preferences";

export type MailTextStyle = {
	fontFamily?: string;
	fontSize?: string;
	color?: string;
	backgroundColor?: string;
};
export type MailDefaultFormatting = Pick<
	MailPreferences,
	"fontFamily" | "fontSize" | "fontColor"
>;
export type MailMark = {
	type:
		| "bold"
		| "italic"
		| "underline"
		| "strike"
		| "code"
		| "link"
		| "textStyle";
	attrs?: MailTextStyle & { href?: string };
};
export type MailNode = {
	type:
		| "doc"
		| "paragraph"
		| "text"
		| "hardBreak"
		| "blockquote"
		| "bulletList"
		| "orderedList"
		| "listItem"
		| "table"
		| "tableRow"
		| "tableCell"
		| "tableHeader"
		| "image"
		| "signature";
	text?: string;
	attrs?: Record<string, string | number | number[] | null>;
	marks?: MailMark[];
	content?: MailNode[];
};
export type MailDocument = MailNode & { type: "doc"; content: MailNode[] };
export type MailInlineAsset = { id: string; cid: string; mimeType: string };
export const MAX_MAIL_IMAGE_WIDTH = 4096;
export const MAIL_LINE_HEIGHTS = ["1", "1.15", "1.5", "2", "2.5", "3"] as const;
export const MAIL_HIGHLIGHT_COLORS = [
	"#FFF2A8",
	"#FED7AA",
	"#FBCFE8",
	"#C7D2FE",
	"#BAE6FD",
	"#BBF7D0",
] as const;
export const MAIL_INLINE_IMAGE_TYPES = [
	"image/png",
	"image/jpeg",
	"image/gif",
	"image/webp",
] as const;
export const MAX_MAIL_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_MAIL_ATTACHMENTS_BYTES = 2 * MAX_MAIL_ATTACHMENT_BYTES;

const blocks = new Set([
	"paragraph",
	"blockquote",
	"bulletList",
	"orderedList",
	"table",
	"signature",
]);
const marks = new Set([
	"bold",
	"italic",
	"underline",
	"strike",
	"code",
	"link",
	"textStyle",
]);
const imageTypes = new Set<string>(MAIL_INLINE_IMAGE_TYPES);

function record(value: unknown): Record<string, unknown> {
	if (!value || typeof value !== "object" || Array.isArray(value))
		throw new Error("Invalid mail document structure.");
	return value as Record<string, unknown>;
}
function keys(value: Record<string, unknown>, allowed: string[]) {
	if (Object.keys(value).some((key) => !allowed.includes(key)))
		throw new Error("Unsupported mail document attribute.");
}
function boundedString(value: unknown, maximum: number) {
	if (typeof value !== "string" || value.length > maximum)
		throw new Error("Invalid mail document text.");
	return value;
}
function integer(value: unknown, minimum: number, maximum: number) {
	if (
		typeof value !== "number" ||
		!Number.isInteger(value) ||
		value < minimum ||
		value > maximum
	)
		throw new Error("Invalid mail table or list dimensions.");
	return value;
}
export function safeMailLink(value: unknown): string {
	const href = boundedString(value, 2048).trim();
	if (
		[...href].some(
			(character) =>
				character.charCodeAt(0) <= 32 || character.charCodeAt(0) === 127,
		) ||
		/%0[ad]|%00/i.test(href)
	)
		throw new Error("Unsafe mail link.");
	let url: URL;
	try {
		url = new URL(href);
	} catch {
		throw new Error(
			"Mail links need an explicit http, https, mailto or tel protocol.",
		);
	}
	if (
		!["http:", "https:", "mailto:", "tel:"].includes(url.protocol) ||
		url.username ||
		url.password
	)
		throw new Error("Unsafe mail link.");
	if ((url.protocol === "http:" || url.protocol === "https:") && !url.hostname)
		throw new Error("Invalid mail link.");
	return href;
}
export function readMailTextStyle(value: unknown): MailTextStyle {
	const attrs = record(value);
	keys(attrs, ["fontFamily", "fontSize", "color", "backgroundColor"]);
	const result: MailTextStyle = {};
	if (attrs.fontFamily != null) {
		if (!(MAIL_FONT_FAMILIES as readonly unknown[]).includes(attrs.fontFamily))
			throw new Error("Unsupported mail font.");
		result.fontFamily = String(attrs.fontFamily);
	}
	if (attrs.fontSize != null) {
		if (!MAIL_FONT_SIZES.some((size) => `${size}px` === attrs.fontSize))
			throw new Error("Unsupported mail font size.");
		result.fontSize = String(attrs.fontSize);
	}
	if (attrs.color != null) {
		if (
			typeof attrs.color !== "string" ||
			!(MAIL_FONT_COLORS as readonly string[]).includes(
				attrs.color.toUpperCase(),
			)
		)
			throw new Error("Unsupported mail font color.");
		result.color = attrs.color.toUpperCase();
	}
	if (attrs.backgroundColor != null) {
		if (
			typeof attrs.backgroundColor !== "string" ||
			!/^#[\da-f]{6}$/i.test(attrs.backgroundColor)
		)
			throw new Error("Unsupported mail highlight color.");
		result.backgroundColor = attrs.backgroundColor.toUpperCase();
	}
	return result;
}
export function readMailDocument(input: unknown): MailDocument {
	let count = 0;
	let characters = 0;
	const ancestors = new Set<object>();
	function visit(value: unknown, parent: string, depth: number): MailNode {
		if (++count > 10000 || depth > 32)
			throw new Error("Mail document is too complex.");
		const raw = record(value);
		if (ancestors.has(raw)) throw new Error("Mail document contains a cycle.");
		ancestors.add(raw);
		keys(raw, ["type", "content", "text", "attrs", "marks"]);
		const type = boundedString(raw.type, 30) as MailNode["type"];
		const permitted =
			parent === "root"
				? type === "doc"
				: parent === "paragraph"
					? ["text", "hardBreak", "image"].includes(type)
					: ["bulletList", "orderedList"].includes(parent)
						? type === "listItem"
						: parent === "table"
							? type === "tableRow"
							: parent === "tableRow"
								? ["tableCell", "tableHeader"].includes(type)
								: blocks.has(type);
		if (!permitted)
			throw new Error("Unsupported mail document node or nesting.");
		const node: MailNode = { type };
		if (type === "text") {
			node.text = boundedString(raw.text, 200000);
			characters += node.text.length;
			if (!node.text || characters > 200000)
				throw new Error("Mail body exceeds 200000 characters.");
		} else if (raw.text !== undefined)
			throw new Error("Only text nodes may contain text.");
		if (raw.marks !== undefined) {
			if (type !== "text" || !Array.isArray(raw.marks) || raw.marks.length > 7)
				throw new Error("Invalid mail formatting.");
			const seen = new Set<string>();
			node.marks = raw.marks.map((value) => {
				const mark = record(value);
				keys(mark, ["type", "attrs"]);
				if (
					typeof mark.type !== "string" ||
					!marks.has(mark.type) ||
					seen.has(mark.type)
				)
					throw new Error("Unsupported mail formatting.");
				seen.add(mark.type);
				if (mark.type === "link") {
					const attrs = record(mark.attrs);
					keys(attrs, ["href", "target", "rel", "class", "title"]);
					if (attrs.title !== undefined && attrs.title !== null)
						boundedString(attrs.title, 2000);
					return { type: "link", attrs: { href: safeMailLink(attrs.href) } };
				}
				if (mark.type === "textStyle")
					return {
						type: "textStyle",
						attrs: readMailTextStyle(mark.attrs ?? {}),
					};
				if (mark.attrs !== undefined && Object.keys(record(mark.attrs)).length)
					throw new Error("Unsupported formatting attribute.");
				return { type: mark.type as MailMark["type"] };
			});
			node.marks.sort((a, b) => a.type.localeCompare(b.type));
		}
		if (type === "image") {
			const attrs = record(raw.attrs);
			keys(attrs, ["assetId", "alt", "width"]);
			const assetId = boundedString(attrs.assetId, 100);
			if (!/^[a-zA-Z0-9_-]+$/.test(assetId))
				throw new Error("Invalid inline image asset.");
			node.attrs = { assetId, alt: boundedString(attrs.alt ?? "", 500) };
			if (attrs.width != null) {
				if (
					typeof attrs.width !== "number" ||
					!Number.isInteger(attrs.width) ||
					attrs.width < 1 ||
					attrs.width > MAX_MAIL_IMAGE_WIDTH
				)
					throw new Error("Invalid mail image width.");
				node.attrs.width = attrs.width;
			}
		} else if (type === "signature") {
			const attrs = record(raw.attrs);
			keys(attrs, ["key"]);
			node.attrs = { key: boundedString(attrs.key, 100) };
		} else if (type === "orderedList") {
			const attrs = raw.attrs === undefined ? {} : record(raw.attrs);
			keys(attrs, ["start", "type"]);
			if (attrs.type != null && attrs.type !== "1")
				throw new Error("Unsupported list style.");
			node.attrs = { start: integer(attrs.start ?? 1, 1, 10000) };
		} else if (type === "table") {
			const attrs = raw.attrs === undefined ? {} : record(raw.attrs);
			keys(attrs, ["layout"]);
			if (attrs.layout != null) {
				if (attrs.layout !== "plain" && attrs.layout !== "banner")
					throw new Error("Unsupported mail table style.");
				node.attrs = { layout: attrs.layout };
			}
		} else if (type === "tableCell" || type === "tableHeader") {
			const attrs = raw.attrs === undefined ? {} : record(raw.attrs);
			keys(attrs, ["colspan", "rowspan", "colwidth", "align", "background"]);
			node.attrs = {
				colspan: integer(attrs.colspan ?? 1, 1, 20),
				rowspan: integer(attrs.rowspan ?? 1, 1, 100),
			};
			if (attrs.colwidth != null) {
				if (!Array.isArray(attrs.colwidth) || attrs.colwidth.length > 20)
					throw new Error("Invalid mail table width.");
				node.attrs.colwidth = attrs.colwidth.map((width) =>
					integer(width, 1, 1200),
				);
			}
			if (attrs.align != null) {
				if (!["left", "center", "right"].includes(String(attrs.align)))
					throw new Error("Invalid cell alignment.");
				node.attrs.align = String(attrs.align);
			}
			if (attrs.background != null) {
				if (
					typeof attrs.background !== "string" ||
					!/^#[\da-f]{6}$/i.test(attrs.background)
				)
					throw new Error("Invalid cell background.");
				node.attrs.background = attrs.background.toUpperCase();
			}
		} else if (type === "paragraph") {
			const attrs = raw.attrs === undefined ? {} : record(raw.attrs);
			keys(attrs, ["textAlign", "lineHeight"]);
			if (attrs.textAlign != null) {
				if (
					!["left", "center", "right", "justify"].includes(
						String(attrs.textAlign),
					)
				)
					throw new Error("Unsupported mail paragraph alignment.");
				node.attrs = { textAlign: String(attrs.textAlign) };
			}
			if (attrs.lineHeight != null) {
				if (
					!(MAIL_LINE_HEIGHTS as readonly unknown[]).includes(attrs.lineHeight)
				)
					throw new Error("Unsupported mail line spacing.");
				node.attrs = { ...node.attrs, lineHeight: String(attrs.lineHeight) };
			}
		} else if (raw.attrs !== undefined && Object.keys(record(raw.attrs)).length)
			throw new Error("Unsupported mail node attribute.");
		if (["text", "hardBreak", "image"].includes(type)) {
			if (raw.content !== undefined)
				throw new Error("Inline leaf nodes cannot contain children.");
		} else {
			if (raw.content !== undefined && !Array.isArray(raw.content))
				throw new Error("Invalid mail document children.");
			const children = (raw.content ?? []) as unknown[];
			if (type !== "paragraph" && children.length === 0)
				throw new Error("Mail document block is empty.");
			if (type === "table" && children.length > 100)
				throw new Error("Mail table exceeds 100 rows.");
			if (type === "tableRow" && children.length > 20)
				throw new Error("Mail table exceeds 20 columns.");
			node.content = children.map((child) => visit(child, type, depth + 1));
			if (
				type === "tableRow" &&
				node.content.reduce(
					(sum, cell) => sum + Number(cell.attrs?.colspan ?? 1),
					0,
				) > 20
			)
				throw new Error("Mail table exceeds 20 columns.");
			if (type === "listItem" && node.content[0]?.type !== "paragraph")
				throw new Error("Mail list items must start with a paragraph.");
			if (type === "paragraph" && node.content.length === 0)
				delete node.content;
		}
		ancestors.delete(raw);
		return node;
	}
	const document = visit(input, "root", 0) as MailDocument;
	if (JSON.stringify(document).length > 512000)
		throw new Error("Mail document is too large.");
	return document;
}
export function plainMailDocument(text: string): MailDocument {
	return readMailDocument({
		type: "doc",
		content: text.split(/\r?\n/).map((line) => ({
			type: "paragraph",
			...(line ? { content: [{ type: "text", text: line }] } : {}),
		})),
	});
}
function markdownInline(text: string, bold = false): MailNode[] {
	const nodes: MailNode[] = [];
	let index = 0;
	const push = (value: string, strong: boolean) => {
		if (value)
			nodes.push({
				type: "text",
				text: value,
				...(strong ? { marks: [{ type: "bold" as const }] } : {}),
			});
	};
	for (const match of text.matchAll(/\*\*(.+?)\*\*/g)) {
		push(text.slice(index, match.index), bold);
		push(match[1] ?? "", true);
		index = (match.index ?? 0) + match[0].length;
	}
	push(text.slice(index), bold);
	return nodes;
}
export function structuredMailText(text: string): MailDocument {
	const lines = text
		.replace(/\r\n?/g, "\n")
		.split("\n")
		.map((line) => line.replace(/[ \t 　]+$/, ""));
	const content: MailNode[] = [];
	let list: MailNode | null = null;
	let gap = false;
	const push = (node: MailNode) => {
		if (gap && content.length) content.push({ type: "paragraph" });
		gap = false;
		content.push(node);
	};
	for (const line of lines) {
		if (!line.trim()) {
			gap = true;
			continue;
		}
		const bullet = /^\s*[-*+•·]\s+(.*)$/.exec(line);
		const ordered = bullet
			? null
			: /^\s*(\d{1,4})(?:[.)]\s+|、\s*)(.*)$/.exec(line);
		if (bullet || ordered) {
			const type = bullet ? "bulletList" : "orderedList";
			const item: MailNode = {
				type: "listItem",
				content: [
					{
						type: "paragraph",
						content: markdownInline((bullet?.[1] ?? ordered?.[2] ?? "").trim()),
					},
				],
			};
			const current = list as MailNode | null;
			if (current?.type === type) {
				current.content?.push(item);
				gap = false;
			} else {
				const start = Number(ordered?.[1] ?? 1);
				list = {
					type,
					content: [item],
					...(type === "orderedList" && start > 1 && start <= 10000
						? { attrs: { start } }
						: {}),
				};
				push(list);
			}
			continue;
		}
		list = null;
		const heading = /^\s{0,3}#{1,6}\s+(.*)$/.exec(line);
		push({
			type: "paragraph",
			content: heading
				? markdownInline((heading[1] ?? "").trim(), true)
				: markdownInline(line),
		});
	}
	return readMailDocument({
		type: "doc",
		content: content.length ? content : [{ type: "paragraph" }],
	});
}
export function mailDocumentText(document: MailDocument): string {
	function visit(node: MailNode): string {
		if (node.type === "text") return node.text ?? "";
		if (node.type === "hardBreak") return "\n";
		if (node.type === "image") return `[${node.attrs?.alt || "Inline image"}]`;
		const separator =
			node.type === "paragraph" ? "" : node.type === "tableRow" ? "\t" : "\n";
		return (node.content ?? []).map(visit).join(separator);
	}
	return visit(document);
}
export function mailDocumentAssetIds(document: MailDocument): string[] {
	const ids = new Set<string>();
	function visit(node: MailNode) {
		if (node.type === "image") ids.add(String(node.attrs?.assetId));
		for (const child of node.content ?? []) visit(child);
	}
	visit(document);
	return [...ids];
}
function escapeHtml(value: string): string {
	return value.replace(
		/[&<>"']/g,
		(character) =>
			({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
				character
			] ?? character,
	);
}
export function renderMailDocument(
	input: unknown,
	assets: MailInlineAsset[] = [],
) {
	const document = readMailDocument(input);
	const byId = new Map(assets.map((asset) => [asset.id, asset]));
	function visit(node: MailNode, plain = false, parent = ""): string {
		if (node.type === "text") {
			let html = escapeHtml(node.text ?? "");
			for (const mark of node.marks ?? []) {
				if (mark.type === "link")
					html = `<a href="${escapeHtml(mark.attrs?.href ?? "")}" rel="noopener noreferrer">${html}</a>`;
				else if (mark.type === "textStyle") {
					const style = readMailTextStyle(mark.attrs ?? {});
					const css = [
						style.fontFamily ? `font-family:${style.fontFamily}` : "",
						style.fontSize ? `font-size:${style.fontSize}` : "",
						style.color ? `color:${style.color}` : "",
						style.backgroundColor
							? `background-color:${style.backgroundColor}`
							: "",
					]
						.filter(Boolean)
						.join(";");
					if (css) html = `<span style="${css}">${html}</span>`;
				} else {
					const tag = {
						bold: "strong",
						italic: "em",
						underline: "u",
						strike: "s",
						code: "code",
					}[mark.type];
					html = `<${tag}>${html}</${tag}>`;
				}
			}
			return html;
		}
		if (node.type === "hardBreak") return "<br>";
		if (node.type === "image") {
			const asset = byId.get(String(node.attrs?.assetId));
			if (
				!asset ||
				!imageTypes.has(asset.mimeType) ||
				!/^[a-zA-Z0-9._-]+@crm\.local$/.test(asset.cid)
			)
				throw new Error("Inline image is unavailable or unsafe.");
			const width = node.attrs?.width ? ` width="${node.attrs.width}"` : "";
			return `<img src="cid:${asset.cid}" alt="${escapeHtml(String(node.attrs?.alt ?? ""))}"${width} style="max-width:100%;height:auto">`;
		}
		const inner =
			node.type === "table"
				? !!node.attrs?.layout
				: node.type === "tableRow" && plain;
		const children = (node.content ?? [])
			.map((child) => visit(child, inner, node.type))
			.join("");
		if (node.type === "doc") return children;
		if (node.type === "blockquote")
			return parent === "doc"
				? `<blockquote style="margin:0;padding:0;border:0">${children}</blockquote>`
				: `<blockquote style="margin:0 0 0 6px;padding-left:8px;border-left:1px solid #cccccc">${children}</blockquote>`;
		if (node.type === "paragraph") {
			const css = [
				"margin:0",
				node.attrs?.textAlign ? `text-align:${node.attrs.textAlign}` : "",
				node.attrs?.lineHeight ? `line-height:${node.attrs.lineHeight}` : "",
			]
				.filter(Boolean)
				.join(";");
			return `<p style="${css}">${children || "<br>"}</p>`;
		}
		if (node.type === "signature") return `<div>${children}</div>`;
		if (node.type === "orderedList")
			return `<ol start="${node.attrs?.start ?? 1}">${children}</ol>`;
		if (node.type === "table")
			return `<table style="border-collapse:collapse${node.attrs?.layout === "banner" ? ";width:100%" : ""}"><tbody>${children}</tbody></table>`;
		if (node.type === "tableCell" || node.type === "tableHeader") {
			const tag = node.type === "tableHeader" ? "th" : "td";
			const align = node.attrs?.align ? `;text-align:${node.attrs.align}` : "";
			const background = node.attrs?.background
				? `;background-color:${node.attrs.background}`
				: "";
			const box = plain
				? "padding:4px 8px;vertical-align:top"
				: "border:1px solid #cccccc;padding:8px";
			return `<${tag} colspan="${node.attrs?.colspan ?? 1}" rowspan="${node.attrs?.rowspan ?? 1}" style="${box}${align}${background}">${children}</${tag}>`;
		}
		const tag = {
			blockquote: "blockquote",
			bulletList: "ul",
			listItem: "li",
			tableRow: "tr",
		}[node.type];
		return `<${tag}>${children}</${tag}>`;
	}
	return {
		document,
		text: mailDocumentText(document),
		html: visit(document),
		assetIds: mailDocumentAssetIds(document),
	};
}
export function insertMailSignature(
	document: MailDocument,
	signature: MailNode,
): MailDocument {
	const content = document.content.filter((node) => node.type !== "signature");
	const quote = content.findIndex((node) => node.type === "blockquote");
	content.splice(quote < 0 ? content.length : quote, 0, signature);
	return readMailDocument({ type: "doc", content });
}

export function applyMailDefaultFormatting(
	document: MailDocument,
	formatting: MailDefaultFormatting,
): MailDocument {
	const defaults = readMailTextStyle({
		fontFamily: formatting.fontFamily,
		fontSize: `${formatting.fontSize}px`,
		color: formatting.fontColor,
	});
	function visit(node: MailNode): MailNode {
		if (node.type === "signature" || node.type === "blockquote") return node;
		if (node.type === "text") {
			const current = node.marks?.find((mark) => mark.type === "textStyle");
			return {
				...node,
				marks: [
					...(node.marks ?? []).filter((mark) => mark.type !== "textStyle"),
					{ type: "textStyle", attrs: { ...defaults, ...current?.attrs } },
				],
			};
		}
		return {
			...node,
			...(node.content ? { content: node.content.map(visit) } : {}),
		};
	}
	return readMailDocument(visit(document));
}

export function insertMailQuickText(
	document: MailDocument,
	text: string,
	formatting?: MailDefaultFormatting,
): MailDocument {
	if (!text.trim()) throw new Error("Quick text cannot be empty.");
	const inserted = formatting
		? applyMailDefaultFormatting(plainMailDocument(text), formatting)
		: plainMailDocument(text);
	const content = [...document.content];
	const protectedIndex = content.findIndex(
		(node) => node.type === "signature" || node.type === "blockquote",
	);
	content.splice(
		protectedIndex < 0 ? content.length : protectedIndex,
		0,
		...inserted.content,
	);
	return readMailDocument({ type: "doc", content });
}

export type MailPlaceholder = "customerName" | "companyName" | "senderName";
export type MailPlaceholderValues = Partial<Record<MailPlaceholder, string>>;
const placeholderNames = new Set<string>([
	"customerName",
	"companyName",
	"senderName",
]);
function inspectPlaceholderText(text: string): MailPlaceholder[] {
	const found: MailPlaceholder[] = [];
	const remainder = text.replace(/\{\{([^{}]+)\}\}/g, (_match, raw: string) => {
		const name = raw.trim();
		if (!placeholderNames.has(name))
			throw new Error("Unknown mail template placeholder.");
		found.push(name as MailPlaceholder);
		return "";
	});
	if (/\{\{|\}\}/.test(remainder))
		throw new Error(
			"Keep each placeholder in one formatting span and close both braces.",
		);
	return found;
}
export function mailPlaceholderNames(
	document: MailDocument,
	subject = "",
): MailPlaceholder[] {
	const names = new Set(inspectPlaceholderText(subject));
	function visit(node: MailNode) {
		for (const name of inspectPlaceholderText(node.text ?? "")) names.add(name);
		if (
			Object.values(node.attrs ?? {}).some(
				(value) => typeof value === "string" && /\{\{|\}\}/.test(value),
			)
		)
			throw new Error(
				"Placeholders are allowed only in mail text, not attributes.",
			);
		for (const mark of node.marks ?? [])
			if (mark.attrs?.href && /\{\{|\}\}/.test(mark.attrs.href))
				throw new Error("Placeholders are not supported in link URLs.");
		for (const child of node.content ?? []) visit(child);
	}
	visit(document);
	return [...names];
}
export function applyMailPlaceholders(
	document: MailDocument,
	subject: string,
	values: MailPlaceholderValues,
) {
	const needed = mailPlaceholderNames(document, subject);
	for (const name of needed)
		if (!values[name]?.trim())
			throw new Error(
				`Provide a value for ${name} before applying this template.`,
			);
	function replace(text: string) {
		return text.replace(
			/\{\{([^{}]+)\}\}/g,
			(_match, name: string) =>
				values[name.trim() as MailPlaceholder]?.trim() ?? "",
		);
	}
	function visit(node: MailNode): MailNode {
		return {
			...node,
			...(node.text === undefined ? {} : { text: replace(node.text) }),
			...(node.content ? { content: node.content.map(visit) } : {}),
		};
	}
	return {
		subject: replace(subject),
		document: readMailDocument(visit(document)),
	};
}
export function remapMailAssets(
	document: MailDocument,
	mapping: ReadonlyMap<string, string>,
): MailDocument {
	function visit(node: MailNode): MailNode {
		const oldId = node.type === "image" ? String(node.attrs?.assetId) : null;
		return {
			...node,
			...(oldId && mapping.has(oldId)
				? { attrs: { ...node.attrs, assetId: mapping.get(oldId) ?? oldId } }
				: {}),
			...(node.content ? { content: node.content.map(visit) } : {}),
		};
	}
	return readMailDocument(visit(document));
}

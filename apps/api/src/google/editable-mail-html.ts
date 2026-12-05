import {
	MAIL_LINE_HEIGHTS,
	type MailMark,
	type MailNode,
	type MailTextStyle,
	readMailDocument,
	safeMailLink,
} from "@crm/db/mail-content";
import {
	MAIL_FONT_COLORS,
	MAIL_FONT_FAMILIES,
	MAIL_FONT_SIZES,
} from "@crm/db/mail-preferences";
import { type DefaultTreeAdapterTypes, parseFragment } from "parse5";
import {
	inlineContentId,
	pixelWidth,
	skipMailElement,
} from "./mail-quote-images";

type HtmlNode = DefaultTreeAdapterTypes.Node;
type Element = DefaultTreeAdapterTypes.Element;
type Format = { marks: MailMark[]; align?: string; lineHeight?: string };
const blockTags = new Set(
	"address article aside blockquote center dd div dl dt figcaption figure footer h1 h2 h3 h4 h5 h6 header hr li main ol p pre section table ul".split(
		" ",
	),
);
const markTag = new Map<string, MailMark["type"]>([
	["b", "bold"],
	["strong", "bold"],
	["em", "italic"],
	["i", "italic"],
	["u", "underline"],
	["s", "strike"],
	["strike", "strike"],
	["del", "strike"],
	["code", "code"],
]);

function attr(node: Element, name: string) {
	return node.attrs.find((entry) => entry.name === name)?.value;
}

function color(value: string | undefined) {
	const hex = value?.trim().toUpperCase();
	if (!hex) return undefined;
	if (/^#[0-9A-F]{6}$/.test(hex)) return hex;
	if (/^#[0-9A-F]{3}$/.test(hex)) {
		const expanded = [...hex.slice(1)].map((component) => component.repeat(2));
		return `#${expanded.join("")}`;
	}
	const rgb = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i.exec(
		hex,
	);
	if (rgb?.slice(1).every((component) => Number(component) <= 255)) {
		const hexColor = rgb
			.slice(1)
			.map((component) => Number(component).toString(16).padStart(2, "0"));
		return `#${hexColor.join("").toUpperCase()}`;
	}
}

function nearestFontColor(hex: string | undefined) {
	if (!hex) return undefined;
	const channels = (value: string) =>
		[1, 3, 5].map((start) => parseInt(value.slice(start, start + 2), 16));
	const [r = 0, g = 0, b = 0] = channels(hex);
	let best: string | undefined;
	let distance = Number.POSITIVE_INFINITY;
	for (const candidate of MAIL_FONT_COLORS) {
		const [cr = 0, cg = 0, cb = 0] = channels(candidate);
		const current = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2;
		if (current < distance) {
			distance = current;
			best = candidate;
		}
	}
	return best;
}

function styles(node: Element) {
	return new Map(
		(attr(node, "style") ?? "")
			.split(";")
			.flatMap((part): [string, string][] => {
				const sep = part.indexOf(":");
				return sep < 0
					? []
					: [
							[
								part.slice(0, sep).trim().toLowerCase(),
								part.slice(sep + 1).trim(),
							],
						];
			}),
	);
}

function framed(node: Element) {
	const css = styles(node);
	const shorthand = css.get("border");
	if (shorthand && /[1-9]/.test(shorthand) && !/none|hidden/i.test(shorthand))
		return true;
	const width = css.get("border-width");
	const style = css.get("border-style");
	return (
		!!width &&
		/[1-9]/.test(width) &&
		!!style &&
		!/^(none|hidden)(\s+(none|hidden))*$/i.test(style)
	);
}

function borderedTable(table: Element) {
	if (Number(attr(table, "border")) > 0 || framed(table)) return true;
	const rows = table.childNodes.flatMap((child) =>
		"tagName" in child
			? child.tagName === "tr"
				? [child]
				: ["tbody", "thead", "tfoot"].includes(child.tagName)
					? child.childNodes.filter(
							(row): row is Element => "tagName" in row && row.tagName === "tr",
						)
					: []
			: [],
	);
	return rows.some((row) =>
		row.childNodes.some(
			(cell) =>
				"tagName" in cell &&
				(cell.tagName === "td" || cell.tagName === "th") &&
				framed(cell),
		),
	);
}

function blank(node: MailNode) {
	return (
		node.type === "paragraph" &&
		!(node.content ?? []).some(
			(child) =>
				child.type === "image" ||
				(child.type === "text" && !!child.text?.replace(/[\s ]/g, "")),
		)
	);
}

function tidy(nodes: MailNode[]): MailNode[] {
	const result: MailNode[] = [];
	for (const original of nodes) {
		let node = original;
		if (node.content && node.type !== "paragraph") {
			node = { ...node, content: tidy(node.content) };
			if (
				node.type === "tableRow" &&
				node.content?.every((cell) => !cell.content?.length)
			)
				continue;
			if (
				(node.type === "table" || node.type === "tableRow") &&
				!node.content?.length
			)
				continue;
		}
		if (node.type === "paragraph") {
			const content = [...(node.content ?? [])];
			while (content.at(-1)?.type === "hardBreak") content.pop();
			node = blank({ ...node, content })
				? { type: "paragraph", ...(node.attrs ? { attrs: node.attrs } : {}) }
				: { ...node, content };
			if (!node.content) delete node.content;
		}
		if (blank(node) && (!result.length || blank(result.at(-1) as MailNode)))
			continue;
		result.push(node);
	}
	while (result.length && blank(result.at(-1) as MailNode)) result.pop();
	return result;
}

function tidyContainer(nodes: MailNode[]): MailNode[] {
	return nodes.map((node) => {
		if (!node.content || node.type === "paragraph") return node;
		const content = tidyContainer(node.content);
		if (
			["blockquote", "tableCell", "tableHeader", "listItem"].includes(
				node.type,
			) &&
			!content.length
		)
			content.push({ type: "paragraph" });
		if (node.type === "listItem" && content[0]?.type !== "paragraph")
			content.unshift({ type: "paragraph" });
		return { ...node, content };
	});
}

function formatting(
	node: Element,
	parent: Format,
	css: Map<string, string>,
	quote: boolean,
): Format {
	const marks = new Map(parent.marks.map((mark) => [mark.type, mark]));
	const toggle = (type: MailMark["type"]) => marks.set(type, { type });
	const tag = node.tagName;
	const tagMark = markTag.get(tag);
	if (tagMark) toggle(tagMark);
	if (/^(bold|[6-9]00)$/i.test(css.get("font-weight") ?? "")) toggle("bold");
	if (css.get("font-style") === "italic") toggle("italic");
	const decoration = css.get("text-decoration") ?? "";
	if (decoration.includes("underline")) toggle("underline");
	if (decoration.includes("line-through")) toggle("strike");
	const style: MailTextStyle = { ...marks.get("textStyle")?.attrs };
	const requestedFont = (css.get("font-family") ?? attr(node, "face"))
		?.split(",")[0]
		?.replace(/['"]/g, "")
		.trim();
	const font = MAIL_FONT_FAMILIES.find(
		(family) => family.toLowerCase() === requestedFont?.toLowerCase(),
	);
	if (font) style.fontFamily = font;
	const size = pixelWidth(css.get("font-size"));
	if (MAIL_FONT_SIZES.some((item) => item === size))
		style.fontSize = `${size}px`;
	const fg = color(css.get("color") ?? attr(node, "color"));
	if (MAIL_FONT_COLORS.some((item) => item === fg)) style.color = fg;
	else if (quote && fg) style.color = nearestFontColor(fg);
	const bg = color(css.get("background-color") ?? attr(node, "bgcolor"));
	if (bg) style.backgroundColor = bg;
	if (Object.keys(style).length)
		marks.set("textStyle", { type: "textStyle", attrs: style });
	if (tag === "a") {
		marks.delete("link");
		try {
			marks.set("link", {
				type: "link",
				attrs: { href: safeMailLink(attr(node, "href")) },
			});
		} catch {}
	}
	const align = (
		css.get("text-align") ??
		attr(node, "align") ??
		(tag === "center" ? "center" : "")
	).toLowerCase();
	const height = css.get("line-height");
	return {
		marks: [...marks.values()],
		align: ["left", "right", "center", "justify"].includes(align)
			? align
			: parent.align,
		lineHeight:
			MAIL_LINE_HEIGHTS.find((value) => value === height) ?? parent.lineHeight,
	};
}

function asBlocks(nodes: MailNode[], format: Format): MailNode[] {
	const result: MailNode[] = [];
	let inline: MailNode[] = [];
	function flush() {
		if (
			inline.some(
				(node) =>
					node.type !== "text" ||
					node.text?.trim() ||
					node.text?.includes("\u00a0"),
			)
		) {
			const attrs = {
				...(format.align ? { textAlign: format.align } : {}),
				...(format.lineHeight ? { lineHeight: format.lineHeight } : {}),
			};
			result.push({
				type: "paragraph",
				content: inline,
				...(Object.keys(attrs).length ? { attrs } : {}),
			});
		}
		inline = [];
	}
	for (const node of nodes) {
		if (
			node.type === "text" ||
			node.type === "hardBreak" ||
			node.type === "image"
		)
			inline.push(node);
		else {
			flush();
			result.push(node);
		}
	}
	flush();
	return result;
}

export function editableMailHtml(
	html: string,
	images: ReadonlyMap<string, MailNode>,
	options: { quote?: boolean } = {},
) {
	const quote = options.quote === true;
	if (!html || html.length > 1_000_000) return null;
	let visited = 0;
	function visit(node: HtmlNode, parent: Format, depth: number): MailNode[] {
		if (++visited > 20000 || depth > 60)
			throw new RangeError("Mail markup is too complex");
		if ("value" in node && node.nodeName === "#text") {
			const text = node.value.replace(/[\t\n\r\f ]+/g, " ");
			return text
				? [
						{
							type: "text",
							text,
							...(parent.marks.length ? { marks: parent.marks } : {}),
						},
					]
				: [];
		}
		if (!("tagName" in node) || skipMailElement(node)) return [];
		const tag = node.tagName;
		const css = styles(node);
		if (tag === "br") return [{ type: "hardBreak" }];
		if (tag === "img") {
			const src = attr(node, "src") ?? "";
			const image = /^cid:/i.test(src)
				? images.get(inlineContentId(src.slice(4)))
				: undefined;
			if (!image) return [];
			const width =
				pixelWidth(css.get("width")) ?? pixelWidth(attr(node, "width"));
			return [
				{
					...image,
					attrs: {
						...image.attrs,
						...(width ? { width } : {}),
						alt: (attr(node, "alt") || String(image.attrs?.alt ?? "")).slice(
							0,
							500,
						),
					},
				},
			];
		}
		const format = formatting(node, parent, css, quote);
		const children = node.childNodes.flatMap((child) =>
			visit(child, format, depth + 1),
		);
		if (tag === "ol" || tag === "ul") {
			const items = children.filter((child) => child.type === "listItem");
			const start = Number(attr(node, "start"));
			return items.length
				? [
						{
							type: tag === "ol" ? "orderedList" : "bulletList",
							content: items,
							...(tag === "ol" &&
							Number.isInteger(start) &&
							start > 1 &&
							start <= 10000
								? { attrs: { start } }
								: {}),
						},
					]
				: [];
		}
		if (tag === "table" || tag === "tr") {
			const cells = children.filter((child) =>
				tag === "tr"
					? child.type === "tableCell" || child.type === "tableHeader"
					: child.type === "tableRow",
			);
			if (!cells.length) return [];
			if (tag === "tr") return [{ type: "tableRow", content: cells }];
			return [
				{
					type: "table",
					content: cells,
					...(quote && !borderedTable(node)
						? { attrs: { layout: "plain" } }
						: {}),
				},
			];
		}
		if (tag === "th" || tag === "td" || tag === "li" || tag === "blockquote") {
			const content = asBlocks(children, format);
			if (!content.length || (tag === "li" && content[0]?.type !== "paragraph"))
				content.unshift({ type: "paragraph" });
			if (tag === "li" || tag === "blockquote")
				return [{ type: tag === "li" ? "listItem" : "blockquote", content }];
			const span = (name: string, max: number) =>
				Math.min(max, Math.max(1, parseInt(attr(node, name) ?? "", 10) || 1));
			const fill = quote
				? color(
						css.get("background-color") ??
							/#[\da-f]{3,6}\b|rgb\([^)]*\)/i.exec(
								css.get("background") ?? "",
							)?.[0] ??
							attr(node, "bgcolor"),
					)
				: undefined;
			return [
				{
					type: tag === "th" ? "tableHeader" : "tableCell",
					attrs: {
						colspan: span("colspan", 20),
						rowspan: span("rowspan", 100),
						...(fill && fill !== "#FFFFFF" ? { background: fill } : {}),
					},
					content,
				},
			];
		}
		if (!blockTags.has(tag)) return children;
		const blocks = asBlocks(children, format);
		return !blocks.length && tag === "p" ? [{ type: "paragraph" }] : blocks;
	}
	try {
		const base = { marks: [] };
		const parsed = asBlocks(
			parseFragment(html).childNodes.flatMap((node) => visit(node, base, 0)),
			base,
		);
		const content = quote ? tidyContainer(tidy(parsed)) : parsed;
		return content.length ? readMailDocument({ type: "doc", content }) : null;
	} catch {
		return null;
	}
}

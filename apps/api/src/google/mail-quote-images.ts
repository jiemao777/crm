import { MAX_MAIL_IMAGE_WIDTH, type MailNode } from "@crm/db/mail-content";
import { type DefaultTreeAdapterTypes, parseFragment } from "parse5";

const excluded = new Set([
	"script",
	"style",
	"template",
	"title",
	"head",
	"meta",
	"link",
	"base",
	"iframe",
	"object",
	"embed",
	"svg",
	"math",
	"form",
	"input",
	"button",
	"select",
	"textarea",
	"noscript",
]);

export function skipMailElement(node: DefaultTreeAdapterTypes.Element) {
	const style = node.attrs.find(({ name }) => name === "style")?.value ?? "";
	return (
		excluded.has(node.tagName) ||
		node.attrs.some(({ name }) => name === "hidden") ||
		/(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\s*(?:!\s*important\s*)?(?:;|$)/i.test(
			style,
		)
	);
}

export function inlineContentId(value: string | null | undefined) {
	return value?.trim().replace(/^<|>$/g, "").toLowerCase() ?? "";
}

export function pixelWidth(value: string | undefined) {
	const match = /^\s*(\d+(?:\.\d+)?)\s*(px|pt)?\s*$/i.exec(value ?? "");
	if (!match) return undefined;
	const width = Math.round(
		Number(match[1]) * (match[2]?.toLowerCase() === "pt" ? 4 / 3 : 1),
	);
	return width >= 1 && width <= MAX_MAIL_IMAGE_WIDTH ? width : undefined;
}

export function quotedImageWidths(html: string | null | undefined) {
	const widths = new Map<string, number>();
	for (const [id, width] of referencedMailImages(html)) {
		if (width !== undefined) widths.set(id, width);
	}
	return widths;
}

export function referencedMailImages(html: string | null | undefined) {
	const widths = new Map<string, number | undefined>();
	if (!html) return widths;
	const pending: DefaultTreeAdapterTypes.Node[] = [parseFragment(html)];
	while (pending.length) {
		const node = pending.pop();
		if (!node) break;
		if ("tagName" in node && skipMailElement(node)) continue;
		if ("childNodes" in node) {
			for (const child of node.childNodes.slice().reverse())
				pending.push(child);
		}
		if (!("tagName" in node) || node.tagName !== "img") continue;
		const source = node.attrs.find(({ name }) => name === "src")?.value;
		if (!source || !/^cid:/i.test(source)) continue;
		const id = inlineContentId(source.slice(4));
		if (!id || widths.get(id) !== undefined) continue;
		const style = node.attrs.find(({ name }) => name === "style")?.value;
		const cssWidth = style?.match(/(?:^|;)\s*width\s*:\s*([^;]+)/i)?.[1];
		const width =
			pixelWidth(cssWidth) ??
			pixelWidth(node.attrs.find(({ name }) => name === "width")?.value);
		widths.set(id, width);
	}
	return widths;
}

export function unscaledQuoteImages(document: MailNode) {
	const images = new Map<string, NonNullable<MailNode["attrs"]>[]>();
	function visit(node: MailNode, quoted = false) {
		const attrs = node.attrs;
		if (
			quoted &&
			node.type === "image" &&
			attrs &&
			typeof attrs.assetId === "string" &&
			attrs.width == null
		) {
			const matches = images.get(attrs.assetId) ?? [];
			matches.push(attrs);
			images.set(attrs.assetId, matches);
		}
		for (const child of node.content ?? [])
			visit(child, quoted || node.type === "blockquote");
	}
	visit(document);
	return images;
}

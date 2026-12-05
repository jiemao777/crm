import DOMPurify from "dompurify";

export type EmailInlineAttachment = {
	id: string;
	filename: string;
	contentId?: string | null;
};

export const EMAIL_FRAME_SANDBOX =
	"allow-same-origin allow-popups allow-popups-to-escape-sandbox";

export function canRenderEmailAsText(
	html: string,
	body: string | null,
): boolean {
	return (
		Boolean(body?.trim()) &&
		!html.replace(/<\/?p\s*>|<br\s*\/?\s*>/gi, "").includes("<")
	);
}

const EMAIL_CONTENT_POLICY =
	"default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src http: https: data: blob:; font-src data:; base-uri 'none'; form-action 'none'";

const cidImageSource = /(<img\b[^>]*?\ssrc\s*=\s*)(["'])cid:([^"'>\s]+)\2/gi;

function normalizeContentId(contentId: string): string {
	return contentId.replace(/^<|>$/g, "").toLowerCase();
}

export function mailFileAttachments<T extends EmailInlineAttachment>(
	html: string | null,
	attachments: readonly T[],
): T[] {
	const inline = new Set(
		Array.from((html ?? "").matchAll(cidImageSource), ([, , , cid]) =>
			cid?.toLowerCase(),
		),
	);
	return attachments.filter(
		({ contentId }) => !contentId || !inline.has(normalizeContentId(contentId)),
	);
}

export function resolveCidImages(
	html: string,
	attachments: EmailInlineAttachment[],
	baseUrl = "",
	attachmentUrl?: (id: string) => string,
): string {
	const byContentId = new Map<string, string>();
	for (const attachment of attachments) {
		if (!attachment.contentId) continue;
		const key = normalizeContentId(attachment.contentId);
		byContentId.set(
			key,
			attachmentUrl
				? attachmentUrl(attachment.id)
				: `${baseUrl}/api/mail/attachments/${encodeURIComponent(attachment.id)}?preview=1`,
		);
	}
	return html.replace(
		cidImageSource,
		(match, before: string, quote: string, cid: string) => {
			const url = byContentId.get(cid.toLowerCase());
			return url ? `${before}${quote}${url}${quote}` : match;
		},
	);
}

export function isCrmMailTrackingImage(source: string): boolean {
	try {
		const url = new URL(source, "https://crm.invalid");
		return (
			["http:", "https:"].includes(url.protocol) &&
			/^\/api\/mail-tracking\/open\/[a-f0-9]{48}\.gif$/i.test(
				decodeURIComponent(url.pathname),
			)
		);
	} catch {
		return false;
	}
}

export function stripCrmMailTrackingImages(html: string): string {
	return html.replace(/<img\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi, (tag) => {
		const attributes = tag
			.slice(4, -1)
			.matchAll(
				/([^\s"'=<>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g,
			);
		for (const attribute of attributes) {
			if (attribute[1]?.toLowerCase() !== "src") continue;
			const source = (
				attribute[2] ??
				attribute[3] ??
				attribute[4] ??
				""
			).replace(
				/&#(x[0-9a-f]+|\d+);?|&(amp|sol|colon|period|tab|newline);/gi,
				(entity, code: string | undefined, name: string | undefined) => {
					if (code) {
						const point = code.toLowerCase().startsWith("x")
							? Number.parseInt(code.slice(1), 16)
							: Number.parseInt(code, 10);
						return point > 0 && point <= 0x10ffff
							? String.fromCodePoint(point)
							: entity;
					}
					return (
						{
							amp: "&",
							sol: "/",
							colon: ":",
							period: ".",
							tab: "\t",
							newline: "\n",
						}[name?.toLowerCase() ?? ""] ?? entity
					);
				},
			);
			return isCrmMailTrackingImage(source) ? "" : tag;
		}
		return tag;
	});
}

export function createEmailDocument(html: string): string {
	const sanitized = DOMPurify.sanitize(stripCrmMailTrackingImages(html), {
		WHOLE_DOCUMENT: true,
		ALLOWED_TAGS: [
			"html",
			"head",
			"body",
			"style",
			"p",
			"br",
			"b",
			"strong",
			"i",
			"em",
			"u",
			"s",
			"strike",
			"a",
			"ul",
			"ol",
			"li",
			"blockquote",
			"h1",
			"h2",
			"h3",
			"h4",
			"h5",
			"h6",
			"code",
			"pre",
			"table",
			"caption",
			"colgroup",
			"col",
			"thead",
			"tbody",
			"tfoot",
			"tr",
			"th",
			"td",
			"span",
			"div",
			"center",
			"font",
			"img",
			"hr",
			"sub",
			"sup",
		],
		ALLOWED_ATTR: [
			"href",
			"src",
			"alt",
			"title",
			"colspan",
			"rowspan",
			"style",
			"class",
			"id",
			"width",
			"height",
			"align",
			"valign",
			"bgcolor",
			"border",
			"cellpadding",
			"cellspacing",
			"color",
			"face",
			"size",
			"start",
		],
		ALLOW_DATA_ATTR: false,
		ALLOW_ARIA_ATTR: false,
	});
	const document = new DOMParser().parseFromString(sanitized, "text/html");
	for (const image of document.querySelectorAll("img[src]")) {
		if (isCrmMailTrackingImage(image.getAttribute("src") ?? "")) image.remove();
	}
	return document.documentElement.outerHTML.replace(
		"<head>",
		`<head><meta http-equiv="Content-Security-Policy" content="${EMAIL_CONTENT_POLICY}"><meta name="referrer" content="no-referrer"><base target="_blank"><style>html{color-scheme:light}body{margin:0;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>`,
	);
}

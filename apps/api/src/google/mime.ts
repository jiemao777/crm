export type GmailHeader = { name?: string; value?: string };

export type GmailPart = {
	mimeType?: string;
	filename?: string;
	headers?: GmailHeader[];
	body?: { data?: string; size?: number; attachmentId?: string };
	parts?: GmailPart[];
};

export function header(
	headers: readonly GmailHeader[] | undefined,
	name: string,
): string | null {
	const wanted = name.toLowerCase();
	const found = headers?.find((entry) => entry.name?.toLowerCase() === wanted);
	return found?.value?.trim() ?? null;
}

export function gmailReadReceiptParts(payload: GmailPart | undefined) {
	const reports: {
		filename: string;
		mimeType: string;
		size: number;
		content: Buffer;
		contentId: null;
	}[] = [];
	const pending = payload ? [{ part: payload, depth: 0 }] : [];
	let inspected = 0;
	while (pending.length && inspected < 1000 && reports.length < 2) {
		const next = pending.pop();
		if (!next) break;
		inspected += 1;
		const { part, depth } = next;
		if (
			part.mimeType?.split(";", 1)[0]?.trim().toLowerCase() ===
				"message/disposition-notification" &&
			part.body?.data &&
			part.body.data.length <= 90_000
		) {
			const content = Buffer.from(part.body.data, "base64url");
			if (content.byteLength <= 65_536)
				reports.push({
					filename: part.filename || "disposition-notification.txt",
					mimeType: part.mimeType,
					size: content.byteLength,
					content,
					contentId: null,
				});
		}
		if (depth < 20)
			for (const child of (part.parts ?? []).slice(
				0,
				Math.max(0, 1000 - inspected - pending.length),
			))
				pending.push({ part: child, depth: depth + 1 });
	}
	return reports;
}

export function decodeBase64Url(data: string): string {
	const normalised = data.replace(/-/g, "+").replace(/_/g, "/");
	const padded = normalised.padEnd(
		normalised.length + ((4 - (normalised.length % 4)) % 4),
		"=",
	);

	try {
		return Buffer.from(padded, "base64").toString("utf8");
	} catch {
		return "";
	}
}

export function plainTextBody(payload: GmailPart | undefined): string {
	if (!payload) return "";

	const plain = findPart(payload, "text/plain");
	if (plain?.body?.data) return decodeBase64Url(plain.body.data);

	const html = findPart(payload, "text/html");
	if (html?.body?.data) return stripHtml(decodeBase64Url(html.body.data));

	if (payload.body?.data && !payload.filename) {
		return decodeBase64Url(payload.body.data);
	}

	return "";
}

function findPart(part: GmailPart, mimeType: string): GmailPart | null {
	if (part.mimeType === mimeType && !part.filename && part.body?.data) {
		return part;
	}

	for (const child of part.parts ?? []) {
		const found = findPart(child, mimeType);
		if (found) return found;
	}

	return null;
}

export function stripHtml(html: string): string {
	return html
		.replace(/<style[\s\S]*?<\/style>/gi, "")
		.replace(/<script[\s\S]*?<\/script>/gi, "")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
		.replace(/<[^>]+>/g, "")
		.replace(/&nbsp;/g, " ")
		.replace(/&amp;/g, "&")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

const QUOTE_MARKERS: RegExp[] = [
	/^\s*On .+ wrote:\s*$/m,
	/^\s*-{2,}\s*Original Message\s*-{2,}\s*$/im,
	/^\s*_{5,}\s*$/m,
	/^[\t ]*From:[^\r\n]+\r?\n[\t ]*(?:Sent|Date):[^\r\n]+\r?\n[\t ]*To:[^\r\n]+\r?\n(?:[\t ]*Cc:[^\r\n]+\r?\n)?[\t ]*Subject:[^\r\n]+/im,
	/^\s*Begin forwarded message:\s*$/im,
	/^\s*-{3,}\s*Forwarded message\s*-{3,}\s*$/im,
];

export function stripQuotedHistory(body: string): string {
	let cut = body.length;

	for (const marker of QUOTE_MARKERS) {
		const match = marker.exec(body);
		if (match && match.index < cut && body.slice(0, match.index).trim())
			cut = match.index;
	}

	let trimmed = body.slice(0, cut);

	const lines = trimmed.split("\n");
	while (lines.length > 0 && /^\s*>/.test(lines[lines.length - 1] ?? "")) {
		lines.pop();
	}
	trimmed = lines.join("\n");

	return trimmed.replace(/\n{3,}/g, "\n\n").trim();
}

export function rootMessageId(
	headers: readonly GmailHeader[] | undefined,
): string | null {
	const references = header(headers, "references");
	if (references) {
		const first = references
			.split(/\s+/)
			.find((entry) => entry.startsWith("<"));
		if (first) return normaliseMessageId(first);
	}

	const inReplyTo = header(headers, "in-reply-to");
	if (inReplyTo) return normaliseMessageId(inReplyTo);

	const own = header(headers, "message-id");
	return own ? normaliseMessageId(own) : null;
}

export function normaliseMessageId(value: string): string {
	const trimmed = value.trim();
	const bracketed = trimmed.match(/<([^<>\s]+)>/);
	const candidate = bracketed?.[1] ?? trimmed.split(/\s+/)[0] ?? "";
	return candidate
		.replace(/^[<]+/, "")
		.replace(/[>,;]+$/, "")
		.toLowerCase();
}

export function formatHeaderMessageId(value: string): string | null {
	const trimmed = value.trim();
	const bracketed = trimmed.match(/<([^<>\s]+)>/);
	const candidate = (bracketed?.[1] ?? trimmed.split(/\s+/)[0] ?? "")
		.replace(/^[<]+/, "")
		.replace(/[>,;]+$/, "");
	return candidate ? `<${candidate}>` : null;
}

export function headerMessageIds(
	value: string | readonly string[] | null | undefined,
): string[] {
	if (!value) return [];
	const text = typeof value === "string" ? value : value.join(" ");
	const raw = text.match(/<[^<>\s]+>/g) ?? text.trim().split(/\s+/);
	return [
		...new Set(
			raw.map(formatHeaderMessageId).filter((id): id is string => !!id),
		),
	];
}

export function parseReferenceHeaderIds(
	value: string | null | undefined,
): string[] {
	return [...new Set(headerMessageIds(value).map(normaliseMessageId))];
}

export type ThreadReferenceNode = {
	id: string;
	rfcMessageId: string;
	originalRfcMessageId?: string | null;
	replyReferences?: string | null;
	replyParentId?: string | null;
	inReplyToRfcMessageId?: string | null;
};

const MAX_REFERENCES_IDS = 20;
const MAX_REFERENCES_LENGTH = 4000;

function joinReferences(ids: readonly string[]): string | null {
	const direct = ids.at(-1);
	if (!direct) return null;
	const root = ids[0] ?? direct;
	let length = direct.length;
	const fits = (id: string) => length + 1 + id.length <= MAX_REFERENCES_LENGTH;
	if (ids.length === 1) return direct;
	const head: string[] = [];
	if (fits(root)) {
		head.push(root);
		length += 1 + root.length;
	}
	const tail = [direct];
	for (let index = ids.length - 2; index >= 1; index -= 1) {
		const id = ids[index];
		if (!id || head.length + tail.length >= MAX_REFERENCES_IDS || !fits(id))
			break;
		tail.unshift(id);
		length += 1 + id.length;
	}
	return [...head, ...tail].join(" ");
}

export function messageReplyReferences(
	references: string | readonly string[] | null | undefined,
	inReplyTo: string | null | undefined,
): string | null {
	const ancestors = headerMessageIds(references);
	return joinReferences(
		ancestors.length ? ancestors : headerMessageIds(inReplyTo).slice(0, 1),
	);
}

export function buildReplyReferences(
	source: ThreadReferenceNode,
	threadMessages: readonly ThreadReferenceNode[],
): string | null {
	const byId = new Map<string, ThreadReferenceNode>();
	const byRfc = new Map<string, ThreadReferenceNode | null>();
	for (const message of threadMessages) {
		byId.set(message.id, message);
		for (const key of new Set(
			[message.rfcMessageId, message.originalRfcMessageId]
				.filter((id): id is string => !!id)
				.map(normaliseMessageId),
		))
			byRfc.set(key, byRfc.has(key) ? null : message);
	}

	let chain: string[] = [];
	const visited = new Set<string>();
	let current: ThreadReferenceNode | null | undefined = source;
	while (current && !visited.has(current.id)) {
		const node: ThreadReferenceNode = current;
		visited.add(node.id);
		const own = formatHeaderMessageId(
			node.originalRfcMessageId ?? node.rfcMessageId,
		);
		if (own) chain.unshift(own);
		const ancestors = headerMessageIds(node.replyReferences);
		if (ancestors.length) {
			chain = [...ancestors, ...chain];
			break;
		}
		current =
			(node.replyParentId ? byId.get(node.replyParentId) : undefined) ??
			(node.inReplyToRfcMessageId
				? byRfc.get(normaliseMessageId(node.inReplyToRfcMessageId))
				: undefined);
	}
	const direct = chain.at(-1);
	if (!direct) return null;
	return joinReferences([
		...new Set(chain.filter((id) => id !== direct)),
		direct,
	]);
}

export function snippetOf(body: string, limit = 200): string | null {
	const flat = body.replace(/\s+/g, " ").trim();
	if (!flat) return null;
	return flat.length > limit ? `${flat.slice(0, limit - 1)}…` : flat;
}

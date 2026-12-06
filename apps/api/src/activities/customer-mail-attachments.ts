import type { Prisma } from "@crm/db";
import { type DefaultTreeAdapterTypes, parseFragment } from "parse5";
import { inlineContentId, skipMailElement } from "../google/mail-quote-images";

export function customerMailAttachments<T extends { contentId: string | null }>(
	html: string | null,
	attachments: T[],
) {
	const quotedAttachments: T[] = [];
	if (!html || !attachments.some((file) => file.contentId))
		return { attachments, quotedAttachments };

	const current = new Set<string>();
	const history = new Set<string>();
	const pending: { node: DefaultTreeAdapterTypes.Node; quoted: boolean }[] = [
		{ node: parseFragment(html), quoted: false },
	];
	let outlookHistory = false;
	for (let entry = pending.pop(); entry; entry = pending.pop()) {
		const node = entry.node;
		let quoted = entry.quoted;
		if ("tagName" in node) {
			if (skipMailElement(node)) continue;
			const attr = (key: string) =>
				node.attrs.find(({ name }) => name === key)?.value;
			if (!quoted && /^(?:x_)?divRplyFwdMsg$/i.test(attr("id") ?? ""))
				outlookHistory = true;
			quoted ||=
				outlookHistory ||
				node.tagName === "blockquote" ||
				/(?:^|\s)(?:gmail_quote|yahoo_quoted|protonmail_quote|zmail_extra)(?:\s|$)/i.test(
					attr("class") ?? "",
				);
			const source = (
				node.tagName === "a" ? attr("href") : attr("src")
			)?.trim();
			if (source && /^cid:/i.test(source)) {
				(quoted ? history : current).add(inlineContentId(source.slice(4)));
			}
		}
		if ("childNodes" in node) {
			for (const child of node.childNodes.slice().reverse())
				pending.push({ node: child, quoted });
		}
	}

	const visible = attachments.filter((file) => {
		const cid = inlineContentId(file.contentId);
		if (!history.has(cid) || current.has(cid)) return true;
		quotedAttachments.push(file);
		return false;
	});
	return { attachments: visible, quotedAttachments };
}

export async function deduplicateQuotedImagePreviews<
	T extends { id: string; mimeType: string | null },
>(
	tx: Pick<Prisma.TransactionClient, "$queryRaw">,
	messages: { quotedAttachments: T[] }[],
) {
	const ids = messages.flatMap(({ quotedAttachments }) => {
		const images = quotedAttachments.filter((file) =>
			file.mimeType?.startsWith("image/"),
		);
		return images.length > 1 ? images.map((file) => file.id) : [];
	});
	if (!ids.length) return;

	const duplicates = await tx.$queryRaw<{ id: string }[]>`
		WITH candidates AS (
			SELECT id, "messageId", filename, content,
				count(*) OVER (PARTITION BY "messageId", octet_length(content)) AS same_size
			FROM "emailAttachment"
			WHERE id = ANY(${ids}::text[]) AND octet_length(content) > 0
				AND (size IS NULL OR size = octet_length(content))
		), ranked AS (
			SELECT id, row_number() OVER (
				PARTITION BY "messageId", sha256(content) ORDER BY filename, id
			) AS position
			FROM candidates WHERE same_size > 1
		)
		SELECT id FROM ranked WHERE position > 1
	`;
	const hiddenIds = new Set(duplicates.map(({ id }) => id));
	for (const message of messages) {
		message.quotedAttachments = message.quotedAttachments.filter(
			(file) => !hiddenIds.has(file.id),
		);
	}
}

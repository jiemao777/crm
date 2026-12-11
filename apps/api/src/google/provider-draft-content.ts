import { createHash, randomUUID } from "node:crypto";
import {
	type MailNode,
	plainMailDocument,
	renderMailDocument,
} from "@crm/db/mail-content";
import { type AddressObject, simpleParser } from "mailparser";
import { assertInlineImage } from "../mail/mail-inline-image";
import { compileMail } from "../zoho/mail-mime";
import { editableMailHtml } from "./editable-mail-html";
import {
	assertAttachmentSize,
	contentVersion,
	DRAFT_SELECT,
} from "./email-draft.service";
import { draftRecipientInput } from "./google.contracts";
import { inlineContentId, referencedMailImages } from "./mail-quote-images";

export const PROVIDER_DRAFT_REVISION = "x-crm-draft-version";

export const PROVIDER_DRAFT_SELECT = {
	...DRAFT_SELECT,
	attachments: {
		select: {
			...DRAFT_SELECT.attachments.select,
			content: true,
			sourceMessageId: true,
		},
		orderBy: { id: "asc" as const },
	},
} as const;

export function providerDraftVersion(
	draft: Parameters<typeof contentVersion>[0] & {
		attachments: readonly { id: string }[];
	},
) {
	return createHash("sha256")
		.update(
			JSON.stringify([
				contentVersion(draft),
				draft.attachments.map((file) => file.id).sort(),
			]),
		)
		.digest("hex");
}

export function providerDraftMessageId(value: string | null | undefined) {
	const messageId = value?.trim().replace(/^<|>$/g, "");
	return messageId &&
		/^[\x21-\x3b\x3d\x3f-\x7e]{1,240}$/.test(messageId) &&
		/^[^@]+@[^@]+$/.test(messageId)
		? messageId
		: null;
}

export function newProviderDraftMessageId(draftId: string) {
	return `crm-draft-${createHash("sha256").update(draftId).digest("hex")}@crm.local`;
}

function addresses(value: AddressObject | AddressObject[] | undefined) {
	return (Array.isArray(value) ? value : value ? [value] : [])
		.flatMap((group) => group.value)
		.flatMap((entry) => {
			const clean = draftRecipientInput.safeParse({
				email: entry.address,
				name: entry.name || null,
			});
			return clean.success ? [clean.data] : [];
		});
}

function storedAddresses(value: unknown) {
	return Array.isArray(value)
		? value.flatMap((entry) => {
				const clean = draftRecipientInput.safeParse(entry);
				return clean.success
					? [{ address: clean.data.email, name: clean.data.name ?? "" }]
					: [];
			})
		: [];
}

export async function providerDraftMimeFingerprint(raw: Buffer) {
	const mime = await simpleParser(raw, {
		skipImageLinks: true,
		skipHtmlToText: true,
	});
	return createHash("sha256")
		.update(
			JSON.stringify([
				addresses(mime.from),
				addresses(mime.to),
				addresses(mime.cc),
				addresses(mime.bcc),
				mime.subject ?? "",
				...(mime.headers.get("priority") === "high" ? ["high"] : []),
				mime.text ?? "",
				mime.html || "",
				mime.inReplyTo ?? "",
				mime.references ?? [],
				mime.attachments.map((file) => [
					file.filename ?? "",
					file.contentType,
					file.contentId ?? "",
					createHash("sha256").update(file.content).digest("hex"),
				]),
			]),
		)
		.digest("hex");
}

export async function readProviderDraft(raw: Buffer) {
	const mime = await simpleParser(raw, {
		skipImageLinks: true,
		maxHtmlLengthToParse: 200_000,
	});
	const html = mime.html || "";
	const references = referencedMailImages(html);
	const images = new Map<string, MailNode>();
	const inlineAssets: { id: string; cid: string; mimeType: string }[] = [];
	let total = 0;
	const attachments = (mime.attachments ?? []).map((file) => {
		assertAttachmentSize(file.content.length, total);
		total += file.content.length;
		const filename = file.filename?.slice(0, 255) || "attachment";
		const original = inlineContentId(file.contentId);
		let contentId: string | null = null;
		if (original && references.has(original) && !images.has(original)) {
			try {
				assertInlineImage(file.content, file.contentType);
				const id = `image-${randomUUID()}`;
				contentId = `${id}@crm.local`;
				inlineAssets.push({ id, cid: contentId, mimeType: file.contentType });
				const width = references.get(original);
				images.set(original, {
					type: "image",
					attrs: {
						assetId: id,
						alt: filename,
						...(width === undefined ? {} : { width }),
					},
				});
			} catch {
				contentId = null;
			}
		}
		return {
			filename,
			mimeType: file.contentType,
			size: file.content.length,
			content: new Uint8Array(file.content),
			contentId,
		};
	});
	const document = editableMailHtml(html, images) ?? {
		type: "doc",
		content: [
			...plainMailDocument(mime.text ?? "").content,
			...(images.size
				? [{ type: "paragraph", content: [...images.values()] }]
				: []),
		],
	};
	const rendered = renderMailDocument(document, inlineAssets);
	return {
		to: addresses(mime.to),
		cc: addresses(mime.cc),
		bcc: addresses(mime.bcc),
		subject: (mime.subject ?? "").slice(0, 998),
		inReplyTo: mime.inReplyTo ?? null,
		urgent: mime.headers.get("priority") === "high",
		body: rendered.text,
		bodyHtml: rendered.html,
		editorDocument: rendered.document,
		attachments,
	};
}

export async function compileProviderDraft(
	draft: {
		to: unknown;
		cc: unknown;
		bcc: unknown;
		subject: string;
		urgent?: boolean;
		body: string;
		bodyHtml: string | null;
		inReplyTo: string | null;
		references: string | null;
		attachments: readonly {
			filename: string;
			mimeType: string | null;
			content: Uint8Array;
			contentId: string | null;
		}[];
	},
	from: string,
	messageId: string,
	version: string,
) {
	return (
		await compileMail(
			{
				from,
				to: storedAddresses(draft.to),
				cc: storedAddresses(draft.cc),
				bcc: storedAddresses(draft.bcc),
				subject: draft.subject,
				priority: draft.urgent ? "high" : undefined,
				text: draft.body,
				html: draft.bodyHtml ?? undefined,
				inReplyTo: draft.inReplyTo ?? undefined,
				references: draft.references ?? undefined,
				messageId: `<${messageId}>`,
				headers: { [PROVIDER_DRAFT_REVISION]: version },
				attachments: draft.attachments.map((file) => ({
					filename: file.filename,
					contentType: file.mimeType ?? undefined,
					content: Buffer.from(file.content),
					cid: file.contentId ?? undefined,
					contentDisposition: file.contentId ? "inline" : "attachment",
				})),
			},
			{ keepBcc: true },
		)
	).raw;
}

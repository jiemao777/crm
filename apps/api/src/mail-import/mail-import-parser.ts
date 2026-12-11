import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { open, stat } from "node:fs/promises";
import type { Readable } from "node:stream";
import { setImmediate } from "node:timers/promises";
import { EmailDirection } from "@crm/db";
import { type AddressObject, type ParsedMail, simpleParser } from "mailparser";
import { PSTFile, PSTFolder, PSTMessage } from "pst-extractor";
import { Open } from "unzipper";
import { z } from "zod";
import { messageReplyReferences } from "../google/mime";
import type { NormalizedMailMessage } from "../mail/mail-ingestion.service";
import {
	MAX_IMPORT_ENTRIES,
	MAX_MESSAGE_BYTES,
	type MailImportFormat,
} from "./mail-import.contracts";

export type ImportCandidate = {
	key: string;
	ordinal: number;
	size: number;
	load: () => Promise<{
		message: NormalizedMailMessage;
		originalRfcMessageId: string | null;
	}>;
};
export function namespaceImportId(userId: string, original: string) {
	const actor = createHash("sha256").update(userId).digest("hex");
	const reference = createHash("sha256")
		.update(original.trim().replace(/^<|>$/g, ""))
		.digest("hex");
	return `<import.${actor}.${reference}@crm.local>`;
}
function email(value: string | undefined) {
	const normalized = value?.trim().toLowerCase();
	return normalized && z.email().safeParse(normalized).success
		? normalized
		: null;
}
function cleanText(value: string | null | undefined) {
	if (typeof value !== "string") return value ?? null;
	return value.replaceAll("\0", "");
}
function addresses(value: AddressObject | AddressObject[] | undefined) {
	return (Array.isArray(value) ? value : value ? [value] : [])
		.flatMap((row) => row.value)
		.flatMap((row) => {
			const address = email(row.address);
			return address ? [{ email: address, name: row.name || null }] : [];
		});
}
function salvagedSender(parsed: ParsedMail) {
	for (const header of parsed.headerLines ?? []) {
		if (header.key.toLowerCase() !== "from") continue;
		const match = /[^\s<>"'(),:;]+@[^\s<>"'(),:;]+\.[A-Za-z]{2,}/.exec(
			header.line,
		);
		if (!match) continue;
		const address = email(match[0]);
		if (address) return { email: address, name: null };
	}
	return null;
}
function normalize(
	parsed: ParsedMail,
	userId: string,
	mailboxAddress: string,
	fallbackId: string,
) {
	const from = addresses(parsed.from)[0] ??
		salvagedSender(parsed) ?? {
			email: "unknown@import.invalid",
			name: cleanText(parsed.from?.value?.[0]?.name) ?? "未知发件人",
		};
	const originalRfcMessageId = parsed.messageId?.trim() || null;
	const rawId = originalRfcMessageId ?? fallbackId;
	const references =
		typeof parsed.references === "string"
			? [parsed.references]
			: (parsed.references ?? []);
	const root = references[0] ?? parsed.inReplyTo ?? rawId;
	const date =
		parsed.date && Number.isFinite(parsed.date.getTime())
			? parsed.date
			: new Date(0);
	const message: NormalizedMailMessage = {
		rfcMessageId: namespaceImportId(userId, rawId),
		inReplyTo: parsed.inReplyTo
			? namespaceImportId(userId, parsed.inReplyTo)
			: null,
		rootMessageId: namespaceImportId(userId, root),
		replyReferences: messageReplyReferences(references, parsed.inReplyTo),
		from,
		subject: cleanText(parsed.subject),
		recipients: (["to", "cc", "bcc"] as const).flatMap((kind) =>
			addresses(parsed[kind]).map((recipient) => ({
				...recipient,
				name: cleanText(recipient.name),
				kind,
			})),
		),
		replyTo: addresses(parsed.replyTo).map((recipient) => ({
			...recipient,
			name: cleanText(recipient.name),
		})),
		body: cleanText(parsed.text) ?? "",
		bodyHtml: cleanText(parsed.html || null),
		sentAt: date,
		direction:
			from.email === mailboxAddress.toLowerCase()
				? EmailDirection.OUTBOUND
				: EmailDirection.INBOUND,
		providerMessageId: null,
		folderId: null,
		isRead: true,
		starred: false,
		attachments: parsed.attachments.map((attachment) => ({
			filename: cleanText(attachment.filename) ?? "attachment",
			mimeType: attachment.contentType || null,
			size: attachment.size,
			content: attachment.content,
			contentId: attachment.contentId ?? null,
		})),
	};
	return { message, originalRfcMessageId };
}
export async function parseImportEml(
	buffer: Buffer,
	userId: string,
	mailboxAddress: string,
) {
	if (buffer.length > MAX_MESSAGE_BYTES)
		throw new Error("A message exceeds the 50 MB limit.");
	const parsed = await simpleParser(buffer, {
		skipHtmlToText: true,
		skipTextToHtml: true,
	});
	return normalize(
		parsed,
		userId,
		mailboxAddress,
		`content:${createHash("sha256").update(buffer).digest("hex")}`,
	);
}
export async function readLimited(stream: Readable, limit = MAX_MESSAGE_BYTES) {
	const chunks: Buffer[] = [];
	let size = 0;
	for await (const data of stream) {
		const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data);
		size += chunk.length;
		if (size > limit) {
			stream.destroy();
			throw new Error("A message exceeds the 50 MB limit.");
		}
		chunks.push(chunk);
	}
	return Buffer.concat(chunks, size);
}
async function validateZipDirectory(path: string) {
	const file = await open(path, "r");
	try {
		const information = await file.stat();
		const length = Math.min(information.size, 65_557);
		const tail = Buffer.alloc(length);
		await file.read(tail, 0, length, information.size - length);
		let end = -1;
		for (let offset = tail.length - 22; offset >= 0; offset--) {
			if (
				tail.readUInt32LE(offset) === 0x06054b50 &&
				offset + 22 + tail.readUInt16LE(offset + 20) === tail.length
			) {
				end = offset;
				break;
			}
		}
		if (end < 0) throw new Error("The ZIP archive has no valid directory.");
		if (tail.readUInt16LE(end + 4) || tail.readUInt16LE(end + 6))
			throw new Error("Split ZIP archives are unsupported.");
		let count = BigInt(tail.readUInt16LE(end + 10));
		let size = BigInt(tail.readUInt32LE(end + 12));
		let start = BigInt(tail.readUInt32LE(end + 16));
		if (
			count === BigInt(65535) ||
			size === BigInt(4294967295) ||
			start === BigInt(4294967295)
		) {
			if (
				end < 20 ||
				tail.readUInt32LE(end - 20) !== 0x07064b50 ||
				tail.readUInt32LE(end - 4) !== 1
			)
				throw new Error("The ZIP64 directory is invalid.");
			const offset = tail.readBigUInt64LE(end - 12);
			if (offset + BigInt(56) > BigInt(information.size))
				throw new Error("The ZIP64 directory is invalid.");
			const directory = Buffer.alloc(56);
			await file.read(directory, 0, 56, Number(offset));
			if (
				directory.readUInt32LE(0) !== 0x06064b50 ||
				directory.readUInt32LE(16) ||
				directory.readUInt32LE(20)
			)
				throw new Error("The ZIP64 directory is invalid.");
			count = directory.readBigUInt64LE(32);
			size = directory.readBigUInt64LE(40);
			start = directory.readBigUInt64LE(48);
		}
		if (
			count > BigInt(MAX_IMPORT_ENTRIES) ||
			size > BigInt(32 * 1024 ** 2) ||
			start + size > BigInt(information.size)
		)
			throw new Error(
				"The ZIP directory exceeds its metadata quota or is invalid.",
			);
	} finally {
		await file.close();
	}
}
async function parsePst(
	message: PSTMessage,
	userId: string,
	mailboxAddress: string,
) {
	if (message.messageSize.toNumber() > MAX_MESSAGE_BYTES)
		throw new Error("A message exceeds the 50 MB limit.");
	const parsed = await simpleParser(
		`${message.transportMessageHeaders || ""}\r\n\r\n`,
		{ skipHtmlToText: true, skipTextToHtml: true },
	);
	if (!addresses(parsed.from).length) {
		const sender = email(message.senderEmailAddress);
		if (!sender)
			throw new Error("The PST message has no valid SMTP sender address.");
		parsed.from = {
			value: [{ address: sender, name: message.senderName }],
			text: sender,
			html: sender,
		};
	}
	parsed.messageId = message.internetMessageId || parsed.messageId;
	parsed.inReplyTo = message.inReplyToId || parsed.inReplyTo;
	parsed.subject = message.subject || parsed.subject;
	parsed.text = message.body;
	parsed.html = message.bodyHTML || false;
	parsed.date =
		message.clientSubmitTime ?? message.messageDeliveryTime ?? parsed.date;
	if (
		!addresses(parsed.to).length &&
		!addresses(parsed.cc).length &&
		!addresses(parsed.bcc).length
	) {
		if (message.numberOfRecipients > 10_000)
			throw new Error("The PST message contains too many recipients.");
		for (let index = 0; index < message.numberOfRecipients; index++) {
			const recipient = message.getRecipient(index);
			const address =
				email(recipient?.smtpAddress) ?? email(recipient?.emailAddress);
			if (!recipient || !address) continue;
			const kind =
				recipient.recipientType === 2
					? "cc"
					: recipient.recipientType === 3
						? "bcc"
						: "to";
			parsed[kind] = {
				value: [
					...addresses(parsed[kind]).map((row) => ({
						address: row.email,
						name: row.name ?? "",
					})),
					{ address, name: recipient.displayName ?? "" },
				],
				text: "",
				html: "",
			};
		}
	}
	const result = normalize(
		parsed,
		userId,
		mailboxAddress,
		`pst:${message.descriptorNodeId.toString()}:${message.subject}:${message.body}`,
	);
	let size =
		Buffer.byteLength(result.message.body) +
		Buffer.byteLength(result.message.bodyHtml ?? "");
	if (message.numberOfAttachments > 1000)
		throw new Error("The PST message contains too many attachments.");
	for (let index = 0; index < message.numberOfAttachments; index++) {
		const attachment = message.getAttachment(index);
		if (!attachment) continue;
		const length = attachment.filesize;
		if (
			!Number.isFinite(length) ||
			length < 0 ||
			size + length > MAX_MESSAGE_BYTES
		)
			throw new Error("A message exceeds the 50 MB limit.");
		const source = attachment.fileInputStream;
		if (!source)
			throw new Error("The PST attachment is not stored as file content.");
		if (source.length.toNumber() !== length)
			throw new Error("The PST attachment size is invalid.");
		const content = Buffer.alloc(length);
		source.readCompletely(content);
		size += length;
		result.message.attachments.push({
			filename: attachment.longFilename || attachment.filename || "attachment",
			mimeType: attachment.mimeTag || null,
			size: length,
			content,
			contentId: attachment.contentId || null,
		});
	}
	if (size > MAX_MESSAGE_BYTES)
		throw new Error("A message exceeds the 50 MB limit.");
	if (!result.originalRfcMessageId) {
		const digest = createHash("sha256").update(
			JSON.stringify({
				from: result.message.from,
				recipients: result.message.recipients,
				subject: result.message.subject,
				body: result.message.body,
				bodyHtml: result.message.bodyHtml,
				date: result.message.sentAt.toISOString(),
			}),
		);
		for (const attachment of result.message.attachments)
			digest.update(attachment.filename).update(attachment.content);
		result.message.rfcMessageId = namespaceImportId(
			userId,
			`pst-content:${digest.digest("hex")}`,
		);
		if (!parsed.references && !parsed.inReplyTo)
			result.message.rootMessageId = result.message.rfcMessageId;
	}
	result.message.isRead = message.isRead;
	return result;
}

export async function* importCandidates(
	path: string,
	format: MailImportFormat,
	userId: string,
	mailboxAddress: string,
): AsyncGenerator<ImportCandidate> {
	if (format === "EML") {
		const information = await stat(path);
		yield {
			key: "eml:0",
			ordinal: 0,
			size: information.size,
			load: async () =>
				parseImportEml(
					await readLimited(createReadStream(path)),
					userId,
					mailboxAddress,
				),
		};
		return;
	}
	if (format === "ZIP") {
		await validateZipDirectory(path);
		const archive = await Open.file(path);
		if (archive.files.length > MAX_IMPORT_ENTRIES)
			throw new Error("The archive contains too many entries.");
		let ordinal = 0;
		let expanded = 0;
		for (const entry of archive.files) {
			if (entry.type !== "File") continue;
			expanded += entry.uncompressedSize;
			if (expanded > 10 * 1024 ** 3)
				throw new Error("The expanded archive exceeds its 10 GB quota.");
			const position = ordinal++;
			yield {
				key: `zip:${position}:${entry.path.length > 300 ? `${entry.path.slice(0, 220)}:${createHash("sha256").update(entry.path).digest("hex")}` : entry.path}`,
				ordinal: position,
				size: entry.uncompressedSize,
				load: async () => {
					if (!entry.path.toLowerCase().endsWith(".eml"))
						throw new Error("ZIP entries must be EML files.");
					if (entry.uncompressedSize > MAX_MESSAGE_BYTES || entry.flags & 1)
						throw new Error("The ZIP message exceeds 50 MB or is encrypted.");
					return parseImportEml(
						await readLimited(entry.stream()),
						userId,
						mailboxAddress,
					);
				},
			};
		}
		return;
	}
	if (format === "MBOX") {
		let chunks: Buffer[] = [];
		let length = 0;
		let ordinal = 0;
		let pending = Buffer.alloc(0);
		let oversized = false;
		const candidate = () => {
			const buffer = oversized ? null : Buffer.concat(chunks, length);
			const index = ordinal++;
			return {
				key: `mbox:${index}`,
				ordinal: index,
				size: length,
				load: async () => {
					if (!buffer) throw new Error("A message exceeds the 50 MB limit.");
					return parseImportEml(buffer, userId, mailboxAddress);
				},
			};
		};
		for await (const chunk of createReadStream(path)) {
			pending = Buffer.concat([pending, chunk]);
			let newline = pending.indexOf(10);
			while (newline >= 0) {
				let line = pending.subarray(0, newline + 1);
				pending = pending.subarray(newline + 1);
				if (line.subarray(0, 5).toString() === "From ") {
					if (length) {
						if (ordinal >= MAX_IMPORT_ENTRIES)
							throw new Error("The archive contains too many messages.");
						yield candidate();
					}
					chunks = [];
					length = 0;
					oversized = false;
				} else {
					if (/^>+From /.test(line.toString("utf8", 0, 16)))
						line = line.subarray(1);
					length += line.length;
					if (length > MAX_MESSAGE_BYTES) {
						oversized = true;
						chunks = [];
					} else if (!oversized) chunks.push(Buffer.from(line));
				}
				newline = pending.indexOf(10);
			}
			if (pending.length > MAX_MESSAGE_BYTES)
				throw new Error("An MBOX line exceeds the 50 MB limit.");
		}
		length += pending.length;
		if (!oversized && length <= MAX_MESSAGE_BYTES) chunks.push(pending);
		else oversized = true;
		if (length) yield candidate();
		return;
	}
	const pst = new PSTFile(path);
	try {
		const folders: PSTFolder[] = [pst.getRootFolder()];
		const visited = new Set<string>();
		let ordinal = 0;
		while (folders.length) {
			const folder = folders.shift();
			if (!folder) break;
			const id = folder.descriptorNodeId.toString();
			if (visited.has(id)) continue;
			visited.add(id);
			if (visited.size > 10_000)
				throw new Error("The PST contains too many folders.");
			if (folder.hasSubfolders) folders.push(...folder.getSubFolders());
			let message: unknown = folder.getNextChild();
			while (message) {
				if (message instanceof PSTMessage) {
					if (ordinal >= MAX_IMPORT_ENTRIES)
						throw new Error("The archive contains too many messages.");
					const item = message;
					yield {
						key: `pst:${item.descriptorNodeId.toString()}`,
						ordinal: ordinal++,
						size: item.messageSize.toNumber(),
						load: () => parsePst(item, userId, mailboxAddress),
					};
				}
				await setImmediate();
				message = folder.getNextChild();
			}
		}
	} finally {
		pst.close();
	}
}

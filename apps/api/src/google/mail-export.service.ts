import type { Db } from "@crm/db";
import { ownMailMessages } from "@crm/db/mail-access";
import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import MailComposer from "nodemailer/lib/mail-composer";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	mailExportSources,
	mailExportWhere,
	requireMailExport,
} from "./mail-export-access";
import { stripHtml } from "./mime";

type Recipient = { kind?: unknown; email?: unknown; name?: unknown };

function addresses(value: unknown, kind: "to" | "cc") {
	if (!Array.isArray(value)) return [];
	return value.flatMap((entry: Recipient) =>
		entry &&
		typeof entry === "object" &&
		entry.kind === kind &&
		typeof entry.email === "string"
			? [
					{
						address: entry.email,
						name: typeof entry.name === "string" ? entry.name : "",
					},
				]
			: [],
	);
}

function exportName(subject: string | null) {
	const base = [...(subject ?? "")]
		.map((character) =>
			character.charCodeAt(0) < 32 || '\\/:*?"<>|'.includes(character)
				? " "
				: character,
		)
		.join("")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, 80);
	return `${base || "mail"}.eml`;
}

function escapeHtml(value: string) {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

@Injectable()
export class MailExportService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	async browserTranslationView(
		messageId: string,
		userId: string,
		subordinateId?: string,
	) {
		await requireWorkspaceRole(this.db, userId);
		if (subordinateId)
			await this.access.assertSubordinateMailbox(userId, subordinateId, "read");
		const message = await this.db.emailMessage.findFirst({
			where: { id: messageId, AND: [ownMailMessages(subordinateId ?? userId)] },
			select: { subject: true, body: true, bodyHtml: true },
		});
		if (!message) throw new NotFoundException("邮件不存在或没有阅读权限");
		const subject = escapeHtml(message.subject ?? "邮件");
		const htmlText = stripHtml(message.bodyHtml ?? "");
		const body = escapeHtml(
			htmlText.length > (message.body?.length ?? 0)
				? htmlText
				: (message.body ?? htmlText),
		);
		return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${subject}</title><style>body{font-family:Arial,sans-serif;max-width:820px;margin:48px auto;padding:0 20px;color:#222;line-height:1.55}h1{font-size:24px}main{white-space:pre-wrap;overflow-wrap:anywhere}</style></head><body><h1>${subject}</h1><main>${body}</main></body></html>`;
	}

	async eml(messageId: string, userId: string) {
		await requireWorkspaceRole(this.db, userId);
		await this.access.assert(userId, "mail", "export");
		const message = await this.db.emailMessage.findFirst({
			where: { id: messageId, ...mailExportWhere(userId) },
			select: {
				rfcMessageId: true,
				fromEmail: true,
				fromName: true,
				recipients: true,
				subject: true,
				body: true,
				bodyHtml: true,
				sentAt: true,
				...mailExportSources,
				attachments: {
					where: { content: { not: null } },
					select: {
						filename: true,
						mimeType: true,
						content: true,
						contentId: true,
					},
				},
			},
		});
		if (!message) throw new NotFoundException("邮件不存在或没有导出权限");
		await requireMailExport(this.db, userId, message);
		const content = await new MailComposer({
			from: { address: message.fromEmail, name: message.fromName ?? "" },
			to: addresses(message.recipients, "to"),
			cc: addresses(message.recipients, "cc"),
			subject: message.subject ?? "",
			date: message.sentAt,
			messageId: message.rfcMessageId.startsWith("<")
				? message.rfcMessageId
				: `<${message.rfcMessageId}>`,
			text: message.body ?? "",
			...(message.bodyHtml ? { html: message.bodyHtml } : {}),
			attachments: message.attachments.flatMap((attachment) =>
				attachment.content
					? [
							{
								filename: attachment.filename,
								contentType: attachment.mimeType ?? undefined,
								content: Buffer.from(attachment.content),
								...(attachment.contentId
									? { cid: attachment.contentId.replace(/^<|>$/g, "") }
									: {}),
							},
						]
					: [],
			),
			disableFileAccess: true,
			disableUrlAccess: true,
		})
			.compile()
			.build();
		return {
			filename: exportName(message.subject),
			mimeType: "message/rfc822",
			size: content.byteLength,
			content,
		};
	}
}

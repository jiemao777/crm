import type { Db } from "@crm/db";
import { Injectable, Logger } from "@nestjs/common";
import nodemailer from "nodemailer";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	mailEnvelopeSender,
	mailSubmissionHeaders,
} from "../mail/mail-auto-reply-transport";
import { mailSendingEnabled } from "../mail/mail-runtime";
import {
	assertMailboxAccount,
	resolveMailboxAlias,
} from "../mail-accounts/mail-account-access";
import { compileMail } from "./mail-mime";
import {
	assertSubmissionAccepted,
	classifySubmissionError,
	MailSubmissionError,
} from "./mail-submission";
import { ZohoCredentialsService } from "./zoho-credentials.service";

const SMTP_PORT = 465;
const SMTP_HOSTS: Record<string, string> = {
	"imap.zoho.com": "smtp.zoho.com",
	"imap.zoho.eu": "smtp.zoho.eu",
	"imap.zoho.in": "smtp.zoho.in",
	"imap.zoho.com.au": "smtp.zoho.com.au",
	"imap.zoho.jp": "smtp.zoho.jp",
	"imap.zoho.com.cn": "smtp.zoho.com.cn",
	"imap.zoho.sa": "smtp.zoho.sa",
};

export type ZohoMailDraft = {
	actorId?: string;
	accountId?: string;
	aliasId?: string | null;
	expectedMailbox?: {
		id: string;
		email: string;
		host: string;
		port?: number;
		secure?: boolean;
		version?: number;
		fromEmail?: string;
		aliasId?: string | null;
		aliasVersion?: number | null;
	} | null;
	date?: Date;
	to: string[];
	cc?: string[];
	bcc?: string[];
	subject: string;
	body: string;
	html?: string;
	inReplyTo?: string;
	references?: string;
	messageId?: string;
	readReceiptRequested?: boolean;
	urgent?: boolean;
	automaticReply?: boolean;
	attachments?: {
		filename: string;
		content: Buffer;
		contentType?: string | null;
		cid?: string;
	}[];
};

export type ZohoMailSendResult = {
	accepted?: string[];
	rejected?: string[];
	messageId: string;
	from: string;
	to: string[];
	subject: string;
};

@Injectable()
export class ZohoSmtpService {
	private readonly logger = new Logger(ZohoSmtpService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly credentials: ZohoCredentialsService,
	) {}

	async verifyConnection(input: {
		email: string;
		host: string;
		port: number;
		secure: boolean;
		password: string;
	}) {
		const transport = nodemailer.createTransport({
			host: input.host,
			port: input.port,
			secure: input.secure,
			requireTLS: !input.secure,
			auth: { user: input.email, pass: input.password },
			connectionTimeout: 20_000,
			socketTimeout: 60_000,
		});
		try {
			await transport.verify();
		} catch {
			throw new MailSubmissionError("rejected", { reason: "ACCOUNT_CHANGED" });
		} finally {
			transport.close();
		}
	}

	async send(
		userId: string,
		draft: ZohoMailDraft,
	): Promise<ZohoMailSendResult> {
		try {
			if (draft.accountId)
				await assertMailboxAccount(
					this.db,
					draft.actorId ?? userId,
					draft.accountId,
					"send",
				);
			else
				await new AccessService(this.db).assertMailbox(
					draft.actorId ?? userId,
					userId,
					"send",
				);
		} catch {
			throw new MailSubmissionError("rejected", { reason: "SENDING_DISABLED" });
		}
		await requireWorkspaceRole(this.db, userId);
		if (!mailSendingEnabled())
			throw new MailSubmissionError("rejected", { reason: "SENDING_DISABLED" });
		let account = draft.accountId
			? await assertMailboxAccount(
					this.db,
					draft.actorId ?? userId,
					draft.accountId,
					"send",
				)
			: null;
		if (!draft.accountId) {
			const linked = await this.db.mailboxAccount.findFirst({
				where: { userId, legacyZohoMailboxId: { not: null } },
			});
			if (linked) {
				try {
					account = await assertMailboxAccount(
						this.db,
						draft.actorId ?? userId,
						linked.id,
						"send",
					);
				} catch {
					throw new MailSubmissionError("rejected", {
						reason: "SENDING_DISABLED",
					});
				}
			} else if (
				await this.db.zohoMailbox.count({
					where: { userId, account: { isNot: null } },
				})
			)
				throw new MailSubmissionError("rejected", {
					reason: "ACCOUNT_CHANGED",
				});
		}
		if (account && account.userId !== userId)
			throw new MailSubmissionError("rejected", { reason: "ACCOUNT_CHANGED" });
		const mailbox = account
			? {
					id: account.id,
					email: account.email,
					host: account.smtpHost,
					encryptedPassword: account.encryptedPassword,
				}
			: await this.db.zohoMailbox.findUnique({
					where: { userId },
				});
		if (!mailbox) throw new MailSubmissionError("rejected");
		let alias: Awaited<ReturnType<typeof resolveMailboxAlias>> | null;
		try {
			alias = account
				? await resolveMailboxAlias(this.db, account, draft.aliasId)
				: null;
		} catch {
			throw new MailSubmissionError("rejected", { reason: "ACCOUNT_CHANGED" });
		}
		const fromEmail = alias?.email ?? mailbox.email;
		if (
			draft.expectedMailbox !== undefined &&
			(!draft.expectedMailbox ||
				draft.expectedMailbox.id !== mailbox.id ||
				draft.expectedMailbox.email !== mailbox.email ||
				draft.expectedMailbox.host !== mailbox.host ||
				(account &&
					(draft.expectedMailbox.version !== account.version ||
						draft.expectedMailbox.port !== account.smtpPort ||
						draft.expectedMailbox.secure !== account.smtpSecure ||
						draft.expectedMailbox.fromEmail !== fromEmail ||
						draft.expectedMailbox.aliasId !== (alias?.aliasId ?? null) ||
						(draft.expectedMailbox.aliasVersion !== undefined &&
							draft.expectedMailbox.aliasVersion !==
								(alias?.aliasVersion ?? null)))))
		)
			throw new MailSubmissionError("rejected", { reason: "ACCOUNT_CHANGED" });

		let password: string;
		try {
			password = this.credentials.decrypt(mailbox.encryptedPassword);
		} catch {
			throw new MailSubmissionError("rejected");
		}
		const smtpHost = account
			? account.smtpHost
			: (SMTP_HOSTS[mailbox.host] ?? "smtp.zoho.com");

		const transporter = nodemailer.createTransport({
			host: smtpHost,
			port: account?.smtpPort ?? SMTP_PORT,
			secure: account?.smtpSecure ?? true,
			requireTLS: account ? !account.smtpSecure : false,
			auth: {
				user: mailbox.email,
				pass: password,
			},
			connectionTimeout: 20_000,
			socketTimeout: 60_000,
		});

		const to = [...new Set(draft.to.map((address) => address.trim()))].filter(
			Boolean,
		);
		if (to.length + (draft.cc?.length ?? 0) + (draft.bcc?.length ?? 0) === 0) {
			throw new MailSubmissionError("rejected");
		}

		const subject = draft.subject.trim() || "(no subject)";
		const message: nodemailer.SendMailOptions = {
			from: alias?.displayName
				? { address: fromEmail, name: alias.displayName }
				: fromEmail,
			to,
			subject,
			text: draft.body,
			html: draft.html,
			date: draft.date,
			priority: draft.urgent && !draft.automaticReply ? "high" : undefined,
			headers: mailSubmissionHeaders(
				fromEmail,
				draft.readReceiptRequested ?? false,
				draft.automaticReply ?? false,
			),
		};
		if (draft.messageId) message.messageId = draft.messageId;
		if (draft.attachments?.length) {
			message.attachments = draft.attachments.map((attachment) => ({
				filename: attachment.filename,
				content: attachment.content,
				contentType: attachment.contentType ?? undefined,
				cid: attachment.cid,
				contentDisposition: attachment.cid ? "inline" : "attachment",
			}));
		}
		if (draft.cc?.length) {
			message.cc = [
				...new Set(draft.cc.map((address) => address.trim())),
			].filter(Boolean);
		}
		if (draft.bcc?.length) {
			message.bcc = [
				...new Set(draft.bcc.map((address) => address.trim())),
			].filter(Boolean);
		}
		if (draft.inReplyTo) {
			message.inReplyTo = draft.inReplyTo;
		}
		if (draft.references) {
			message.references = draft.references;
		}

		let compiled: Awaited<ReturnType<typeof compileMail>>;
		try {
			compiled = await compileMail(message);
		} catch (error) {
			transporter.close();
			throw error instanceof MailSubmissionError
				? error
				: new MailSubmissionError("rejected");
		}
		let info: nodemailer.SentMessageInfo;
		try {
			info = await transporter.sendMail({
				raw: compiled.raw,
				messageId: compiled.messageId,
				envelope: {
					from: mailEnvelopeSender(fromEmail, draft.automaticReply ?? false),
					to: [
						...new Set(
							[...to, ...(draft.cc ?? []), ...(draft.bcc ?? [])]
								.map((a) => a.trim())
								.filter(Boolean),
						),
					],
				},
			});
			assertSubmissionAccepted(info);
		} catch (error) {
			const outcome = classifySubmissionError(error);
			this.logger.warn({
				message: "Zoho SMTP submission did not complete for all recipients",
				userId,
				outcome,
			});
			throw error instanceof MailSubmissionError
				? error
				: new MailSubmissionError(outcome);
		} finally {
			try {
				transporter.close();
			} catch {
				this.logger.warn({
					message: "Zoho SMTP transport cleanup failed",
					userId,
				});
			}
		}

		const messageId = info.messageId ?? draft.messageId ?? "";
		this.logger.log({
			message: "Zoho SMTP accepted submission",
			userId,
			acceptedCount: info.accepted.length,
		});

		return {
			messageId,
			accepted: info.accepted,
			rejected: info.rejected,
			from: fromEmail,
			to,
			subject,
		};
	}
}

import type { Db } from "@crm/db";
import { BadRequestException, Injectable, Logger } from "@nestjs/common";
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

export function smtpVerificationError(error: unknown) {
	if (error instanceof BadRequestException) return error;
	const field = (key: string) =>
		error && typeof error === "object" ? Reflect.get(error, key) : undefined;
	const code = String(field("code") ?? "");
	const responseCode = field("responseCode");
	if (code === "EAUTH" || responseCode === 535 || responseCode === 534) {
		return new BadRequestException(
			"SMTP 登录被拒绝（IMAP 已通过）。请检查邮箱后台是否开启 SMTP 客户端发信权限，或确认应用专用密码 / 客户端授权密码正确。",
		);
	}
	if (code === "ETIMEDOUT" || code === "ETIMEOUT") {
		return new BadRequestException(
			"连接 SMTP 服务器超时（IMAP 已通过）。请检查 SMTP 服务器地址、端口（如 465 TLS 或 587 STARTTLS）及网络后重试。",
		);
	}
	if (
		[
			"ERR_SSL_WRONG_VERSION_NUMBER",
			"ERR_SSL_PACKET_LENGTH_TOO_LONG",
		].includes(code)
	) {
		return new BadRequestException(
			"SMTP 端口与加密方式不匹配（IMAP 已通过）。465 端口请使用 TLS，25/587 端口请使用 STARTTLS。",
		);
	}
	if (
		[
			"CERT_HAS_EXPIRED",
			"DEPTH_ZERO_SELF_SIGNED_CERT",
			"ERR_TLS_CERT_ALTNAME_INVALID",
			"UNABLE_TO_VERIFY_LEAF_SIGNATURE",
		].includes(code)
	) {
		return new BadRequestException(
			"SMTP 服务器证书验证失败（IMAP 已通过）。请核对服务器地址或联系邮箱服务商处理证书问题。",
		);
	}
	if (
		[
			"ENOTFOUND",
			"EAI_AGAIN",
			"ECONNREFUSED",
			"ECONNRESET",
			"ESOCKET",
			"ECONNECTION",
		].includes(code)
	) {
		return new BadRequestException(
			"无法连接 SMTP 服务器（IMAP 已通过）。请检查 SMTP 服务器地址、端口、加密方式及网络后重试。",
		);
	}
	return new BadRequestException(
		"SMTP 连接或登录未通过（IMAP 已通过）。请核对 SMTP 服务器地址、端口、加密方式以及邮箱的 SMTP 发信权限后重试。",
	);
}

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
		} catch (error) {
			const field = (key: string) =>
				error && typeof error === "object"
					? Reflect.get(error, key)
					: undefined;
			const code = String(field("code") ?? "");
			const command = String(field("command") ?? "");
			const responseCode = field("responseCode");
			this.logger.warn({
				message: "SMTP verification failed",
				host: input.host,
				port: input.port,
				secure: input.secure,
				code: code || undefined,
				command: command || undefined,
				responseCode: typeof responseCode === "number" ? responseCode : undefined,
			});
			throw smtpVerificationError(error);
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

import type { Db } from "@crm/db";
import {
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import { mailSendingEnabled } from "../mail/mail-runtime";
import { assertMailboxAccount } from "../mail-accounts/mail-account-access";
import { MailSubmissionError } from "../zoho/mail-submission";
import { ZohoSmtpService } from "../zoho/zoho-smtp.service";
import { autoReplyBlocked } from "./mail-auto-reply-blocked";
import { autoReplyRecipient } from "./mail-auto-reply-eligibility";
import { MailAutoReplyLeaseService } from "./mail-auto-reply-lease.service";
import { autoReplySourceCopy } from "./mail-auto-reply-source";

@Injectable()
export class MailAutoReplyRunnerService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly leases: MailAutoReplyLeaseService,
		private readonly smtp: ZohoSmtpService,
	) {}

	async run(id: string) {
		if (!mailSendingEnabled()) return false;
		const lease = await this.leases.claim(id);
		if (!lease) return false;
		const prepared = await this.prepare(id, lease.leaseId);
		if (!prepared) return false;
		const attemptId = await this.leases.beginSubmission(id, lease.leaseId);
		if (!attemptId) return false;
		let outcome: "SENT" | "FAILED" | "UNKNOWN";
		try {
			await this.smtp.send(prepared.account.userId, {
				actorId: prepared.account.userId,
				accountId: prepared.account.id,
				expectedMailbox: {
					id: prepared.account.id,
					email: prepared.account.email,
					host: prepared.account.smtpHost,
					port: prepared.account.smtpPort,
					secure: prepared.account.smtpSecure,
					version: prepared.account.version,
					fromEmail: prepared.account.email,
					aliasId: null,
					aliasVersion: null,
				},
				to: [prepared.delivery.recipient],
				subject: prepared.delivery.subject,
				body: prepared.delivery.body,
				messageId: `<${attemptId}@aicrm.local>`,
				automaticReply: true,
			});
			outcome = "SENT";
		} catch (error) {
			outcome =
				error instanceof MailSubmissionError && error.outcome === "rejected"
					? "FAILED"
					: "UNKNOWN";
		}
		return this.leases.finish(id, lease.leaseId, attemptId, outcome);
	}

	private async prepare(id: string, leaseId: string) {
		try {
			const delivery = await this.db.mailAutoReplyDelivery.findUniqueOrThrow({
				where: { id },
			});
			const owner = await this.db.mailboxAccount.findUniqueOrThrow({
				where: { id: delivery.mailboxAccountId },
				select: { userId: true },
			});
			const account = await assertMailboxAccount(
				this.db,
				owner.userId,
				delivery.mailboxAccountId,
				"send",
			);
			const preference = await this.db.mailAutoReplyPreference.findUnique({
				where: { mailboxAccountId: account.id },
			});
			const message = await this.db.emailMessage.findFirst({
				where: {
					id: delivery.sourceMessageId,
					syncs: {
						some: autoReplySourceCopy(account.userId, account.id),
					},
				},
			});
			const aliases = await this.db.mailboxAlias.findMany({
				where: { mailboxAccountId: account.id, verifiedAt: { not: null } },
				select: { email: true },
			});
			const recipient = message
				? autoReplyRecipient(
						message,
						account.email,
						aliases.map((alias) => alias.email),
					)
				: null;
			const blocked = message
				? await autoReplyBlocked(this.db, account.userId, account.id, message)
				: true;
			if (
				blocked ||
				!preference?.enabled ||
				!preference.enabledAt ||
				delivery.createdAt < preference.enabledAt ||
				recipient?.toLowerCase() !== delivery.recipient
			) {
				await this.leases.cancelBeforeSubmission(id, leaseId);
				return null;
			}
			return { delivery, account };
		} catch (error) {
			if (
				error instanceof ForbiddenException ||
				error instanceof NotFoundException
			) {
				await this.leases.cancelBeforeSubmission(id, leaseId);
				return null;
			}
			throw error;
		}
	}
}

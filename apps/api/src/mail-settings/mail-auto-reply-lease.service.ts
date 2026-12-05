import { randomUUID } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import { Injectable } from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import { assertMailboxAccount } from "../mail-accounts/mail-account-access";
import { autoReplyBlocked } from "./mail-auto-reply-blocked";
import { autoReplyRecipient } from "./mail-auto-reply-eligibility";
import { autoReplySourceCopy } from "./mail-auto-reply-source";

const LEASE_MS = 15 * 60_000;

@Injectable()
export class MailAutoReplyLeaseService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async claim(id: string, now = new Date()) {
		const leaseId = randomUUID();
		const result = await this.db.mailAutoReplyDelivery.updateMany({
			where: { id, status: "PENDING", leaseId: null, attemptId: null },
			data: {
				status: "SENDING",
				leaseId,
				leaseUntil: new Date(now.getTime() + LEASE_MS),
				lastError: null,
			},
		});
		return result.count === 1 ? { id, leaseId } : null;
	}

	async beginSubmission(id: string, leaseId: string, now = new Date()) {
		const attemptId = randomUUID();
		try {
			return await this.db.$transaction(
				async (tx) => {
					const where = {
						id,
						status: "SENDING",
						leaseId,
						leaseUntil: { gt: now },
						attemptId: null,
					};
					const delivery = await tx.mailAutoReplyDelivery.findFirst({ where });
					if (!delivery) return null;
					const preference = await tx.mailAutoReplyPreference.findUnique({
						where: { mailboxAccountId: delivery.mailboxAccountId },
					});
					if (
						!preference?.enabled ||
						!preference.enabledAt ||
						delivery.createdAt < preference.enabledAt
					)
						return null;
					const owner = await tx.mailboxAccount.findUniqueOrThrow({
						where: { id: delivery.mailboxAccountId },
						select: { userId: true },
					});
					const account = await assertMailboxAccount(
						tx,
						owner.userId,
						delivery.mailboxAccountId,
						"send",
					);
					const source = await tx.emailMessage.findFirst({
						where: {
							id: delivery.sourceMessageId,
							syncs: { some: autoReplySourceCopy(account.userId, account.id) },
						},
					});
					if (
						!source ||
						source.sentAt < preference.enabledAt ||
						(await autoReplyBlocked(tx, account.userId, account.id, source))
					)
						return null;
					const aliases = await tx.mailboxAlias.findMany({
						where: { mailboxAccountId: account.id, verifiedAt: { not: null } },
						select: { email: true },
					});
					if (
						autoReplyRecipient(
							source,
							account.email,
							aliases.map((alias) => alias.email),
						)?.toLowerCase() !== delivery.recipient
					)
						return null;
					const result = await tx.mailAutoReplyDelivery.updateMany({
						where,
						data: { attemptId },
					});
					if (result.count !== 1) return null;
					await tx.emailSendAttempt.create({
						data: {
							id: attemptId,
							userId: account.userId,
							messageId: `<${attemptId}@aicrm.local>`,
							fromEmail: account.email,
							senderAccountId: account.id,
							mailboxId: account.id,
							mailboxHost: account.smtpHost,
							startedAt: now,
							snapshot: {
								senderOwnerId: account.userId,
								senderAccountId: account.id,
								actualFrom: account.email,
								to: [{ email: delivery.recipient, name: null }],
								cc: [],
								bcc: [],
								subject: delivery.subject,
								body: delivery.body,
								threadId: null,
								inReplyTo: null,
								references: null,
								originMessageId: delivery.sourceMessageId,
								composeMode: "REPLY",
								automaticReply: true,
							},
						},
					});
					return attemptId;
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				error instanceof Prisma.PrismaClientKnownRequestError &&
				error.code === "P2034"
			)
				return null;
			throw error;
		}
	}

	async finish(
		id: string,
		leaseId: string,
		attemptId: string,
		outcome: "SENT" | "FAILED" | "UNKNOWN",
		now = new Date(),
	) {
		return this.db.$transaction(async (tx) => {
			const result = await tx.mailAutoReplyDelivery.updateMany({
				where: {
					id,
					status: "SENDING",
					leaseId,
					attemptId,
					leaseUntil: { gt: now },
				},
				data: { status: outcome, leaseId: null, leaseUntil: null },
			});
			if (result.count !== 1) return false;
			const delivery = await tx.mailAutoReplyDelivery.findUniqueOrThrow({
				where: { id },
			});
			await tx.emailSendAttempt.updateMany({
				where: { id: attemptId, outcome: "SUBMITTING" },
				data: {
					outcome:
						outcome === "SENT"
							? "ACCEPTED"
							: outcome === "FAILED"
								? "REJECTED"
								: "UNKNOWN",
					accepted: outcome === "SENT" ? [delivery.recipient] : [],
					rejected: outcome === "FAILED" ? [delivery.recipient] : [],
					finishedAt: now,
					version: { increment: 1 },
				},
			});
			return true;
		});
	}

	async cancelBeforeSubmission(id: string, leaseId: string, now = new Date()) {
		const result = await this.db.mailAutoReplyDelivery.updateMany({
			where: {
				id,
				status: "SENDING",
				leaseId,
				attemptId: null,
				leaseUntil: { gt: now },
			},
			data: { status: "CANCELED", leaseId: null, leaseUntil: null },
		});
		return result.count === 1;
	}

	async recoverExpired(now = new Date()) {
		return this.db.$transaction(async (tx) => {
			const expired = await tx.mailAutoReplyDelivery.findMany({
				where: {
					status: "SENDING",
					leaseUntil: { lte: now },
					attemptId: { not: null },
				},
				select: { attemptId: true },
			});
			const uncertain = await tx.mailAutoReplyDelivery.updateMany({
				where: {
					status: "SENDING",
					leaseUntil: { lte: now },
					attemptId: { not: null },
				},
				data: {
					status: "UNKNOWN",
					leaseId: null,
					leaseUntil: null,
					lastError: "SUBMISSION_OUTCOME_UNCONFIRMED",
				},
			});
			const retryable = await tx.mailAutoReplyDelivery.updateMany({
				where: { status: "SENDING", leaseUntil: { lte: now }, attemptId: null },
				data: { status: "PENDING", leaseId: null, leaseUntil: null },
			});
			await tx.emailSendAttempt.updateMany({
				where: {
					id: {
						in: expired.flatMap((row) =>
							row.attemptId ? [row.attemptId] : [],
						),
					},
					outcome: "SUBMITTING",
				},
				data: {
					outcome: "UNKNOWN",
					finishedAt: now,
					error: "SUBMISSION_OUTCOME_UNCONFIRMED",
					version: { increment: 1 },
				},
			});
			return { uncertain: uncertain.count, retryable: retryable.count };
		});
	}
}

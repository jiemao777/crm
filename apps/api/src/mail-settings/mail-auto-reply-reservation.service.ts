import { type Db, Prisma } from "@crm/db";
import { Injectable } from "@nestjs/common";
import { InjectDatabase } from "../database/database.constants";
import { assertMailboxAccount } from "../mail-accounts/mail-account-access";
import { autoReplyBlocked } from "./mail-auto-reply-blocked";
import { autoReplyRecipient } from "./mail-auto-reply-eligibility";
import { autoReplySourceCopy } from "./mail-auto-reply-source";

const COOLDOWN_MS = 4 * 24 * 60 * 60_000;

@Injectable()
export class MailAutoReplyReservationService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async reserve(
		userId: string,
		mailboxAccountId: string,
		sourceMessageId: string,
		now = new Date(),
	) {
		if (!Number.isFinite(now.getTime()))
			throw new Error("Invalid reservation time");
		for (let attempt = 0; attempt < 3; attempt++) {
			try {
				return await this.db.$transaction(
					async (tx) => {
						const account = await assertMailboxAccount(
							tx,
							userId,
							mailboxAccountId,
							"send",
						);
						if (account.userId !== userId) return null;
						const preference = await tx.mailAutoReplyPreference.findUnique({
							where: { mailboxAccountId },
						});
						if (!preference?.enabled || !preference.enabledAt) return null;
						const message = await tx.emailMessage.findFirst({
							where: {
								id: sourceMessageId,
								syncs: {
									some: autoReplySourceCopy(userId, mailboxAccountId),
								},
							},
						});
						if (!message) return null;
						if (message.sentAt < preference.enabledAt) return null;
						if (await autoReplyBlocked(tx, userId, mailboxAccountId, message))
							return null;
						const aliases = await tx.mailboxAlias.findMany({
							where: { mailboxAccountId, verifiedAt: { not: null } },
							select: { email: true },
						});
						const destination = autoReplyRecipient(
							message,
							account.email,
							aliases.map((alias) => alias.email),
						);
						if (!destination) return null;
						const recipient = destination.toLowerCase();
						if (
							await tx.mailAutoReplyDelivery.findUnique({
								where: {
									mailboxAccountId_sourceMessageId: {
										mailboxAccountId,
										sourceMessageId,
									},
								},
							})
						)
							return null;
						const key = {
							mailboxAccountId_recipient: { mailboxAccountId, recipient },
						};
						const state = await tx.mailAutoReplyRecipientState.findUnique({
							where: key,
						});
						if (state && state.nextEligibleAt > now) return null;
						if (
							await tx.mailAutoReplyDelivery.findFirst({
								where: {
									mailboxAccountId,
									recipient,
									status: { in: ["PENDING", "SENDING", "UNKNOWN"] },
								},
								select: { id: true },
							})
						)
							return null;
						const nextEligibleAt = new Date(now.getTime() + COOLDOWN_MS);
						await tx.mailAutoReplyRecipientState.upsert({
							where: key,
							create: { mailboxAccountId, recipient, nextEligibleAt },
							update: { nextEligibleAt, version: { increment: 1 } },
						});
						return tx.mailAutoReplyDelivery.create({
							data: {
								mailboxAccountId,
								sourceMessageId,
								recipient,
								subject: preference.subject,
								body: preference.body,
								preferenceVersion: preference.version,
							},
						});
					},
					{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
				);
			} catch (error) {
				if (
					!(error instanceof Prisma.PrismaClientKnownRequestError) ||
					!["P2002", "P2034"].includes(error.code) ||
					attempt === 2
				)
					throw error;
			}
		}
		return null;
	}
}

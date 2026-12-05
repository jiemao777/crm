import { type Db, EmailDirection } from "@crm/db";
import { Injectable } from "@nestjs/common";
import { z } from "zod";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import type { NormalizedMailMessage } from "./mail-ingestion.service";
import {
	correlateReadReceipt,
	parseReadReceiptReport,
} from "./mail-read-receipt";

const address = z.object({ email: z.string().email() });
const receiptSnapshot = z.object({
	senderOwnerId: z.string(),
	senderAccountId: z.string(),
	actualFrom: z.string().email(),
	readReceiptRequested: z.literal(true),
	to: z.array(address),
	cc: z.array(address),
	bcc: z.array(address),
});

@Injectable()
export class MailReadReceiptService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async receive(
		config: {
			source: string;
			userId: string;
			mailboxAccountId?: string | null;
		},
		message: NormalizedMailMessage,
		messageId: string,
	) {
		if (
			config.source === "import" ||
			!config.mailboxAccountId ||
			message.direction !== EmailDirection.INBOUND
		)
			return;
		const parts = message.attachments.filter(
			(part) =>
				part.mimeType?.split(";", 1)[0]?.trim().toLowerCase() ===
				"message/disposition-notification",
		);
		if (parts.length !== 1) return;
		const part = parts[0];
		if (!part) return;
		const report = parseReadReceiptReport(part.mimeType ?? "", part.content);
		if (!report) return;
		await requireWorkspaceRole(this.db, config.userId);
		const account = await this.db.mailboxAccount.findFirst({
			where: {
				id: config.mailboxAccountId,
				userId: config.userId,
				enabled: true,
			},
			select: {
				id: true,
				email: true,
				aliases: {
					where: { verifiedAt: { not: null } },
					select: { email: true },
				},
			},
		});
		if (!account) return;
		const stored = await this.db.emailMessage.findFirst({
			where: {
				id: messageId,
				rfcMessageId: message.rfcMessageId,
				syncs: {
					some: { userId: config.userId, mailboxAccountId: account.id },
				},
			},
			select: { id: true },
		});
		if (!stored) return;
		const attempt = await this.db.emailSendAttempt.findFirst({
			where: {
				messageId: report.originalMessageId,
				senderAccountId: account.id,
				outcome: "ACCEPTED",
			},
			select: { id: true, messageId: true, snapshot: true, accepted: true },
		});
		if (!attempt) return;
		const snapshot = receiptSnapshot.safeParse(attempt.snapshot);
		if (!snapshot.success || snapshot.data.senderOwnerId !== config.userId)
			return;
		const originalRecipient = report.originalRecipient ?? report.finalRecipient;
		if (
			!attempt.accepted.some(
				(value) =>
					value.trim().toLowerCase() === originalRecipient.toLowerCase(),
			)
		)
			return;
		if (
			!correlateReadReceipt(report, {
				requested: true,
				originalMessageId: attempt.messageId,
				sendingAccountId: snapshot.data.senderAccountId,
				receivingAccountId: account.id,
				actualFrom: snapshot.data.actualFrom,
				mailboxAddress: account.email,
				verifiedReceivingAliases: account.aliases.map((alias) => alias.email),
				reportFrom: message.from.email,
				recipients: [
					...snapshot.data.to,
					...snapshot.data.cc,
					...snapshot.data.bcc,
				].map((recipient) => recipient.email),
			})
		)
			return;
		await this.db.mailReadReceipt.createMany({
			data: [
				{
					attemptId: attempt.id,
					messageId: stored.id,
					mailboxAccountId: account.id,
					userId: config.userId,
					finalRecipient: report.finalRecipient,
					disposition: report.disposition,
					modifiers: report.modifiers,
					action: report.action,
					sending: report.sending,
					reportedAt: message.sentAt,
				},
			],
			skipDuplicates: true,
		});
	}
}

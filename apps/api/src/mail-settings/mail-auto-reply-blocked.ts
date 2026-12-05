import type { Db, Prisma } from "@crm/db";
import { blacklistMatches } from "../mail-organization/mail-rule-engine";

export async function autoReplyBlocked(
	db: Db | Prisma.TransactionClient,
	userId: string,
	mailboxAccountId: string,
	message: { id: string; fromEmail: string },
) {
	if (await db.websiteInquiry.count({ where: { messageId: message.id } }))
		return true;
	const state = await db.mailPersonalState.findUnique({
		where: { userId_messageId: { userId, messageId: message.id } },
		select: { deletedAt: true },
	});
	if (state?.deletedAt) return true;
	const entries = await db.mailBlacklist.findMany({
		where: { userId, OR: [{ mailboxAccountId: null }, { mailboxAccountId }] },
		select: { kind: true, value: true },
	});
	return entries.some((entry) => blacklistMatches(message.fromEmail, entry));
}

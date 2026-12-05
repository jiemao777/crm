import type { Prisma } from "@crm/db";

export function autoReplySourceCopy(
	userId: string,
	mailboxAccountId: string,
): Prisma.EmailMessageSyncWhereInput {
	return {
		userId,
		mailboxAccountId,
		OR: [
			{ source: "gmail" },
			{ source: "zoho" },
			{ source: `gmail:${mailboxAccountId}` },
			{ source: `zoho:${mailboxAccountId}` },
			{ source: { startsWith: `zoho:${mailboxAccountId}:` } },
		],
	};
}

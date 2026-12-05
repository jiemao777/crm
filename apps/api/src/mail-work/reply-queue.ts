import type { Db, Prisma } from "@crm/db";
import { readableMailMessages } from "@crm/db/mail-access";
import { personalMailWhere } from "../mail/mail-personal-state";

export function replyQueueMessages(
	userId: string,
): Prisma.EmailMessageWhereInput {
	return {
		AND: [readableMailMessages(userId), personalMailWhere(userId, "active")],
		OR: [
			{ autoResponse: false },
			{ websiteInquiry: { is: { ownerId: userId, status: "ASSIGNED" } } },
		],
	};
}

export const newestCustomerMessageFirst: Prisma.EmailMessageOrderByWithRelationInput[] =
	[{ direction: "asc" }, { sentAt: "desc" }, { id: "desc" }];

export async function visibleLastReplies(
	db: Db,
	userId: string,
	rows: { lastInboundId: string | null }[],
) {
	const ids = rows.flatMap((row) =>
		row.lastInboundId ? [row.lastInboundId] : [],
	);
	const messages = ids.length
		? await db.emailMessage.findMany({
				where: {
					id: { in: ids },
					direction: "INBOUND",
					...replyQueueMessages(userId),
				},
				select: {
					id: true,
					threadId: true,
					sentAt: true,
					subject: true,
					fromName: true,
					fromEmail: true,
					direction: true,
					snippet: true,
					_count: { select: { attachments: true } },
				},
			})
		: [];
	return new Map(messages.map((message) => [message.threadId, message]));
}

import type { Db, Prisma } from "@crm/db";
import { ownMailMessages } from "@crm/db/mail-access";
import { normaliseMessageId, parseReferenceHeaderIds } from "../google/mime";
import { mailIdsByHeader } from "./mail-header-identity";

type Mailbox = {
	userId: string;
	mailboxAddress: string;
	mailboxAccountId?: string | null;
};

type Headers = {
	rfcMessageId: string;
	originalRfcMessageId?: string | null;
	inReplyTo?: string | null;
	replyReferences?: string | null;
};

export type MailThreadRelatives = {
	parentThreadId: string | null;
	ancestorThreadId: string | null;
};

export async function mailThreadRelatives(
	client: Db | Prisma.TransactionClient,
	mailbox: Mailbox,
	message: Headers,
): Promise<MailThreadRelatives> {
	const own = normaliseMessageId(
		message.originalRfcMessageId ?? message.rfcMessageId,
	);
	const direct = message.inReplyTo
		? normaliseMessageId(message.inReplyTo)
		: null;
	const ancestors = parseReferenceHeaderIds(message.replyReferences).reverse();
	const candidates = [
		...new Set([direct, ...ancestors].filter((id): id is string => !!id)),
	].filter((id) => id !== own);

	const stored = await mailIdsByHeader(client, candidates);
	const copies: Prisma.EmailMessageWhereInput = {
		AND: [
			ownMailMessages(mailbox.userId),
			{
				syncs: {
					some: {
						userId: mailbox.userId,
						providerDeletedAt: null,
						source: { not: "crm-distribution" },
						OR: [
							...(mailbox.mailboxAccountId
								? [{ mailboxAccountId: mailbox.mailboxAccountId }]
								: []),
							{ mailboxAddress: mailbox.mailboxAddress.toLowerCase() },
						],
					},
				},
			},
		],
	};
	const ids = [...stored.values()].flat();
	const threads = new Map(
		ids.length
			? (
					await client.emailMessage.findMany({
						where: { AND: [copies, { id: { in: ids } }] },
						select: { id: true, threadId: true },
					})
				).map((row) => [row.id, row.threadId])
			: [],
	);
	const threadOf = (headerId: string) => {
		const matches = new Set(
			(stored.get(headerId) ?? []).flatMap((id) => threads.get(id) ?? []),
		);
		return matches.size === 1 ? ([...matches][0] ?? null) : null;
	};

	const parentThreadId = direct && direct !== own ? threadOf(direct) : null;
	if (parentThreadId) return { parentThreadId, ancestorThreadId: null };
	for (const id of candidates) {
		const threadId = threadOf(id);
		if (threadId) return { parentThreadId: null, ancestorThreadId: threadId };
	}
	const replies = own
		? await client.emailMessage.findMany({
				where: { AND: [copies, { inReplyToRfcMessageId: own }] },
				select: { threadId: true },
				distinct: ["threadId"],
				take: 2,
			})
		: [];
	return {
		parentThreadId: null,
		ancestorThreadId:
			replies.length === 1 ? (replies[0]?.threadId ?? null) : null,
	};
}

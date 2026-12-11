import type { Prisma } from "@crm/db";
import { mailIdsByHeader } from "../mail/mail-header-identity";
import { mailDraftSourceScope } from "./mail-draft-access";
import {
	buildReplyReferences,
	formatHeaderMessageId,
	normaliseMessageId,
	type ThreadReferenceNode,
} from "./mime";

const REFERENCE_SELECT = {
	id: true,
	threadId: true,
	rfcMessageId: true,
	originalRfcMessageId: true,
	replyReferences: true,
	replyParentId: true,
	inReplyToRfcMessageId: true,
} as const;

type ReplySource = ThreadReferenceNode & { threadId: string };

export async function replyHeaders(
	tx: Prisma.TransactionClient,
	userId: string,
	sender: { ownerId: string; accountId: string | null },
	source: ReplySource,
) {
	const account = sender.accountId
		? await tx.mailboxAccount.findUniqueOrThrow({
				where: { id: sender.accountId },
				select: { id: true, email: true, provider: true, legacyDefault: true },
			})
		: null;
	const messages = await tx.emailMessage.findMany({
		where: {
			AND: [
				mailDraftSourceScope(userId, sender.ownerId, account),
				{ threadId: source.threadId },
			],
		},
		select: REFERENCE_SELECT,
	});
	return {
		inReplyTo: formatHeaderMessageId(
			source.originalRfcMessageId ?? source.rfcMessageId,
		),
		references: buildReplyReferences(source, messages),
	};
}

export async function externalReplyIdentity(
	tx: Prisma.TransactionClient,
	account: {
		id: string;
		userId: string;
		email: string;
		provider: string;
		legacyDefault: boolean;
	},
	inReplyTo: string | null,
) {
	const headerId = inReplyTo ? normaliseMessageId(inReplyTo) : null;
	if (!headerId) return null;
	const ids = (await mailIdsByHeader(tx, [headerId])).get(headerId) ?? [];
	const sources = ids.length
		? await tx.emailMessage.findMany({
				where: {
					AND: [
						mailDraftSourceScope(account.userId, account.userId, account),
						{ id: { in: ids } },
					],
				},
				select: REFERENCE_SELECT,
				take: 2,
			})
		: [];
	const [source] = sources;
	if (!source || sources.length !== 1) return null;
	return {
		threadId: source.threadId,
		composeMode: "REPLY",
		...(await replyHeaders(
			tx,
			account.userId,
			{ ownerId: account.userId, accountId: account.id },
			source,
		)),
	};
}

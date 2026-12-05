import type { Db, Prisma } from "@crm/db";
import { normaliseMessageId } from "../google/mime";

export async function persistMailReplyReference(
	database: Db | Prisma.TransactionClient,
	messageId: string,
	reference?: string | null,
) {
	const persist = async (client: Prisma.TransactionClient) => {
		const message = await client.emailMessage.findUnique({
			where: { id: messageId },
			select: { rfcMessageId: true, inReplyToRfcMessageId: true },
		});
		if (!message) return;
		const parentReference = message.inReplyToRfcMessageId
			? normaliseMessageId(message.inReplyToRfcMessageId)
			: reference
				? normaliseMessageId(reference)
				: null;
		const ownReference = normaliseMessageId(message.rfcMessageId);
		for (const identity of [
			...new Set(
				[ownReference, parentReference].filter(
					(value): value is string => !!value,
				),
			),
		].sort())
			await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`mail-reply:${identity}`}))`;
		if (parentReference && parentReference !== ownReference) {
			const parent = await client.emailMessage.findFirst({
				where: {
					rfcMessageId: { in: [parentReference, `<${parentReference}>`] },
				},
				select: { id: true },
			});
			await client.emailMessage.update({
				where: { id: messageId },
				data: {
					inReplyToRfcMessageId: parentReference,
					replyParentId: parent?.id,
				},
			});
		}
		await client.emailMessage.updateMany({
			where: {
				inReplyToRfcMessageId: ownReference,
				replyParentId: null,
				id: { not: messageId },
			},
			data: { replyParentId: messageId },
		});
	};
	return "$transaction" in database
		? database.$transaction(persist)
		: persist(database);
}

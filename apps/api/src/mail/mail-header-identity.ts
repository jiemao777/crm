import { type Db, Prisma } from "@crm/db";
import { normaliseMessageId } from "../google/mime";

export async function mailIdsByHeader(
	client: Db | Prisma.TransactionClient,
	headerIds: readonly string[],
): Promise<Map<string, string[]>> {
	const ids = [...new Set(headerIds.map(normaliseMessageId).filter(Boolean))];
	const found = new Map<string, string[]>();
	if (!ids.length) return found;
	const rows = await client.$queryRaw<{ id: string; headerId: string }[]>`
		SELECT id, "mail_normalize_message_id"("rfcMessageId") AS "headerId"
		FROM "emailMessage"
		WHERE "mail_normalize_message_id"("rfcMessageId") IN (${Prisma.join(ids)})
		UNION
		SELECT id, "mail_normalize_message_id"("originalRfcMessageId") AS "headerId"
		FROM "emailMessage"
		WHERE "mail_normalize_message_id"("originalRfcMessageId") IN (${Prisma.join(ids)})`;
	for (const row of rows)
		found.set(row.headerId, [...(found.get(row.headerId) ?? []), row.id]);
	return found;
}

import { type Db, Prisma } from "@crm/db";

type AttachmentSummary = {
	messageId: string;
	count: number;
	previewIds: string[];
};

type Preview = { id: string; filename: string; size: number | null };

export async function mailListAttachments(
	db: Db,
	messages: { id: string; threadId: string }[],
	displayed: Set<string>,
) {
	const messageCounts = new Map<string, number>();
	const threadCounts = new Map<string, number>();
	const previewIds: string[] = [];
	for (let offset = 0; offset < messages.length; offset += 2000) {
		const ids = messages.slice(offset, offset + 2000).map(({ id }) => id);
		const summaries = await db.$queryRaw<AttachmentSummary[]>(Prisma.sql`
			SELECT grouped."messageId", count(*)::int AS count,
				(array_agg(file.id ORDER BY file.created, file.id))[1:5] AS "previewIds"
			FROM (
				SELECT a."messageId", array_agg(a.id) AS ids,
					array_agg(a."contentId") AS cids, array_agg(a."createdAt") AS created
				FROM "emailAttachment" a
				WHERE a."messageId" = ANY(${ids}::text[])
				GROUP BY a."messageId"
			) grouped
			JOIN "emailMessage" m ON m.id = grouped."messageId"
			CROSS JOIN LATERAL (
				SELECT CASE
					WHEN array_remove(grouped.cids, NULL) <> '{}'
					THEN lower(m."bodyHtml" COLLATE "C")
				END AS html
				OFFSET 0
			) body
			CROSS JOIN LATERAL unnest(grouped.ids, grouped.cids, grouped.created) AS file(id, cid, created)
			WHERE file.cid IS NULL
				OR body.html IS NULL
				OR strpos(
					body.html,
					lower(('cid:' || btrim(file.cid, '<> ')) COLLATE "C")
				) = 0
			GROUP BY grouped."messageId"
		`);
		for (const row of summaries) {
			messageCounts.set(row.messageId, row.count);
			if (displayed.has(row.messageId)) previewIds.push(...row.previewIds);
		}
	}
	for (const { id, threadId } of messages) {
		threadCounts.set(
			threadId,
			(threadCounts.get(threadId) ?? 0) + (messageCounts.get(id) ?? 0),
		);
	}
	const previews = new Map<string, Preview[]>();
	if (previewIds.length) {
		const files = await db.emailAttachment.findMany({
			where: { id: { in: previewIds }, messageId: { in: [...displayed] } },
			select: { id: true, messageId: true, filename: true, size: true },
			orderBy: [{ createdAt: "asc" }, { id: "asc" }],
		});
		for (const { messageId, ...file } of files) {
			const group = previews.get(messageId) ?? [];
			group.push(file);
			previews.set(messageId, group);
		}
	}
	return { messageCounts, threadCounts, previews };
}

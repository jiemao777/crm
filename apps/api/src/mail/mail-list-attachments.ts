import { type Db, Prisma } from "@crm/db";

type FileGroup = {
	messageId: string;
	total: number;
	previewIds: string[];
};

const batchSize = 2000;

export async function mailListAttachments(
	db: Db,
	visible: Prisma.EmailMessageWhereInput,
	pageMessageIds: string[],
	aggregateThreadIds?: string[],
) {
	const messages = aggregateThreadIds
		? await db.emailMessage.findMany({
				where: {
					AND: [visible],
					threadId: { in: aggregateThreadIds },
					attachments: { some: {} },
				},
				select: { id: true, threadId: true },
			})
		: [];
	const messageIds = aggregateThreadIds
		? messages.map((message) => message.id)
		: pageMessageIds;
	const byMessage = new Map<string, FileGroup>();
	for (let start = 0; start < messageIds.length; start += batchSize) {
		const groups = await db.$queryRaw<FileGroup[]>(Prisma.sql`
			SELECT a."messageId", count(*)::int AS total,
				(array_agg(a.id ORDER BY a."createdAt", a.id))[1:5] AS "previewIds"
			FROM "emailAttachment" a
			JOIN "emailMessage" m ON m.id = a."messageId"
			WHERE a."messageId" = ANY(${messageIds.slice(start, start + batchSize)}::text[])
				AND (
					a."contentId" IS NULL
					OR m."bodyHtml" IS NULL
					OR strpos(
						lower(m."bodyHtml"),
						lower('cid:' || btrim(a."contentId", '<> '))
					) = 0
				)
			GROUP BY a."messageId"
		`);
		for (const group of groups) byMessage.set(group.messageId, group);
	}
	const previewIds = pageMessageIds.flatMap(
		(id) => byMessage.get(id)?.previewIds ?? [],
	);
	const previews = previewIds.length
		? await db.emailAttachment.findMany({
				where: {
					id: { in: previewIds },
					messageId: { in: pageMessageIds },
					message: { is: visible },
				},
				select: { id: true, messageId: true, filename: true, size: true },
			})
		: [];
	const byId = new Map(previews.map((file) => [file.id, file]));
	const byThread = new Map<string, number>();
	for (const { threadId, id } of messages) {
		byThread.set(
			threadId,
			(byThread.get(threadId) ?? 0) + (byMessage.get(id)?.total ?? 0),
		);
	}
	return {
		messageCount: (id: string) => byMessage.get(id)?.total ?? 0,
		threadCount: (id: string) => byThread.get(id) ?? 0,
		preview: (messageId: string) =>
			(byMessage.get(messageId)?.previewIds ?? []).flatMap((id) => {
				const file = byId.get(id);
				return file?.messageId === messageId
					? [{ id, filename: file.filename, size: file.size }]
					: [];
			}),
	};
}

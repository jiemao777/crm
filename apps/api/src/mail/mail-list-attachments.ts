import { type Db, Prisma } from "@crm/db";

type FileGroup = {
	messageId: string;
	total: number;
	previewIds: string[];
};

const maxBatchSize = 2000;

function fileBatch(db: Db, messageIds: string[]) {
	return db.$queryRaw<FileGroup[]>(Prisma.sql`
		SELECT grouped."messageId", count(*)::int AS total,
			(array_agg(file.id ORDER BY file.created, file.id))[1:5] AS "previewIds"
		FROM (
			SELECT a."messageId", array_agg(a.id) AS ids,
				array_agg(a."contentId") AS cids, array_agg(a."createdAt") AS created
			FROM "emailAttachment" a
			WHERE a."messageId" = ANY(${messageIds}::text[])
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
}

async function fileGroups(db: Db, messageIds: string[]) {
	const byMessage = new Map<string, FileGroup>();
	for (let start = 0; start < messageIds.length; start += 2 * maxBatchSize) {
		const end = Math.min(start + 2 * maxBatchSize, messageIds.length);
		const middle = start + Math.ceil((end - start) / 2);
		const batches =
			end - start <= maxBatchSize
				? [messageIds.slice(start, end)]
				: [messageIds.slice(start, middle), messageIds.slice(middle, end)];
		const results = await Promise.all(batches.map((ids) => fileBatch(db, ids)));
		for (const groups of results) {
			for (const group of groups) byMessage.set(group.messageId, group);
		}
	}
	return byMessage;
}

export async function threadAttachmentGroups(
	db: Db,
	visible: Prisma.EmailMessageWhereInput,
	threadIds: string[],
) {
	const messages = await db.emailMessage.findMany({
		where: {
			AND: [visible],
			threadId: { in: threadIds },
			attachments: { some: {} },
		},
		select: { id: true, threadId: true },
	});
	const byMessage = await fileGroups(
		db,
		messages.map(({ id }) => id),
	);
	const byThread = new Map<string, number>();
	for (const { threadId, id } of messages) {
		byThread.set(
			threadId,
			(byThread.get(threadId) ?? 0) + (byMessage.get(id)?.total ?? 0),
		);
	}
	return { byMessage, byThread };
}

export async function mailListAttachments(
	db: Db,
	visible: Prisma.EmailMessageWhereInput,
	pageMessageIds: string[],
	threads?: Awaited<ReturnType<typeof threadAttachmentGroups>>,
) {
	const byMessage =
		threads?.byMessage ?? (await fileGroups(db, pageMessageIds));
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
	return {
		messageCount: (id: string) => byMessage.get(id)?.total ?? 0,
		threadCount: (id: string) => threads?.byThread.get(id) ?? 0,
		preview: (messageId: string) =>
			(byMessage.get(messageId)?.previewIds ?? []).flatMap((id) => {
				const file = byId.get(id);
				return file?.messageId === messageId
					? [{ id, filename: file.filename, size: file.size }]
					: [];
			}),
	};
}

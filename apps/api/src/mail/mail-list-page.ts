import type { Db, Prisma } from "@crm/db";
import { BadRequestException } from "@nestjs/common";
import type { MailListInput, mailListSelection } from "./mail-list";

type Selection = Awaited<ReturnType<typeof mailListSelection>>;
type PageEntry = {
	threadId: string;
	rowKey: string;
	firstMessageAt: Date;
	lastMessageAt: Date;
	messageCount: number;
};

function parseCursor(cursor: string | undefined) {
	if (!cursor) return;
	const separator = cursor.lastIndexOf("|");
	const date = new Date(cursor.slice(0, separator));
	const id = cursor.slice(separator + 1);
	if (separator < 1 || !id || !Number.isFinite(date.getTime()))
		throw new BadRequestException("Invalid mail cursor.");
	return { date, id };
}

async function firstThreadIds(
	db: Db,
	where: Prisma.EmailMessageWhereInput,
	take: number,
) {
	const ids = new Set<string>();
	let batchSize = take * 2;
	for (let attempt = 0; attempt < 3; attempt++) {
		const candidates = await db.emailMessage.findMany({
			where: { ...where, threadId: { notIn: [...ids] } },
			select: { threadId: true },
			orderBy: [{ sentAt: "desc" }, { threadId: "desc" }, { id: "desc" }],
			take: batchSize,
		});
		for (const candidate of candidates) ids.add(candidate.threadId);
		if (ids.size >= take || candidates.length < batchSize)
			return [...ids].slice(0, take);
		batchSize = Math.min(2048, batchSize * 4);
	}
}

export async function mailListPage(
	db: Db,
	input: MailListInput,
	{
		limit,
		visible,
		messageFilters,
		threadFilters,
		threadFields,
		requiresMatchingMessage,
	}: Selection,
) {
	const aggregate = input.aggregate !== false;
	const cursor = parseCursor(input.cursor);
	const where: Prisma.EmailMessageWhereInput = {
		AND: aggregate ? visible.AND : messageFilters,
		thread: aggregate && requiresMatchingMessage ? threadFilters : threadFields,
	};
	const take = limit + 1;
	const load = async (page: number): Promise<PageEntry[]> => {
		const skip = (page - 1) * limit;
		if (!aggregate) {
			const messages = await db.emailMessage.findMany({
				where: {
					...where,
					...(cursor
						? {
								OR: [
									{ sentAt: { lt: cursor.date } },
									{ sentAt: cursor.date, id: { lt: cursor.id } },
								],
							}
						: {}),
				},
				select: { id: true, threadId: true, sentAt: true },
				orderBy: [{ sentAt: "desc" }, { id: "desc" }],
				skip,
				take,
			});
			return messages.map(({ id, threadId, sentAt }) => ({
				threadId,
				rowKey: id,
				firstMessageAt: sentAt,
				lastMessageAt: sentAt,
				messageCount: 1,
			}));
		}
		const ids =
			!cursor && page === 1 ? await firstThreadIds(db, where, take) : undefined;
		if (ids?.length === 0) return [];
		const groups = await db.emailMessage.groupBy({
			by: ["threadId"],
			where: { ...where, ...(ids ? { threadId: { in: ids } } : {}) },
			_max: { sentAt: true },
			_min: { sentAt: true },
			_count: { _all: true },
			having: cursor
				? {
						OR: [
							{ sentAt: { _max: { lt: cursor.date } } },
							{
								sentAt: { _max: { equals: cursor.date } },
								threadId: { lt: cursor.id },
							},
						],
					}
				: undefined,
			orderBy: [{ _max: { sentAt: "desc" } }, { threadId: "desc" }],
			skip,
			take,
		});
		return groups.flatMap(({ threadId, _min, _max, _count }) =>
			_min.sentAt && _max.sentAt
				? [
						{
							threadId,
							rowKey: threadId,
							firstMessageAt: _min.sentAt,
							lastMessageAt: _max.sentAt,
							messageCount: _count._all,
						},
					]
				: [],
		);
	};
	const requested = input.page ?? 1;
	const [total, initial] = await Promise.all([
		!input.page
			? null
			: aggregate
				? db.emailThread.count({ where: threadFilters })
				: db.emailMessage.count({ where }),
		load(requested),
	]);
	const pages = total === null ? null : Math.max(1, Math.ceil(total / limit));
	const page = Math.min(requested, pages ?? 1);
	const entries =
		page === requested || total === 0 ? initial : await load(page);
	const last = entries[limit - 1];
	const nextCursor =
		entries.length > limit && last
			? `${last.lastMessageAt.toISOString()}|${last.rowKey}`
			: null;
	return { entries: entries.slice(0, limit), total, pages, page, nextCursor };
}

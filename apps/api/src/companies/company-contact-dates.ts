import { ActivityType, type Db, type Prisma } from "@crm/db";
import {
	readableMailActivities,
	readableMailMessages,
} from "@crm/db/mail-access";

export async function companyContactDates(
	db: Db,
	companyIds: string[],
	userId?: string,
	now = new Date(),
	activityBoundary: Prisma.ActivityWhereInput = {},
	mailAllowed = true,
	activityAllowed = true,
	mailBoundary: Prisma.EmailMessageWhereInput = {},
) {
	if (companyIds.length === 0) return new Map<string, string>();
	const base: Prisma.ActivityWhereInput = {
		companyId: { in: companyIds },
		emailThreadId: null,
		type: {
			in: [
				ActivityType.CALL,
				...(mailAllowed ? [ActivityType.EMAIL] : []),
				ActivityType.MEETING,
			],
		},
		AND: [
			readableMailActivities(userId),
			...(Object.keys(activityBoundary).length ? [activityBoundary] : []),
		],
	};
	const [dated, undated, mail] = await Promise.all([
		activityAllowed
			? db.activity.groupBy({
					by: ["companyId"],
					where: { ...base, occurredAt: { lte: now } },
					_max: { occurredAt: true },
				})
			: Promise.resolve([]),
		activityAllowed
			? db.activity.groupBy({
					by: ["companyId"],
					where: { ...base, occurredAt: null, createdAt: { lte: now } },
					_max: { createdAt: true },
				})
			: Promise.resolve([]),
		mailAllowed
			? db.emailMessage.groupBy({
					by: ["threadId"],
					where: {
						AND: [
							readableMailMessages(userId),
							...(Object.keys(mailBoundary).length ? [mailBoundary] : []),
						],
						thread: { companyId: { in: companyIds } },
						sentAt: { lte: now },
						deletedAt: null,
					},
					_max: { sentAt: true },
				})
			: Promise.resolve([]),
	]);
	const dates = new Map<string, string>();
	for (const row of dated) {
		if (row.companyId && row._max.occurredAt)
			dates.set(row.companyId, row._max.occurredAt.toISOString());
	}
	for (const row of undated) {
		if (!row.companyId || !row._max.createdAt) continue;
		const current = dates.get(row.companyId);
		if (!current || row._max.createdAt.getTime() > new Date(current).getTime())
			dates.set(row.companyId, row._max.createdAt.toISOString());
	}
	const threads = mail.length
		? await db.emailThread.findMany({
				where: {
					id: { in: mail.map((row) => row.threadId) },
					companyId: { in: companyIds },
				},
				select: { id: true, companyId: true },
			})
		: [];
	const companies = new Map(threads.map((row) => [row.id, row.companyId]));
	for (const message of mail) {
		const companyId = companies.get(message.threadId);
		if (!companyId || !message._max.sentAt) continue;
		const current = dates.get(companyId);
		if (!current || message._max.sentAt.getTime() > new Date(current).getTime())
			dates.set(companyId, message._max.sentAt.toISOString());
	}
	return dates;
}

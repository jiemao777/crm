import type { Db } from "@crm/db";

export function unreadInboxMessages(db: Db, userId: string): Promise<number> {
	return db.emailMessage.count({
		where: {
			deletedAt: null,
			direction: "INBOUND",
			syncs: { some: { userId, inbox: true } },
			AND: [
				{
					OR: [
						{ isRead: false, personalStates: { none: { userId } } },
						{ personalStates: { some: { userId, isRead: false } } },
					],
				},
				{
					personalStates: {
						none: {
							userId,
							OR: [
								{ notificationsMuted: true },
								{ archivedAt: { not: null } },
								{ deletedAt: { not: null } },
								{ folderId: { not: null } },
							],
						},
					},
				},
			],
		},
	});
}

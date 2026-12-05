import type { Prisma } from "@crm/db";
import { ForbiddenException } from "@nestjs/common";

export async function assertDistributedSender(
	db: Prisma.TransactionClient,
	userId: string,
	messageId: string | null | undefined,
	senderOwnerId: string | null | undefined,
) {
	if (!messageId || !senderOwnerId || senderOwnerId === userId) return;
	const message = await db.emailMessage.findFirst({
		where: { id: messageId },
		select: {
			syncedByUserId: true,
			syncs: {
				where: { userId, providerDeletedAt: null },
				select: { source: true },
			},
		},
	});
	if (
		message &&
		message.syncedByUserId !== userId &&
		message.syncs.some((sync) => sync.source === "crm-distribution") &&
		!message.syncs.some((sync) => sync.source !== "crm-distribution")
	)
		throw new ForbiddenException("分发邮件请使用本人邮箱回复或转发。");
}

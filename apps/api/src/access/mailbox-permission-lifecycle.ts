import type { Db, Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { currentAccess, withAccess } from "./access-context";

type MailboxPermissions = {
	canRead: boolean;
	canSend: boolean;
	canDownload: boolean;
};

type MailboxPermissionChange = {
	actorId: string;
	ownerId: string;
	recipientId: string;
	action: "mailbox.grant" | "mailbox.share" | "mailbox.revoke";
	accountId?: string;
};

export async function changeMailboxPermissions<T>(
	database: Db,
	change: MailboxPermissionChange,
	mutate: (tx: Prisma.TransactionClient) => Promise<{
		result: T;
		before?: MailboxPermissions | null;
		after: MailboxPermissions;
	}>,
) {
	return database.$transaction(async (tx) => {
		await tx.accessPolicy.createMany({
			data: [{ id: WORKSPACE_ID }],
			skipDuplicates: true,
		});
		await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id = ${WORKSPACE_ID} FOR UPDATE`;
		const { result, before, after } = await mutate(tx);
		await cancelPendingMailboxTasks(tx, change.recipientId);
		await tx.accessPolicy.updateMany({
			where: { id: WORKSPACE_ID },
			data: { version: { increment: 1 } },
		});
		await tx.accessAudit.create({
			data: {
				actorId: change.actorId,
				action: change.action,
				targetId: `${change.accountId ?? change.ownerId}:${change.recipientId}`,
				before: before
					? {
							canRead: before.canRead,
							canSend: before.canSend,
							canDownload: before.canDownload,
						}
					: undefined,
				after: {
					canRead: after.canRead,
					canSend: after.canSend,
					canDownload: after.canDownload,
				},
			},
		});
		return result;
	});
}

function cancelPendingMailboxTasks(
	tx: Prisma.TransactionClient,
	recipientId: string,
) {
	const cancel = () =>
		tx.agentTask.updateMany({
			where: { userId: recipientId, finishedAt: null },
			data: {
				finishedAt: new Date(),
				outcome: "Cancelled: mailbox permissions changed.",
			},
		});
	const context = currentAccess();
	return context
		? withAccess(
				{
					...context,
					writeScopes: {
						...context.writeScopes,
						AgentTask: { userId: recipientId },
					},
				},
				cancel,
			)
		: cancel();
}

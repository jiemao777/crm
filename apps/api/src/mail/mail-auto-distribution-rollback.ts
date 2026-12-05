import { type Db, Prisma } from "@crm/db";
import { AccessService } from "../access/access.service";

type Ledger = {
	eventId: string;
	generation: number;
	sourceCopyId: string;
	companyId: string;
	threadId: string;
	receiptId: string;
	copyId: string;
	auditId: string;
	messageId: string;
	recipientId: string;
	personalStateCreated: boolean;
	stateUpdatedAt: string;
};

export async function rollbackAutomaticDistribution(
	db: Db,
	actorId: string,
	eventId: string,
	apply = false,
) {
	await new AccessService(db).assert(actorId, "mail", "share");
	return db.$transaction(
		async (tx) => {
			await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id='workspace' FOR UPDATE`;
			await new AccessService(tx as Db).assert(actorId, "mail", "share");
			const [config] = await tx.$queryRaw<
				Array<{ enabled: boolean }>
			>`SELECT enabled FROM "mailAutoDistributionConfig" WHERE id='workspace' FOR UPDATE`;
			if (!config || config.enabled) return { status: "disable_first" };
			const [event] = await tx.$queryRaw<
				Array<{
					status: string;
					actorId: string;
					sourceAccountId: string;
					receiptId: string | null;
					copyId: string | null;
					auditId: string | null;
					generation: number;
				}>
			>`SELECT status,"actorId","sourceAccountId","receiptId","copyId","auditId",generation FROM "mailAutoDistributionEvent" WHERE id=${eventId} FOR UPDATE`;
			if (!event || event.actorId !== actorId) return { status: "not_found" };
			if (event.status === "REVERTED") return { status: "already_reverted" };
			if (
				event.status !== "DONE" ||
				!event.receiptId ||
				!event.copyId ||
				!event.auditId
			)
				return { status: "conflict" };
			const [row] = await tx.$queryRaw<
				Array<{ after: Ledger }>
			>`SELECT "after" FROM "accessAudit" WHERE action='mail.distribute.automatic' AND "actorId"=${actorId} AND "targetId"=${event.receiptId} AND "after"->>'eventId'=${eventId} FOR UPDATE`;
			const l = row?.after;
			if (
				!l ||
				l.eventId !== eventId ||
				l.generation !== event.generation ||
				l.receiptId !== event.receiptId ||
				l.copyId !== event.copyId ||
				l.auditId !== event.auditId ||
				!l.personalStateCreated ||
				!Number.isFinite(Date.parse(l.stateUpdatedAt))
			)
				return { status: "ledger_missing" };
			await tx.$queryRaw`SELECT id FROM "emailMessage" WHERE id=${l.messageId} FOR UPDATE`;
			await tx.$queryRaw`SELECT id FROM "mailDistribution" WHERE id=${l.receiptId} FOR UPDATE`;
			await tx.$queryRaw`SELECT id FROM "emailMessageSync" WHERE id=${l.copyId} FOR UPDATE`;
			await tx.$queryRaw`SELECT "userId" FROM "mailPersonalState" WHERE "userId"=${l.recipientId} AND "messageId"=${l.messageId} FOR UPDATE`;
			const [check] = await tx.$queryRaw<Array<{ ok: boolean }>>`
   SELECT EXISTS(SELECT 1 FROM "mailDistribution" d JOIN "emailMessageSync" s ON s.id=${l.copyId} JOIN "mailPersonalState" p ON p."userId"=${l.recipientId} AND p."messageId"=${l.messageId} JOIN "emailMessage" m ON m.id=${l.messageId}
   WHERE d.id=${l.receiptId} AND d."actorId"=${actorId} AND d."recipientId"=${l.recipientId} AND d."messageId"=${l.messageId} AND d."mailboxId" IS NULL
   AND s."messageId"=m.id AND s."userId"=${l.recipientId} AND s.source='crm-distribution' AND s.inbox=true AND s.direction='INBOUND' AND s."providerSent"=false AND s."mailboxAccountId" IS NULL AND s."folderId" IS NULL AND s."mailboxAddress" IS NULL AND s."providerMessageId" IS NULL AND s."providerDeletedAt" IS NULL AND s."providerMissingAt" IS NULL
   AND p."updatedAt"=${new Date(l.stateUpdatedAt)} AND p."isRead"=false AND p.starred=false AND p.pinned=false AND p."deletedAt" IS NULL AND p."archivedAt" IS NULL AND p."folderId" IS NULL AND p."notificationsMuted"=false
   AND EXISTS(SELECT 1 FROM "accessAudit" a WHERE a.id=${l.auditId} AND a.action='mail.distribute' AND a."actorId"=${actorId} AND a."targetId"=m.id)
   AND EXISTS(SELECT 1 FROM "emailMessageSync" original WHERE original.id=${l.sourceCopyId} AND original."messageId"=m.id AND original."userId"=${actorId} AND original."mailboxAccountId"=${event.sourceAccountId} AND original."providerDeletedAt" IS NULL)
   AND NOT EXISTS(SELECT 1 FROM "emailMessageSync" other WHERE other."messageId"=m.id AND other."userId"=${l.recipientId} AND other.id<>s.id)
   AND NOT EXISTS(SELECT 1 FROM "emailMessageSyncLabel" x WHERE x."syncId"=s.id)
   AND NOT EXISTS(SELECT 1 FROM "customerMailReplyTask" x WHERE x."sourceSyncId"=s.id)
   AND NOT EXISTS(SELECT 1 FROM "customerMailReplyEvent" x WHERE x."sourceSyncId"=s.id)
   AND NOT EXISTS(SELECT 1 FROM "mailLabelMessage" x WHERE x."userId"=${l.recipientId} AND x."messageId"=m.id)
   AND NOT EXISTS(SELECT 1 FROM "emailDraft" x WHERE x."userId"=${l.recipientId} AND (x."originMessageId"=m.id OR x."threadId"=m."threadId"))
   AND NOT EXISTS(SELECT 1 FROM "mailWork" x WHERE x."ownerId"=${l.recipientId} AND x."threadId"=m."threadId")
   AND NOT EXISTS(SELECT 1 FROM "mailReadReceipt" x WHERE x."userId"=${l.recipientId} AND x."messageId"=m.id)) AS ok`;
			if (!check?.ok) return { status: "conflict" };
			if (!apply) return { status: "eligible" };
			await tx.$executeRaw`DELETE FROM "mailPersonalState" WHERE "userId"=${l.recipientId} AND "messageId"=${l.messageId}`;
			await tx.$executeRaw`DELETE FROM "emailMessageSync" WHERE id=${l.copyId}`;
			await tx.$executeRaw`DELETE FROM "mailDistribution" WHERE id=${l.receiptId}`;
			await tx.accessAudit.create({
				data: {
					actorId,
					action: "mail.distribute.automatic.rollback",
					targetId: l.receiptId,
					after: {
						eventId,
						messageId: l.messageId,
						recipientId: l.recipientId,
						copyId: l.copyId,
					} as Prisma.InputJsonValue,
				},
			});
			await tx.mailAutoDistributionEvent.update({
				where: { id: eventId },
				data: { status: "REVERTED", reason: "manual_rollback" },
			});
			return { status: "reverted" };
		},
		{ isolationLevel: "Serializable", timeout: 30000 },
	);
}

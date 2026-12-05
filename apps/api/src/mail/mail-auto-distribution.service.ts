import { type Db, Prisma } from "@crm/db";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { recordOwnerMailGrant } from "./mail-owner-transfer.service";
import { MailSharingService } from "./mail-sharing.service";

class EventSkipped extends Error {}
class EventFinished extends Error {}

type Event = {
	id: string;
	generation: number;
	actorId: string;
	sourceAccountId: string;
	sourceCopyId: string;
	threadId: string;
	messageId: string;
	companyId: string | null;
	recipientId: string | null;
};

export class MailAutoDistributionService {
	constructor(
		private readonly db: Db,
		private readonly sharing: MailSharingService,
	) {}

	async processOne(id: string) {
		const event = (await this.db.mailAutoDistributionEvent.findUnique({
			where: { id },
		})) as Event | null;
		if (!event) return "missing";
		const config = await this.db.mailAutoDistributionConfig.findUnique({
			where: { id: "workspace" },
		});
		if (!config?.enabled || config.generation !== event.generation)
			return "disabled";
		const context = await new AccessService(this.db).requestContext(
			event.actorId,
			"mailSharing.grantMessage",
			true,
		);
		try {
			if (
				!event.recipientId ||
				!event.companyId ||
				event.actorId === event.recipientId
			)
				throw new EventSkipped("no_recipient");
			const distribute = () =>
				this.sharing.grantMessage(
					event.actorId,
					event.messageId,
					[{ userId: event.recipientId as string, mailboxId: null }],
					false,
					{
						before: async (tx) => {
							const [config] = await tx.$queryRaw<
								Array<{ enabled: boolean; generation: number }>
							>`SELECT enabled,generation FROM "mailAutoDistributionConfig" WHERE id='workspace' FOR SHARE`;
							if (!config?.enabled || config.generation !== event.generation)
								throw new EventFinished();
							await tx.$queryRaw`SELECT id FROM company WHERE id=${event.companyId} FOR UPDATE`;
							await tx.$queryRaw`SELECT id FROM "emailThread" WHERE id=${event.threadId} FOR UPDATE`;
							const rows = await tx.$queryRaw<
								Array<{ status: string }>
							>`SELECT status FROM "mailAutoDistributionEvent" WHERE id=${event.id} FOR UPDATE`;
							if (rows[0]?.status !== "PENDING") throw new EventFinished();
							await tx.$queryRaw`SELECT id FROM "emailMessage" WHERE id=${event.messageId} FOR UPDATE`;
							await tx.$queryRaw`SELECT id FROM "emailMessageSync" WHERE id=${event.sourceCopyId} FOR UPDATE`;
							const [check] = await tx.$queryRaw<Array<{ ok: boolean }>>`
      SELECT EXISTS (SELECT 1 FROM "mailAutoDistributionConfig" cfg JOIN company c ON c.id=${event.companyId} JOIN "emailThread" t ON t.id=${event.threadId} AND t."companyId"=c.id JOIN "emailMessage" m ON m.id=${event.messageId} AND m."threadId"=t.id JOIN "emailMessageSync" s ON s.id=${event.sourceCopyId} AND s."messageId"=m.id JOIN "mailboxAccount" a ON a.id=s."mailboxAccountId"
       WHERE cfg.id='workspace' AND cfg.enabled=true AND cfg.generation=${event.generation} AND cfg."actorId"=${event.actorId} AND cfg."sourceAccountId"=${event.sourceAccountId}
       AND c."poolState"='PRIVATE' AND c."ownerId"=${event.recipientId} AND NOT EXISTS(SELECT 1 FROM "customerRecycleEntry" r WHERE r."companyId"=c.id)
       AND m."deletedAt" IS NULL AND s."userId"=${event.actorId} AND s."providerDeletedAt" IS NULL AND a.id=${event.sourceAccountId} AND a."userId"=${event.actorId} AND a.enabled=true
       AND (SELECT count(*) FROM "emailMessageSync" q WHERE q."messageId"=m.id AND q."userId"=${event.actorId} AND q."mailboxAccountId"=a.id AND q."providerDeletedAt" IS NULL)=1
       AND NOT EXISTS(SELECT 1 FROM "emailMessageSync" q WHERE q."messageId"=m.id AND q."userId"=${event.recipientId})
       AND NOT EXISTS(SELECT 1 FROM "mailDistribution" d WHERE d."messageId"=m.id AND d."recipientId"=${event.recipientId})
       AND NOT EXISTS(SELECT 1 FROM "mailPersonalState" p WHERE p."messageId"=m.id AND p."userId"=${event.recipientId})
       AND NOT EXISTS(SELECT 1 FROM activity x WHERE x."emailThreadId"=t.id AND x."companyId" IS NOT NULL AND x."companyId"<>c.id)
       AND NOT EXISTS(SELECT 1 FROM contact x WHERE x.id=t."contactId" AND x."companyId" IS DISTINCT FROM c.id)) AS ok`;
							if (!check?.ok)
								throw new EventSkipped("eligibility_changed_or_conflict");
						},
						after: async (tx, created) => {
							await recordOwnerMailGrant(tx, {
								...created,
								companyId: event.companyId as string,
								sourceCopyId: event.sourceCopyId,
								origin: `automatic:${event.id}`,
							});
							if (!created.personalStateCreated)
								throw new EventSkipped("personal_state_exists");
							const [state] = await tx.$queryRaw<
								Array<{ updatedAt: Date }>
							>`SELECT "updatedAt" FROM "mailPersonalState" WHERE "userId"=${created.recipientId} AND "messageId"=${created.messageId}`;
							if (!state) throw new EventSkipped("personal_state_missing");
							await tx.accessAudit.create({
								data: {
									actorId: event.actorId,
									action: "mail.distribute.automatic",
									targetId: created.receiptId,
									after: {
										eventId: event.id,
										generation: event.generation,
										sourceCopyId: event.sourceCopyId,
										companyId: event.companyId,
										threadId: event.threadId,
										...created,
										stateUpdatedAt: state.updatedAt.toISOString(),
									} as Prisma.InputJsonValue,
								},
							});
							await tx.mailAutoDistributionEvent.update({
								where: { id: event.id },
								data: {
									status: "DONE",
									completedAt: new Date(),
									receiptId: created.receiptId,
									copyId: created.copyId,
									auditId: created.auditId,
									attempts: { increment: 1 },
								},
							});
						},
					},
				);
			if (context) await withAccess(context, distribute);
			else await distribute();
			return "done";
		} catch (error) {
			if (error instanceof EventFinished) return "finished";
			if (error instanceof EventSkipped) {
				await this.db.mailAutoDistributionEvent.updateMany({
					where: { id, status: "PENDING" },
					data: {
						status: "SKIPPED",
						reason: error.message,
						attempts: { increment: 1 },
						completedAt: new Date(),
					},
				});
				return "skipped";
			}
			const current = await this.db.mailAutoDistributionEvent.findUnique({
				where: { id },
				select: { status: true },
			});
			if (current?.status !== "PENDING") return "finished";
			return this.defer(id, "retryable_error");
		}
	}

	private async defer(id: string, reason: string) {
		await this.db.mailAutoDistributionEvent.updateMany({
			where: { id, status: "PENDING" },
			data: {
				reason,
				attempts: { increment: 1 },
				nextAttemptAt: new Date(Date.now() + 60000),
			},
		});
		return "deferred";
	}

	async processBatch(limit = 100) {
		if (!Number.isInteger(limit) || limit < 1 || limit > 500)
			throw Error("Invalid batch limit");
		const cfg = await this.db.mailAutoDistributionConfig.findUnique({
			where: { id: "workspace" },
		});
		if (!cfg?.enabled) return [];
		const rows = await this.db.mailAutoDistributionEvent.findMany({
			where: {
				generation: cfg.generation,
				status: "PENDING",
				nextAttemptAt: { lte: new Date() },
			},
			select: { id: true },
			orderBy: [{ createdAt: "asc" }, { id: "asc" }],
			take: limit,
		});
		const results = [];
		for (const row of rows)
			results.push({ id: row.id, status: await this.processOne(row.id) });
		return results;
	}
}

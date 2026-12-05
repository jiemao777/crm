import { randomUUID } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import { requireOwnedMailDatabase } from "./owned-mail-database";

type Snapshot = {
	company: unknown;
	copies: unknown[];
	receipts: unknown[];
	states: unknown[];
};
type Request = {
	id: string;
	companyId: string;
	oldOwner: string;
	newOwner: string;
	sourceOwner: string;
	retain?: boolean;
	fail?: "after-revoke" | "before-commit";
};

function stable(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
	if (value && typeof value === "object")
		return `{${Object.entries(value)
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([key, item]) => `${JSON.stringify(key)}:${stable(item)}`)
			.join(",")}}`;
	return JSON.stringify(value);
}

export class OwnerMailAtomicPrototype {
	constructor(private readonly db: Db) {
		requireOwnedMailDatabase();
		for (const key of [
			"MAIL_SENDING_ENABLED",
			"MAIL_SEND_QUEUE_ENABLED",
			"MAIL_AUTO_SYNC_ENABLED",
			"AGENT_BACKGROUND_TASKS_ENABLED",
		])
			if (process.env[key] !== "false") throw Error("Unsafe test environment");
	}

	async install() {
		await this.db
			.$executeRaw`CREATE TABLE IF NOT EXISTS "ownedTransferExperiment" (id text PRIMARY KEY, request jsonb NOT NULL, before jsonb NOT NULL, after jsonb NOT NULL, reverted boolean NOT NULL DEFAULT false)`;
	}

	private async snapshot(
		tx: Prisma.TransactionClient,
		r: Request,
	): Promise<Snapshot> {
		const [row] = await tx.$queryRaw<Snapshot[]>`
      SELECT (SELECT to_jsonb(c) FROM company c WHERE c.id=${r.companyId}) AS company,
      COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) FROM "emailMessageSync" s JOIN "emailMessage" m ON m.id=s."messageId" JOIN "emailThread" t ON t.id=m."threadId" WHERE t."companyId"=${r.companyId} AND s."userId" IN (${r.oldOwner},${r.newOwner})), '[]') AS copies,
      COALESCE((SELECT jsonb_agg(to_jsonb(d) ORDER BY d.id) FROM "mailDistribution" d JOIN "emailMessage" m ON m.id=d."messageId" JOIN "emailThread" t ON t.id=m."threadId" WHERE t."companyId"=${r.companyId} AND d."recipientId" IN (${r.oldOwner},${r.newOwner})), '[]') AS receipts,
      COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p."userId",p."messageId") FROM "mailPersonalState" p JOIN "emailMessage" m ON m.id=p."messageId" JOIN "emailThread" t ON t.id=m."threadId" WHERE t."companyId"=${r.companyId} AND p."userId" IN (${r.oldOwner},${r.newOwner})), '[]') AS states`;
		if (!row) throw Error("Snapshot missing");
		return row;
	}

	private async assertNoDependencies(tx: Prisma.TransactionClient, r: Request) {
		const [result] = await tx.$queryRaw<{ blocked: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM "emailDraft" d JOIN "emailThread" t ON t.id=d."threadId" WHERE t."companyId"=${r.companyId} AND d."userId" IN (${r.oldOwner},${r.newOwner}))
      OR EXISTS (SELECT 1 FROM "mailWork" w JOIN "emailThread" t ON t.id=w."threadId" WHERE t."companyId"=${r.companyId} AND w."ownerId" IN (${r.oldOwner},${r.newOwner}))
      OR EXISTS (SELECT 1 FROM "mailPersonalState" p JOIN "emailMessage" m ON m.id=p."messageId" JOIN "emailThread" t ON t.id=m."threadId" WHERE t."companyId"=${r.companyId} AND p."userId" IN (${r.oldOwner},${r.newOwner}) AND (p.starred OR p.pinned OR p."deletedAt" IS NOT NULL OR p."archivedAt" IS NOT NULL OR p."folderId" IS NOT NULL OR p."notificationsMuted"))
      OR EXISTS (SELECT 1 FROM "customerResourceShare" s WHERE s."companyId"=${r.companyId} AND s.kind='MAIL' AND s."recipientId"=${r.oldOwner}) AS blocked`;
		if (!result || result.blocked) throw Error("Dependency conflict");
		const [related] = await tx.$queryRaw<{ blocked: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM "emailMessage" m JOIN "emailThread" t ON t.id=m."threadId" WHERE t."companyId"=${r.companyId} AND (
        EXISTS (SELECT 1 FROM "emailDraft" d WHERE d."originMessageId"=m.id AND d."userId" IN (${r.oldOwner},${r.newOwner}))
        OR EXISTS (SELECT 1 FROM "mailLabelMessage" l WHERE l."messageId"=m.id AND l."userId" IN (${r.oldOwner},${r.newOwner}))
        OR EXISTS (SELECT 1 FROM "mailReadReceipt" l WHERE l."messageId"=m.id AND l."userId" IN (${r.oldOwner},${r.newOwner}))
        OR EXISTS (SELECT 1 FROM "emailMessageSync" s WHERE s."messageId"=m.id AND s."userId" IN (${r.oldOwner},${r.newOwner}) AND (
          EXISTS (SELECT 1 FROM "emailMessageSyncLabel" l WHERE l."syncId"=s.id)
          OR EXISTS (SELECT 1 FROM "customerMailReplyTask" l WHERE l."sourceSyncId"=s.id)
          OR EXISTS (SELECT 1 FROM "customerMailReplyEvent" l WHERE l."sourceSyncId"=s.id))))) AS blocked`;
		if (!related || related.blocked) throw Error("Dependency conflict");
	}

	async execute(r: Request, boundary?: () => Promise<void>) {
		return this.db.$transaction(
			async (tx) => {
				await tx.$queryRaw`SELECT id FROM company WHERE id=${r.companyId} FOR UPDATE`;
				const [saved] = await tx.$queryRaw<
					{ request: Request }[]
				>`SELECT request FROM "ownedTransferExperiment" WHERE id=${r.id}`;
				const canonical = { ...r, fail: undefined };
				if (saved) {
					if (
						stable(saved.request) !==
						stable(JSON.parse(JSON.stringify(canonical)))
					)
						throw Error("Request conflict");
					return "already-applied";
				}
				const c = await tx.company.findUniqueOrThrow({
					where: { id: r.companyId },
				});
				if (
					c.ownerId !== r.oldOwner ||
					c.poolState !== "PRIVATE" ||
					r.oldOwner === r.newOwner
				)
					throw Error("Owner changed");
				const [eligibility] = await tx.$queryRaw<{ blocked: boolean }[]>`
        SELECT EXISTS (SELECT 1 FROM "customerRecycleEntry" WHERE "companyId"=${r.companyId})
        OR EXISTS (SELECT 1 FROM "emailThread" t WHERE t."companyId"=${r.companyId} AND (
          EXISTS (SELECT 1 FROM activity a WHERE a."emailThreadId"=t.id AND a."companyId" IS NOT NULL AND a."companyId"<>t."companyId")
          OR EXISTS (SELECT 1 FROM contact c WHERE c.id=t."contactId" AND c."companyId" IS DISTINCT FROM t."companyId"))) AS blocked`;
				if (!eligibility || eligibility.blocked)
					throw Error("Association conflict");
				const target = await tx.user.findUniqueOrThrow({
					where: { id: r.newOwner },
				});
				if (target.disabledAt) throw Error("Disabled recipient");
				const before = await this.snapshot(tx, r);
				await this.assertNoDependencies(tx, r);
				const messages = await tx.emailMessage.findMany({
					where: {
						thread: { companyId: r.companyId },
						deletedAt: null,
						syncs: {
							some: {
								userId: r.sourceOwner,
								source: { not: "crm-distribution" },
								providerDeletedAt: null,
							},
						},
					},
					orderBy: { id: "asc" },
				});
				const historicalCopies = await tx.emailMessageSync.count({
					where: {
						userId: r.oldOwner,
						source: "crm-distribution",
						message: { thread: { companyId: r.companyId } },
					},
				});
				if (!r.retain && historicalCopies !== messages.length)
					throw Error("Source coverage conflict");
				if (!r.retain) {
					for (const m of messages) {
						const receipt = await tx.mailDistribution.findUnique({
							where: {
								messageId_recipientId: {
									messageId: m.id,
									recipientId: r.oldOwner,
								},
							},
						});
						if (!receipt || receipt.actorId !== r.sourceOwner)
							throw Error("Provenance conflict");
						await tx.emailMessageSync.deleteMany({
							where: {
								messageId: m.id,
								userId: r.oldOwner,
								source: "crm-distribution",
							},
						});
						await tx.mailDistribution.delete({ where: { id: receipt.id } });
					}
				}
				if (r.fail === "after-revoke") throw Error("Injected interruption");
				if (boundary) await boundary();
				for (const m of messages) {
					const existing = await tx.emailMessageSync.count({
						where: { messageId: m.id, userId: r.newOwner },
					});
					if (existing) continue;
					await tx.mailDistribution.create({
						data: {
							id: randomUUID(),
							actorId: r.sourceOwner,
							recipientId: r.newOwner,
							messageId: m.id,
						},
					});
					await tx.emailMessageSync.create({
						data: {
							id: randomUUID(),
							userId: r.newOwner,
							messageId: m.id,
							source: "crm-distribution",
							inbox: true,
							direction: "INBOUND",
							providerSent: false,
						},
					});
					await tx.mailPersonalState.createMany({
						data: [
							{
								userId: r.newOwner,
								messageId: m.id,
								isRead: true,
								starred: false,
							},
						],
						skipDuplicates: true,
					});
				}
				await tx.company.update({
					where: { id: r.companyId },
					data: { ownerId: r.newOwner },
				});
				const after = await this.snapshot(tx, r);
				await tx.$executeRaw`INSERT INTO "ownedTransferExperiment" (id,request,before,after) VALUES (${r.id},${JSON.stringify(canonical)}::jsonb,${JSON.stringify(before)}::jsonb,${JSON.stringify(after)}::jsonb)`;
				if (r.fail === "before-commit") throw Error("Injected interruption");
				return "applied";
			},
			{ isolationLevel: "Serializable", timeout: 30000 },
		);
	}

	async rollback(id: string) {
		return this.db.$transaction(
			async (tx) => {
				const [job] = await tx.$queryRaw<
					{
						request: Request;
						before: Snapshot;
						after: Snapshot;
						reverted: boolean;
					}[]
				>`SELECT * FROM "ownedTransferExperiment" WHERE id=${id} FOR UPDATE`;
				if (!job) throw Error("Missing ledger");
				if (job.reverted) return "already-reverted";
				await tx.$queryRaw`SELECT id FROM company WHERE id=${job.request.companyId} FOR UPDATE`;
				await this.assertNoDependencies(tx, job.request);
				const current = await this.snapshot(tx, job.request);
				if (stable(current) !== stable(job.after))
					throw Error("Rollback conflict");
				for (const [key, table, identity] of [
					["copies", "emailMessageSync", "id"],
					["receipts", "mailDistribution", "id"],
					["states", "mailPersonalState", "pair"],
				] as const) {
					const rows = job.before[key];
					const currentRows = job.after[key];
					const identityOf = (value: unknown) => {
						const v = value as Record<string, string>;
						return identity === "pair" ? `${v.userId}:${v.messageId}` : v.id;
					};
					for (const value of currentRows) {
						if (rows.some((row) => identityOf(row) === identityOf(value)))
							continue;
						const v = value as Record<string, string>;
						if (identity === "pair")
							await tx.$executeRaw`DELETE FROM "mailPersonalState" WHERE "userId"=${v.userId} AND "messageId"=${v.messageId}`;
						else
							await tx.$executeRaw(
								Prisma.sql`DELETE FROM ${Prisma.raw(`"${table}"`)} WHERE id=${v.id}`,
							);
					}
					for (const value of rows) {
						if (
							currentRows.some((row) => identityOf(row) === identityOf(value))
						)
							continue;
						await tx.$executeRaw(
							Prisma.sql`INSERT INTO ${Prisma.raw(`"${table}"`)} SELECT * FROM jsonb_populate_record(NULL::${Prisma.raw(`"${table}"`)},${JSON.stringify(value)}::jsonb)`,
						);
					}
				}
				const beforeCompany = job.before.company as {
					ownerId: string;
					updatedAt: string;
				};
				await tx.$executeRaw`UPDATE company SET "ownerId"=${beforeCompany.ownerId},"updatedAt"=${new Date(beforeCompany.updatedAt)} WHERE id=${job.request.companyId}`;
				await tx.$executeRaw`UPDATE "ownedTransferExperiment" SET reverted=true WHERE id=${id}`;
				return "reverted";
			},
			{ isolationLevel: "Serializable", timeout: 30000 },
		);
	}
}

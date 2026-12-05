import { createHash } from "node:crypto";
import type { Db, Prisma } from "@crm/db";
import { BadRequestException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { distributePilotItem, type PilotItem } from "./mail-distribution-pilot";
import type { MailSharingService } from "./mail-sharing.service";

export function pilotPlanHash(items: PilotItem[]) {
	return createHash("sha256").update(JSON.stringify(items)).digest("hex");
}

export function pilotItemsFromPreview(
	preview: string,
	approvedPreviewHash: string,
	expected: {
		batchId: string;
		actorId: string;
		recipientId: string;
		sourceAccountId: string;
	},
) {
	if (
		createHash("sha256").update(preview).digest("hex") !== approvedPreviewHash
	)
		throw new BadRequestException("预览文件哈希不一致。");
	const value = JSON.parse(preview) as {
		identities?: Array<{ id: string }>;
		sourceMailbox?: { id: string; userId: string };
		eligibleCount?: number;
		eligible?: Array<{
			companyId: string;
			threadId: string;
			messageId: string;
			sourceCopyIds: string[];
			reasons: string[];
		}>;
	};
	if (
		value.sourceMailbox?.id !== expected.sourceAccountId ||
		value.sourceMailbox.userId !== expected.actorId ||
		!value.identities?.some(
			(identity) => identity.id === expected.recipientId,
		) ||
		!Array.isArray(value.eligible) ||
		value.eligibleCount !== value.eligible.length
	)
		throw new BadRequestException("预览身份或数量不一致。");
	return value.eligible.map((row) => {
		if (
			!row.companyId ||
			!row.threadId ||
			!row.messageId ||
			row.sourceCopyIds?.length !== 1 ||
			row.reasons?.length !== 0
		)
			throw new BadRequestException("预览包含不合格条目。");
		const sourceCopyId = row.sourceCopyIds[0];
		if (!sourceCopyId) throw new BadRequestException("预览缺少来源副本。");
		return {
			...expected,
			companyId: row.companyId,
			threadId: row.threadId,
			messageId: row.messageId,
			sourceCopyId,
		};
	});
}

export async function runPilotBatch(
	db: Db,
	service: MailSharingService,
	items: PilotItem[],
	approvedHash: string,
	limit = items.length,
) {
	if (
		!items.length ||
		!Number.isInteger(limit) ||
		limit < 0 ||
		limit > items.length ||
		pilotPlanHash(items) !== approvedHash ||
		new Set(items.map((i) => i.messageId)).size !== items.length ||
		items.some(
			(i) =>
				i.batchId !== items[0]?.batchId ||
				i.actorId !== items[0]?.actorId ||
				i.recipientId !== items[0]?.recipientId ||
				i.sourceAccountId !== items[0]?.sourceAccountId,
		)
	)
		throw new BadRequestException("批次清单或哈希不一致。");
	const first = items[0];
	if (!first) throw new BadRequestException("批次清单为空。");
	await new AccessService(db).assert(first.actorId, "mail", "share");
	const results: Array<{ messageId: string; status: string }> = [];
	for (const item of items.slice(0, limit)) {
		const ledger = await db.$queryRaw<
			Array<{ after: Record<string, unknown> }>
		>`SELECT "after" FROM "accessAudit" WHERE action='mail.distribute.pilot' AND "actorId"=${item.actorId} AND "after"->>'batchId'=${item.batchId} AND "after"->>'messageId'=${item.messageId}`;
		if (ledger.length) {
			const match =
				ledger.length === 1 &&
				ledger[0]?.after?.planHash === approvedHash &&
				Object.entries(item).every(
					([key, value]) => ledger[0]?.after?.[key] === value,
				);
			const rolledBack = match
				? await db.$queryRaw<
						Array<{ id: string }>
					>`SELECT id FROM "accessAudit" WHERE action='mail.distribute.pilot.rollback' AND "targetId"=${String(ledger[0]?.after?.receiptId)}`
				: [];
			const [integrity] =
				match && !rolledBack.length
					? await db.$queryRaw<
							Array<{ ok: boolean }>
						>`SELECT EXISTS(SELECT 1 FROM "mailDistribution" d JOIN "emailMessageSync" s ON s.id=${String(ledger[0]?.after?.copyId)} JOIN "mailPersonalState" p ON p."userId"=${item.recipientId} AND p."messageId"=${item.messageId} WHERE d.id=${String(ledger[0]?.after?.receiptId)} AND d."actorId"=${item.actorId} AND d."recipientId"=${item.recipientId} AND d."messageId"=${item.messageId} AND s."messageId"=${item.messageId} AND s."userId"=${item.recipientId} AND s.source='crm-distribution') AS ok`
					: [];
			results.push({
				messageId: item.messageId,
				status: match
					? rolledBack.length
						? "already_reverted"
						: integrity?.ok
							? "already_recorded"
							: "ledger_conflict"
					: "ledger_conflict",
			});
			continue;
		}
		try {
			await distributePilotItem(service, item, approvedHash);
			results.push({ messageId: item.messageId, status: "created" });
		} catch (error) {
			if (!(error instanceof BadRequestException)) throw error;
			results.push({ messageId: item.messageId, status: "failed_recheck" });
		}
	}
	return { approvedHash, results };
}

type Ledger = PilotItem & {
	receiptId: string;
	copyId: string;
	auditId: string;
	personalStateCreated: boolean;
	stateUpdatedAt: string;
};

export async function rollbackPilotBatch(
	db: Db,
	actorId: string,
	batchId: string,
	apply = false,
) {
	if (!/^[a-z0-9-]{8,100}$/.test(batchId))
		throw new BadRequestException("无效的批次标识。");
	await new AccessService(db).assert(actorId, "mail", "share");
	const entries = await db.$queryRaw<
		Array<{ targetId: string }>
	>`SELECT "targetId" FROM "accessAudit" WHERE action='mail.distribute.pilot' AND "actorId"=${actorId} AND "after"->>'batchId'=${batchId} ORDER BY "createdAt",id`;
	const results: Array<{ receiptId: string; status: string }> = [];
	for (const entry of entries)
		results.push({
			receiptId: entry.targetId,
			...(await rollbackPilotItem(db, actorId, batchId, entry.targetId, apply)),
		});
	return { batchId, dryRun: !apply, results };
}

export async function rollbackPilotItem(
	db: Db,
	actorId: string,
	batchId: string,
	receiptId: string,
	apply = false,
) {
	await new AccessService(db).assert(actorId, "mail", "share");
	return db.$transaction(
		async (tx) => {
			await tx.$queryRaw`SELECT id FROM "accessPolicy" WHERE id='workspace' FOR UPDATE`;
			await new AccessService(tx as Db).assert(actorId, "mail", "share");
			const [row] = await tx.$queryRaw<
				Array<{ after: Ledger }>
			>`SELECT "after" FROM "accessAudit" WHERE action='mail.distribute.pilot' AND "actorId"=${actorId} AND "targetId"=${receiptId} AND "after"->>'batchId'=${batchId} FOR UPDATE`;
			const l = row?.after;
			if (
				!l ||
				l.actorId !== actorId ||
				l.batchId !== batchId ||
				l.receiptId !== receiptId ||
				!l.personalStateCreated
			)
				return { status: "ledger_missing" };
			await tx.$queryRaw`SELECT id FROM "emailMessage" WHERE id=${l.messageId} FOR UPDATE`;
			await tx.$queryRaw`SELECT id FROM "mailDistribution" WHERE id=${l.receiptId} FOR UPDATE`;
			await tx.$queryRaw`SELECT id FROM "emailMessageSync" WHERE id=${l.copyId} FOR UPDATE`;
			await tx.$queryRaw`SELECT "userId" FROM "mailPersonalState" WHERE "userId"=${l.recipientId} AND "messageId"=${l.messageId} FOR UPDATE`;
			const [check] = await tx.$queryRaw<
				Array<{ ok: boolean; reverted: boolean }>
			>`
		SELECT EXISTS(SELECT 1 FROM "accessAudit" a WHERE a.action='mail.distribute.pilot.rollback' AND a."targetId"=${receiptId}) AS reverted,
		EXISTS(SELECT 1 FROM "mailDistribution" d JOIN "emailMessageSync" s ON s.id=${l.copyId} JOIN "mailPersonalState" p ON p."userId"=${l.recipientId} AND p."messageId"=${l.messageId} JOIN "emailMessage" m ON m.id=${l.messageId}
		WHERE d.id=${receiptId} AND d."actorId"=${actorId} AND d."recipientId"=${l.recipientId} AND d."messageId"=${l.messageId} AND d."mailboxId" IS NULL
		AND s."messageId"=${l.messageId} AND s."userId"=${l.recipientId} AND s.source='crm-distribution' AND s.inbox=true AND s.direction='INBOUND' AND s."providerSent"=false AND s."mailboxAccountId" IS NULL AND s."folderId" IS NULL AND s."mailboxAddress" IS NULL AND s."providerMessageId" IS NULL AND s."providerDeletedAt" IS NULL AND s."providerMissingAt" IS NULL
		AND p."updatedAt"=${new Date(l.stateUpdatedAt)} AND p."isRead"=true AND p.starred=false AND p.pinned=false AND p."deletedAt" IS NULL AND p."archivedAt" IS NULL AND p."folderId" IS NULL AND p."notificationsMuted"=false
		AND EXISTS(SELECT 1 FROM "accessAudit" a WHERE a.id=${l.auditId} AND a.action='mail.distribute' AND a."actorId"=${actorId} AND a."targetId"=${l.messageId})
		AND EXISTS(SELECT 1 FROM "emailMessageSync" original WHERE original.id=${l.sourceCopyId} AND original."messageId"=m.id AND original."userId"=${actorId} AND original."mailboxAccountId"=${l.sourceAccountId} AND original."providerDeletedAt" IS NULL)
		AND NOT EXISTS(SELECT 1 FROM "emailMessageSync" other WHERE other."messageId"=m.id AND other."userId"=${l.recipientId} AND other.id<>s.id)
		AND NOT EXISTS(SELECT 1 FROM "emailMessageSyncLabel" x WHERE x."syncId"=s.id)
		AND NOT EXISTS(SELECT 1 FROM "customerMailReplyTask" x WHERE x."sourceSyncId"=s.id)
		AND NOT EXISTS(SELECT 1 FROM "customerMailReplyEvent" x WHERE x."sourceSyncId"=s.id)
		AND NOT EXISTS(SELECT 1 FROM "mailLabelMessage" x WHERE x."userId"=${l.recipientId} AND x."messageId"=m.id)
		AND NOT EXISTS(SELECT 1 FROM "emailDraft" x WHERE x."userId"=${l.recipientId} AND (x."originMessageId"=m.id OR x."threadId"=m."threadId"))
		AND NOT EXISTS(SELECT 1 FROM "mailWork" x WHERE x."ownerId"=${l.recipientId} AND x."threadId"=m."threadId")
		AND NOT EXISTS(SELECT 1 FROM "mailReadReceipt" x WHERE x."userId"=${l.recipientId} AND x."messageId"=m.id)) AS ok`;
			if (check?.reverted) return { status: "already_reverted" };
			if (!check?.ok) return { status: "conflict" };
			if (!apply) return { status: "eligible" };
			await tx.$executeRaw`DELETE FROM "mailPersonalState" WHERE "userId"=${l.recipientId} AND "messageId"=${l.messageId}`;
			await tx.$executeRaw`DELETE FROM "emailMessageSync" WHERE id=${l.copyId}`;
			await tx.$executeRaw`DELETE FROM "mailDistribution" WHERE id=${receiptId}`;
			await tx.accessAudit.create({
				data: {
					actorId,
					action: "mail.distribute.pilot.rollback",
					targetId: receiptId,
					after: {
						batchId,
						messageId: l.messageId,
						recipientId: l.recipientId,
						copyId: l.copyId,
					} as Prisma.InputJsonValue,
				},
			});
			return { status: "reverted" };
		},
		{ isolationLevel: "Serializable", timeout: 30000 },
	);
}

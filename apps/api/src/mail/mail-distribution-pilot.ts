import type { Prisma } from "@crm/db";
import { BadRequestException } from "@nestjs/common";
import { MailSharingService } from "./mail-sharing.service";

export type PilotItem = {
	batchId: string;
	actorId: string;
	recipientId: string;
	companyId: string;
	threadId: string;
	messageId: string;
	sourceCopyId: string;
	sourceAccountId: string;
};

export async function distributePilotItem(
	service: MailSharingService,
	item: PilotItem,
	planHash?: string,
) {
	if (!/^[a-z0-9-]{8,100}$/.test(item.batchId))
		throw new BadRequestException("无效的批次标识。");
	return service.grantMessage(
		item.actorId,
		item.messageId,
		[{ userId: item.recipientId, mailboxId: null }],
		true,
		{
			before: async (tx) => {
				if (planHash) {
					const existing = await tx.$queryRaw<
						Array<{ hash: string | null }>
					>`SELECT "after"->>'planHash' AS hash FROM "accessAudit" WHERE action='mail.distribute.pilot' AND "actorId"=${item.actorId} AND "after"->>'batchId'=${item.batchId} LIMIT 1`;
					if (existing.length && existing[0]?.hash !== planHash)
						throw new BadRequestException("批次清单已改变。");
				}
				await tx.$queryRaw`SELECT id FROM company WHERE id=${item.companyId} FOR UPDATE`;
				await tx.$queryRaw`SELECT id FROM "emailThread" WHERE id=${item.threadId} FOR UPDATE`;
				await tx.$queryRaw`SELECT id FROM "emailMessage" WHERE id=${item.messageId} FOR UPDATE`;
				await tx.$queryRaw`SELECT id FROM "emailMessageSync" WHERE id=${item.sourceCopyId} FOR UPDATE`;
				const [valid] = await tx.$queryRaw<Array<{ ok: boolean }>>`
			SELECT EXISTS (SELECT 1 FROM company c JOIN "emailThread" t ON t."companyId"=c.id JOIN "emailMessage" m ON m."threadId"=t.id JOIN "emailMessageSync" s ON s."messageId"=m.id JOIN "mailboxAccount" a ON a.id=s."mailboxAccountId"
			WHERE c.id=${item.companyId} AND c."ownerId"=${item.recipientId} AND c."poolState"='PRIVATE' AND NOT EXISTS (SELECT 1 FROM "customerRecycleEntry" r WHERE r."companyId"=c.id)
			AND t.id=${item.threadId} AND m.id=${item.messageId} AND m."deletedAt" IS NULL
			AND s.id=${item.sourceCopyId} AND s."userId"=${item.actorId} AND s."providerDeletedAt" IS NULL AND a.id=${item.sourceAccountId} AND a."userId"=${item.actorId}
			AND (SELECT count(*) FROM "emailMessageSync" q WHERE q."messageId"=m.id AND q."userId"=${item.actorId} AND q."mailboxAccountId"=a.id AND q."providerDeletedAt" IS NULL)=1
			AND NOT EXISTS (SELECT 1 FROM "emailMessageSync" q WHERE q."messageId"=m.id AND q."userId"=${item.recipientId})
			AND NOT EXISTS (SELECT 1 FROM "mailDistribution" d WHERE d."messageId"=m.id AND d."recipientId"=${item.recipientId})
			AND NOT EXISTS (SELECT 1 FROM "mailPersonalState" p WHERE p."messageId"=m.id AND p."userId"=${item.recipientId})
			AND NOT EXISTS (SELECT 1 FROM activity x WHERE x."emailThreadId"=t.id AND x."companyId" IS NOT NULL AND x."companyId"<>c.id)) AS ok`;
				if (!valid?.ok)
					throw new BadRequestException(
						"邮件或客户状态已改变，跳过并重新核对。",
					);
			},
			after: async (tx, created) => {
				if (!created.personalStateCreated)
					throw new BadRequestException("个人状态已存在，不能覆盖。");
				const [state] = await tx.$queryRaw<
					Array<{ updatedAt: Date }>
				>`SELECT "updatedAt" FROM "mailPersonalState" WHERE "userId"=${item.recipientId} AND "messageId"=${item.messageId}`;
				if (!state) throw new BadRequestException("分发状态未创建。");
				await tx.accessAudit.create({
					data: {
						actorId: item.actorId,
						action: "mail.distribute.pilot",
						targetId: created.receiptId,
						after: {
							...item,
							...created,
							planHash: planHash ?? null,
							stateUpdatedAt: state.updatedAt.toISOString(),
						} as Prisma.InputJsonValue,
					},
				});
			},
		},
	);
}

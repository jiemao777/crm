import type { Db, Prisma } from "@crm/db";
import { WORKSPACE_ID } from "@crm/db/workspace";

export async function customerPoolDealVisibility(
	db: Db,
	userId: string,
): Promise<Prisma.DealWhereInput> {
	const settings = await db.customerPoolSettings.findUnique({
		where: { id: WORKSPACE_ID },
		select: { showHistoricalDealsAfterClaim: true },
	});
	if (!settings || settings.showHistoricalDealsAfterClaim) return {};
	const companies = await db.company.findMany({
		where: {
			ownerId: userId,
			poolState: "PRIVATE",
			poolEvents: { some: { kind: "CLAIM", nextOwnerId: userId } },
		},
		select: {
			id: true,
			poolVersion: true,
			poolEvents: {
				where: { kind: "CLAIM", nextOwnerId: userId },
				orderBy: { poolVersion: "desc" },
				take: 1,
				select: { createdAt: true, poolVersion: true },
			},
		},
	});
	const hidden: Prisma.DealWhereInput[] = [];
	for (const company of companies) {
		const claim = company.poolEvents[0];
		if (claim && claim.poolVersion === company.poolVersion)
			hidden.push({
				companyId: company.id,
				createdAt: { lt: claim.createdAt },
			});
	}
	return hidden.length ? { NOT: { OR: hidden } } : {};
}

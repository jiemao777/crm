import { Prisma } from "./generated/prisma/client";
import { WORKSPACE_ID } from "./workspace";

export class CustomerCapacityExceededError extends Error {
	constructor() {
		super("已达到成员的客户持有上限");
		this.name = "CustomerCapacityExceededError";
	}
}

export type AutomatedCustomerCapacityDecision =
	| { create: false; reason: "CAPACITY_REJECTED" }
	| {
			create: true;
			ownerId: string | null;
			poolState: "PRIVATE" | "PUBLIC";
			policyVersion: number | null;
	  };

export async function resolveAutomatedCustomerCapacity(
	tx: Prisma.TransactionClient,
	ownerId: string | null,
): Promise<AutomatedCustomerCapacityDecision> {
	try {
		await assertCustomerCapacityAvailable(tx, ownerId);
		return { create: true, ownerId, poolState: "PRIVATE", policyVersion: null };
	} catch (error) {
		if (!(error instanceof CustomerCapacityExceededError)) throw error;
	}
	const settings = await tx.customerCapacitySettings.findUnique({
		where: { id: WORKSPACE_ID },
	});
	if (!settings) throw new CustomerCapacityExceededError();
	if (settings.overflow === "REJECT")
		return { create: false, reason: "CAPACITY_REJECTED" };
	if (settings.overflow === "PUBLIC_POOL")
		return {
			create: true,
			ownerId: null,
			poolState: "PUBLIC",
			policyVersion: settings.version,
		};
	if (settings.overflow === "ASSIGN_USER") {
		const member = settings.fallbackUserId
			? await tx.user.findFirst({
					where: {
						id: settings.fallbackUserId,
						disabledAt: null,
						members: { some: { organizationId: WORKSPACE_ID } },
					},
					select: { id: true },
				})
			: null;
		if (!member) throw new CustomerCapacityExceededError();
		return {
			create: true,
			ownerId: member.id,
			poolState: "PRIVATE",
			policyVersion: settings.version,
		};
	}
	return {
		create: true,
		ownerId,
		poolState: "PRIVATE",
		policyVersion: settings.version,
	};
}

export async function assertCustomerCapacityAvailable(
	tx: Prisma.TransactionClient,
	ownerId: string | null,
	additional = 1,
	options: { excludeRecycled?: boolean } = {},
) {
	if (!Number.isSafeInteger(additional) || additional < 0)
		throw new Error("Invalid customer capacity increment");
	if (!ownerId || additional === 0) return;
	await lockCustomerCapacityOwners(tx, [ownerId]);
	const limit = await tx.customerCapacityLimit.findUnique({
		where: { userId: ownerId },
		select: { quantity: true },
	});
	if (limit?.quantity == null) return;
	const excludeRecycled = await shouldExcludeRecycled(
		tx,
		options.excludeRecycled,
	);
	const [row] = await tx.$queryRaw<{ count: bigint }[]>(
		Prisma.sql`SELECT COUNT(*)::bigint AS count FROM company c WHERE (c."ownerId" = ${ownerId} OR EXISTS (SELECT 1 FROM "customerFollower" f WHERE f."companyId" = c.id AND f."userId" = ${ownerId})) AND c."poolState" = 'PRIVATE'
		${excludeRecycled ? Prisma.sql`AND NOT EXISTS (SELECT 1 FROM "customerRecycleEntry" r WHERE r."companyId" = c.id)` : Prisma.empty}`,
	);
	if (!row) throw new Error("Customer capacity count unavailable");
	if (row.count + BigInt(additional) > BigInt(limit.quantity))
		throw new CustomerCapacityExceededError();
}

export async function lockCustomerCapacityOwners(
	tx: Prisma.TransactionClient,
	ownerIds: string[],
) {
	for (const ownerId of [...new Set(ownerIds)].sort())
		await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`customer-restore-capacity:${ownerId}`}))`;
}

async function shouldExcludeRecycled(
	tx: Prisma.TransactionClient,
	explicit?: boolean,
) {
	if (explicit === undefined) {
		const [availability] = await tx.$queryRaw<
			Array<{ available: boolean }>
		>`SELECT to_regclass('"customerRecycleEntry"') IS NOT NULL AS available`;
		if (!availability)
			throw new Error("Customer recycle availability unavailable");
		return availability.available;
	}
	return explicit;
}

export async function customerCapacityUsage(
	tx: Prisma.TransactionClient,
	ownerIds: string[],
) {
	if (!ownerIds.length) return [];
	const excludeRecycled = await shouldExcludeRecycled(tx);
	return tx.$queryRaw<Array<{ ownerId: string; count: bigint }>>(
		Prisma.sql`SELECT held."ownerId", COUNT(*)::bigint AS count FROM company c CROSS JOIN LATERAL (SELECT c."ownerId" AS "ownerId" UNION SELECT f."userId" AS "ownerId" FROM "customerFollower" f WHERE f."companyId" = c.id) held WHERE c."poolState" = 'PRIVATE' AND held."ownerId" IN (${Prisma.join(ownerIds)})
		${excludeRecycled ? Prisma.sql`AND NOT EXISTS (SELECT 1 FROM "customerRecycleEntry" r WHERE r."companyId" = c.id)` : Prisma.empty} GROUP BY held."ownerId"`,
	);
}

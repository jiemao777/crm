import { z } from "zod";
import type { Prisma } from "./generated/prisma/client";
import { WORKSPACE_ID } from "./workspace";

const settingsInput = z.object({
	enabled: z.boolean(),
	activeDuplicateScope: z.enum(["COMPANY", "POOL_GROUP"]),
	version: z.number().int().min(1),
});
const groupIdInput = z.string().trim().min(1).max(100);

export class CustomerDuplicateScopeError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "CustomerDuplicateScopeError";
	}
}

export async function readCustomerDuplicateScope(tx: Prisma.TransactionClient) {
	await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtext(${"customer-pool-organizations"}))`;
	const rows = await tx.$queryRaw<unknown[]>`
		SELECT enabled,"activeDuplicateScope",version FROM "customerPoolOrganizationSettings"
		WHERE id = ${WORKSPACE_ID} FOR SHARE
	`;
	const settings =
		rows[0] === undefined
			? { enabled: false, activeDuplicateScope: "COMPANY" as const, version: 0 }
			: settingsInput.parse(rows[0]);
	if (settings.activeDuplicateScope === "POOL_GROUP" && !settings.enabled)
		throw new CustomerDuplicateScopeError(
			"公海分组判重配置无效，请重新加载设置",
		);
	return settings;
}

export async function resolveCustomerDuplicateScope(
	tx: Prisma.TransactionClient,
	input: { companyId?: string; poolGroupId?: string | null },
) {
	if (input.poolGroupId != null) groupIdInput.parse(input.poolGroupId);
	const settings = await readCustomerDuplicateScope(tx);
	if (settings.activeDuplicateScope === "COMPANY")
		return {
			scope: "COMPANY" as const,
			settingsVersion: settings.version,
			poolGroupId: null,
		};
	let poolGroupId = input.poolGroupId ?? null;
	if (input.companyId !== undefined) {
		const rows = await tx.$queryRaw<{ poolGroupId: string | null }[]>`
			SELECT c."poolGroupId" FROM company c WHERE c.id = ${input.companyId}
			AND NOT EXISTS (SELECT 1 FROM "customerRecycleEntry" r WHERE r."companyId" = c.id)
		`;
		const row = rows[0];
		if (!row)
			throw new CustomerDuplicateScopeError(
				"需要有效的客户归属才能执行分组判重",
			);
		if (
			input.poolGroupId !== undefined &&
			input.poolGroupId !== row.poolGroupId
		)
			throw new CustomerDuplicateScopeError("判重公海组与客户当前归属不一致");
		poolGroupId = row.poolGroupId;
	}
	if (!poolGroupId)
		throw new CustomerDuplicateScopeError(
			"请先指定客户所属公海组，再执行分组判重",
		);
	const groups = await tx.$queryRaw<
		{ id: string }[]
	>`SELECT id FROM "customerPoolGroup" WHERE id = ${poolGroupId}`;
	if (!groups.length)
		throw new CustomerDuplicateScopeError(
			"客户所属公海组已不存在，请重新检查归属",
		);
	return {
		scope: "POOL_GROUP" as const,
		settingsVersion: settings.version,
		poolGroupId,
	};
}

export type CustomerDuplicateScope = Awaited<
	ReturnType<typeof resolveCustomerDuplicateScope>
>;

export async function resolveNewCustomerPoolGroup(
	tx: Prisma.TransactionClient,
	input: { ownerId: string | null; poolGroupId?: string | null },
) {
	const settings = await readCustomerDuplicateScope(tx);
	if (!settings.enabled) {
		if (input.poolGroupId != null)
			throw new CustomerDuplicateScopeError("请先启用公海分组，再指定客户归属");
		return null;
	}
	if (input.poolGroupId != null) groupIdInput.parse(input.poolGroupId);
	if (input.ownerId === null) {
		const rows = await tx.$queryRaw<{ id: string }[]>`
			SELECT g.id FROM "customerPoolGroup" g
			JOIN "customerPoolOrganizationSettings" s ON s."defaultGroupId" = g.id
			WHERE s.id = ${WORKSPACE_ID}
		`;
		const groupId = input.poolGroupId ?? rows[0]?.id;
		if (!groupId) throw new CustomerDuplicateScopeError("请先配置默认公海组");
		const groups = await tx.$queryRaw<{ id: string }[]>`
			SELECT id FROM "customerPoolGroup" WHERE id = ${groupId}
		`;
		if (!groups.length)
			throw new CustomerDuplicateScopeError("所选公海组已不存在");
		return groupId;
	}
	const groups = await tx.$queryRaw<{ id: string }[]>`
		SELECT g.id FROM "customerPoolGroup" g
		JOIN "customerPoolGroupMember" gm ON gm."groupId" = g.id
		JOIN "user" u ON u.id = gm."userId" AND u."disabledAt" IS NULL
		WHERE gm."userId" = ${input.ownerId}
		AND EXISTS (SELECT 1 FROM member m WHERE m."userId" = u.id AND m."organizationId" = ${WORKSPACE_ID})
		ORDER BY g.id
	`;
	if (input.poolGroupId != null) {
		if (!groups.some((group) => group.id === input.poolGroupId))
			throw new CustomerDuplicateScopeError("客户负责人不属于所选公海组");
		return input.poolGroupId;
	}
	const group = groups[0];
	if (groups.length !== 1 || !group)
		throw new CustomerDuplicateScopeError(
			groups.length
				? "客户负责人属于多个公海组，请明确选择归属"
				: "请先为有效客户负责人配置公海组",
		);
	return group.id;
}

export async function recordManualCustomerPoolSelection(
	tx: Prisma.TransactionClient,
	actorId: string,
	companyId: string,
	poolGroupId: string | null | undefined,
) {
	const settings = await readCustomerDuplicateScope(tx);
	if (!settings.enabled || !poolGroupId) return;
	await tx.accessAudit.create({
		data: {
			actorId,
			action: "customer_pool_group.manual_selection",
			targetId: poolGroupId,
			after: { companyId, poolGroupId },
		},
	});
}

export async function resolveAutomaticCustomerPoolGroup(
	tx: Prisma.TransactionClient,
	input: { ownerId: string | null },
) {
	const settings = await readCustomerDuplicateScope(tx);
	if (!settings.enabled || input.ownerId === null)
		return resolveNewCustomerPoolGroup(tx, input);
	const groups = await tx.$queryRaw<{ id: string }[]>`
		SELECT g.id FROM "customerPoolGroup" g
		JOIN "customerPoolGroupMember" gm ON gm."groupId" = g.id
		JOIN "user" u ON u.id = gm."userId" AND u."disabledAt" IS NULL
		WHERE gm."userId" = ${input.ownerId}
		AND EXISTS (SELECT 1 FROM member m WHERE m."userId" = u.id AND m."organizationId" = ${WORKSPACE_ID})
		ORDER BY gm."createdAt" DESC, g.id
	`;
	if (!groups.length) return resolveNewCustomerPoolGroup(tx, input);
	const [previous] = await tx.$queryRaw<{ targetId: string }[]>`
		SELECT "targetId" FROM "accessAudit"
		WHERE "actorId" = ${input.ownerId} AND action = 'customer_pool_group.manual_selection'
		ORDER BY "createdAt" DESC, id DESC LIMIT 1
	`;
	const poolGroupId =
		previous && groups.some((group) => group.id === previous.targetId)
			? previous.targetId
			: groups[0]?.id;
	return resolveNewCustomerPoolGroup(tx, { ...input, poolGroupId });
}

export async function resolveAutomaticCustomerPoolAssignment(
	tx: Prisma.TransactionClient,
	input: { ownerId: string | null },
): Promise<{
	ownerId: string | null;
	poolState: "PRIVATE" | "PUBLIC";
	poolGroupId: string | null;
}> {
	const settings = await readCustomerDuplicateScope(tx);
	if (settings.enabled && input.ownerId !== null) {
		const member = await tx.user.findFirst({
			where: {
				id: input.ownerId,
				disabledAt: null,
				members: { some: { organizationId: WORKSPACE_ID } },
			},
			select: { id: true },
		});
		if (!member)
			throw new CustomerDuplicateScopeError(
				"自动建档负责人已失效，请重新检查成员",
			);
		const membership = await tx.customerPoolGroupMember.findFirst({
			where: { userId: member.id },
			select: { groupId: true },
		});
		if (!membership)
			return {
				ownerId: null,
				poolState: "PUBLIC",
				poolGroupId: await resolveNewCustomerPoolGroup(tx, { ownerId: null }),
			};
	}
	return {
		ownerId: input.ownerId,
		poolState: input.ownerId === null ? "PUBLIC" : "PRIVATE",
		poolGroupId: await resolveAutomaticCustomerPoolGroup(tx, input),
	};
}

export async function assertStoredCustomerPoolOwnership(
	tx: Prisma.TransactionClient,
	companyId: string,
) {
	const settings = await readCustomerDuplicateScope(tx);
	if (settings.activeDuplicateScope !== "POOL_GROUP") return;
	const scope = await resolveCustomerDuplicateScope(tx, { companyId });
	const rows = await tx.$queryRaw<{ poolState: string; followers: string[] }[]>`
		SELECT c."poolState", ARRAY(
			SELECT DISTINCT user_id FROM (
				SELECT c."ownerId" AS user_id
				UNION ALL SELECT f."userId" FROM "customerFollower" f WHERE f."companyId" = c.id
			) following WHERE user_id IS NOT NULL
		) AS followers FROM company c WHERE c.id = ${companyId}
	`;
	const company = rows[0];
	if (!company)
		throw new CustomerDuplicateScopeError("客户已不存在，请重新加载");
	if (company.poolState !== "PRIVATE") return;
	if (!company.followers.length)
		throw new CustomerDuplicateScopeError(
			"私海客户需要有效跟进人及一致的公海组归属",
		);
	const members = await tx.$queryRaw<{ userId: string }[]>`
		SELECT gm."userId" FROM "customerPoolGroupMember" gm
		JOIN "user" u ON u.id = gm."userId" AND u."disabledAt" IS NULL
		WHERE gm."groupId" = ${scope.poolGroupId}
		AND EXISTS (SELECT 1 FROM member m WHERE m."userId" = u.id AND m."organizationId" = ${WORKSPACE_ID})
	`;
	const allowed = new Set(members.map((member) => member.userId));
	const outside = company.followers.filter((userId) => !allowed.has(userId));
	if (outside.length) {
		const review = await tx.customerPoolOwnershipReview.findUnique({
			where: { companyId },
			select: { status: true, reasons: true },
		});
		const reasons =
			review?.reasons &&
			typeof review.reasons === "object" &&
			!Array.isArray(review.reasons)
				? review.reasons
				: null;
		const recorded =
			reasons?.source === "MERGE" &&
			reasons.poolGroupId === scope.poolGroupId &&
			Array.isArray(reasons.outsideFollowerIds)
				? reasons.outsideFollowerIds
				: [];
		const active = await tx.user.count({
			where: {
				id: { in: outside },
				disabledAt: null,
				members: { some: { organizationId: WORKSPACE_ID } },
			},
		});
		if (
			review?.status !== "PENDING" ||
			active !== outside.length ||
			outside.some((userId) => !recorded.includes(userId))
		)
			throw new CustomerDuplicateScopeError(
				"客户跟进人不属于当前公海组，请先调整归属或组成员",
			);
	}
}

export async function customerAutomaticMatchingScope(
	tx: Prisma.TransactionClient,
	ownerId: string | null,
): Promise<Prisma.CompanyWhereInput> {
	const settings = await readCustomerDuplicateScope(tx);
	if (settings.activeDuplicateScope === "COMPANY") return {};
	const assignment = await resolveAutomaticCustomerPoolAssignment(tx, {
		ownerId,
	});
	return {
		poolGroupId: assignment.poolGroupId,
		...(assignment.poolState === "PUBLIC" ? { poolState: "PUBLIC" } : {}),
		recycleEntry: { is: null },
	};
}

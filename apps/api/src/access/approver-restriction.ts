import type { Prisma } from "@crm/db";
import { ForbiddenException } from "@nestjs/common";

type RestrictionReader = Pick<Prisma.TransactionClient, "approverRestriction">;

export type ApproverRestrictions = ReadonlyMap<string, readonly string[]>;

export async function readApproverRestrictions(
	db: RestrictionReader,
	approverIds: readonly string[],
): Promise<ApproverRestrictions> {
	const ids = [...new Set(approverIds)];
	if (!ids.length) return new Map();
	const rows = await db.approverRestriction.findMany({
		where: { approverId: { in: ids } },
		select: { approverId: true, submitterIds: true },
	});
	return new Map(rows.map((row) => [row.approverId, row.submitterIds]));
}

export function mayApprove(
	restrictions: ApproverRestrictions,
	approverId: string,
	submitterId: string | null | undefined,
) {
	const allowed = restrictions.get(approverId);
	if (!allowed) return true;
	return !!submitterId && allowed.includes(submitterId);
}

export async function allowedApprovers<T extends { id: string }>(
	db: RestrictionReader,
	approvers: readonly T[],
	submitterId: string,
) {
	const restrictions = await readApproverRestrictions(
		db,
		approvers.map(({ id }) => id),
	);
	return approvers.filter(({ id }) =>
		mayApprove(restrictions, id, submitterId),
	);
}

export async function assertMayApprove(
	db: RestrictionReader,
	approverIds: readonly (string | null | undefined)[],
	submitterId: string | null | undefined,
) {
	const ids = approverIds.filter((id): id is string => !!id);
	const restrictions = await readApproverRestrictions(db, ids);
	if (ids.some((id) => !mayApprove(restrictions, id, submitterId)))
		throw new ForbiddenException("所选审批人只能审批指定提交人的单据");
}

export async function restrictedSubmitters(
	db: RestrictionReader,
	approverId: string,
) {
	return (
		(await readApproverRestrictions(db, [approverId])).get(approverId) ?? null
	);
}

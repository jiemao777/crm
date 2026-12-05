import { isWorkspaceAdmin } from "@crm/auth";
import type { Db, Prisma, SalesOrderStatus } from "@crm/db";
import { type AccessGrant, grantScopes } from "@crm/db/access-policy";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";

export async function historicalSalesOrderScope(
	db: Db,
	userId: string,
): Promise<Prisma.SalesOrderWhereInput> {
	const access = await withAccess(null, () =>
		AccessService.effective(db, userId),
	);
	const ownership = isWorkspaceAdmin(access.systemRole)
		? {}
		: grantScopes(access.grants, "sales_order", "read").includes("all")
			? { legacyOwnerId: { not: null } }
			: { legacyOwnerId: userId };
	return { legacySource: "FUMENG", ...ownership };
}

export async function rejectHistoricalSalesOrderWrite(
	db: Db,
	userId: string,
	id: string,
) {
	const scope = await historicalSalesOrderScope(db, userId);
	const historical = await withAccess(null, () =>
		db.salesOrder.findFirst({ where: { id, ...scope }, select: { id: true } }),
	);
	if (historical) throw new ForbiddenException("孚盟历史销售合同为只读");
}

export function approvedSalesOrderWhere(): Prisma.SalesOrderWhereInput {
	return {
		legacySource: null,
		status: { not: "CANCELLED" },
		OR: [
			{ approvalState: "APPROVED" },
			{ approvalState: null, status: { not: "DRAFT" } },
		],
	};
}

export function requireSalesOrderOperational(order: {
	status: SalesOrderStatus;
	approvalState?: string | null;
}) {
	if (
		order.status === "CANCELLED" ||
		(order.approvalState !== "APPROVED" &&
			(order.approvalState != null || order.status === "DRAFT"))
	)
		throw new ConflictException("销售订单须审批通过后才能继续办理");
}

export function salesOrderOwnerWhere(
	ownerId: string | null | { in: string[] },
): Prisma.SalesOrderWhereInput {
	const customerOwner = { dealId: null, company: { is: { ownerId } } };
	return ownerId === null
		? customerOwner
		: { OR: [{ deal: { is: { ownerId } } }, customerOwner] };
}

export function workbenchSalesOrderScope(
	grants: AccessGrant[],
	userId: string,
	mine: boolean,
): Prisma.SalesOrderWhereInput {
	const scopes = grantScopes(grants, "sales_order", "read");
	if (scopes.includes("all")) return mine ? salesOrderOwnerWhere(userId) : {};
	if (scopes.includes("own")) return salesOrderOwnerWhere(userId);
	return { id: { in: [] } };
}

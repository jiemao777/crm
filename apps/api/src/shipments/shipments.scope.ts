import { isWorkspaceAdmin } from "@crm/auth";
import type { Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { activeCustomerScope } from "@crm/db/customer-lifecycle-scopes";
import { ForbiddenException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { salesOrderOwnerWhere } from "../deals/sales-order-scope";

export type ShipmentsDatabase = Db | Prisma.TransactionClient;
export type ShipmentAccess = Awaited<
	ReturnType<typeof AccessService.effective>
>;

export const approvedShipmentOrder: Prisma.SalesOrderWhereInput = {
	approvalState: "APPROVED",
	status: { not: "CANCELLED" },
};

export function shipmentPermission(
	access: ShipmentAccess,
	action: "read" | "create" | "update",
	ownerId: string | null = access.userId,
) {
	const scopes = grantScopes(access.grants, "shipment", action);
	return (
		scopes.includes("all") ||
		(ownerId === access.userId && scopes.includes("own"))
	);
}

export async function shipmentSalesWhere(
	db: ShipmentsDatabase,
	access: ShipmentAccess,
) {
	const grants = grantScopes(access.grants, "sales_order", "read");
	const companyScope = await new AccessService(db as Db).scope(
		access.userId,
		"company",
		"read",
	);
	return {
		legacySource: null,
		company: {
			is: {
				AND: [activeCustomerScope(), { poolState: "PRIVATE" }, companyScope],
			},
		},
		...(grants.includes("all")
			? {}
			: grants.includes("own")
				? salesOrderOwnerWhere(access.userId)
				: { id: { in: [] } }),
	} satisfies Prisma.SalesOrderWhereInput;
}

export async function shipmentReadScope(
	db: ShipmentsDatabase,
	access: ShipmentAccess,
) {
	if (!shipmentPermission(access, "read"))
		throw new ForbiddenException("没有查看出运安排的权限");
	const own = grantScopes(access.grants, "shipment", "read").includes("all")
		? {}
		: { ownerId: access.userId };
	const admin = isWorkspaceAdmin(access.systemRole);
	const orderGrants = grantScopes(access.grants, "sales_order", "read");
	const historicalOwnership: Prisma.SalesOrderWhereInput = admin
		? {}
		: orderGrants.includes("all")
			? { legacyOwnerId: { not: null } }
			: orderGrants.includes("own")
				? { legacyOwnerId: access.userId }
				: { id: { in: [] } };
	const current = await shipmentSalesWhere(db, access);
	return {
		...own,
		orders: { some: {} },
		OR: [
			{ legacySource: null, orders: { every: { order: { is: current } } } },
			{
				legacySource: "FUMENG",
				...(admin ? {} : { ownerId: access.userId }),
				orders: {
					every: {
						order: { is: { legacySource: "FUMENG", ...historicalOwnership } },
					},
				},
			},
		],
	} satisfies Prisma.ShipmentWhereInput;
}

export async function shipmentReadWhere(db: ShipmentsDatabase, userId: string) {
	const access = await AccessService.effective(db, userId);
	return shipmentPermission(access, "read")
		? await shipmentReadScope(db, access)
		: ({ id: { in: [] } } satisfies Prisma.ShipmentWhereInput);
}

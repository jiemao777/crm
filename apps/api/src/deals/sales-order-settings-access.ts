import { isWorkspaceAdmin } from "@crm/auth";
import type { Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { ForbiddenException } from "@nestjs/common";
import { AccessService } from "../access/access.service";

export async function canManageSalesOrderSettings(
	db: Prisma.TransactionClient,
	userId: string,
) {
	const access = await AccessService.effective(db, userId);
	return (
		isWorkspaceAdmin(access.systemRole) ||
		(access.enabled &&
			grantScopes(access.grants, "settings", "manage_orders").includes("all"))
	);
}

export async function requireSalesOrderSettingsAccess(
	db: Prisma.TransactionClient,
	userId: string,
) {
	if (!(await canManageSalesOrderSettings(db, userId)))
		throw new ForbiddenException("没有管理销售订单设置的权限");
}

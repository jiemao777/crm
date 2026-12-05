import type { Db } from "@crm/db";
import { canReadAllCustomerPool, grantScopes } from "@crm/db/access-policy";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ForbiddenException } from "@nestjs/common";
import { AccessService } from "../access/access.service";

export async function requireCustomerPoolRead(db: Db, userId: string) {
	const permission = await new AccessService(db).effective(userId);
	if (!canReadAllCustomerPool(permission))
		throw new ForbiddenException("没有读取全部公海客户的权限");
	return permission;
}

export async function requireCustomerPoolProfileWrite(db: Db, userId: string) {
	const permission = await requireCustomerPoolRead(db, userId);
	if (
		permission.enabled &&
		!grantScopes(permission.grants, "customer_pool", "update").includes("all")
	)
		throw new ForbiddenException("没有编辑公海客户的权限");
	const settings = await db.customerPoolSettings.findUnique({
		where: { id: WORKSPACE_ID },
		select: { showContactsInPool: true },
	});
	if (!settings?.showContactsInPool)
		throw new ForbiddenException("不显示公海联系人时不能编辑公海客户");
	return permission;
}

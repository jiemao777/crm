import type { Db, Prisma } from "@crm/db";
import { type AccessAction, grantScopes } from "@crm/db/access-policy";
import { ForbiddenException } from "@nestjs/common";
import { AccessService } from "../access/access.service";

export async function authorizeProduct(
	tx: Prisma.TransactionClient,
	userId: string,
	action: AccessAction,
) {
	const effective = await new AccessService(tx as Db).effective(userId);
	if (
		effective.enabled &&
		!grantScopes(effective.grants, "product", action).includes("all")
	)
		throw new ForbiddenException("没有执行此产品操作的权限");
}

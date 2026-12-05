import type { Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";

export async function requireCustomerDocumentAccess(
	db: Db,
	userId: string,
	companyId: string,
	action: "download" | "delete_document" | "update",
	publicPool = false,
) {
	const role = await requireWorkspaceRole(db, userId);
	if (!(await customerTaskIsActive(db, { companyId }, action !== "download")))
		throw new NotFoundException("客户不存在或已进入回收箱");
	const access = new AccessService(db);
	const permission = await access.effective(userId);
	const resource = publicPool ? "customer_pool" : "company";
	if (!permission.enabled && role !== "owner" && role !== "admin")
		throw new ForbiddenException("需要配置客户文档操作权限");
	const readScopes = grantScopes(permission.grants, resource, "read");
	const actionScopes = grantScopes(permission.grants, resource, action);
	if (
		permission.enabled &&
		(publicPool
			? !readScopes.includes("all") || !actionScopes.includes("all")
			: !readScopes.length || !actionScopes.length)
	)
		throw new ForbiddenException("没有客户读取或文档操作权限");
	const where: Prisma.CompanyWhereInput = publicPool
		? { id: companyId, poolState: "PUBLIC" }
		: {
				id: companyId,
				poolState: "PRIVATE",
				AND: await Promise.all([
					access.scope(userId, "company", "read"),
					access.scope(userId, "company", action),
				]),
			};
	const company = await db.company.findFirst({ where, select: { id: true } });
	if (!company) throw new NotFoundException("客户不存在或没有文档操作权限");
	return { company, where };
}

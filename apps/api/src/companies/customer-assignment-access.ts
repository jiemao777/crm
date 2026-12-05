import { isWorkspaceAdmin } from "@crm/auth";
import type { Db } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { currentAccess } from "../access/access-context";
import { assertCompanyAccess, requireWorkspaceRole } from "../crm/access";

export async function requireCustomerPoolGroupAccess(
	db: Db,
	userId: string,
	companyIds?: string[],
) {
	const role = await requireWorkspaceRole(db, userId);
	const permission = await new AccessService(db).effective(userId);
	if (
		permission.enabled
			? !grantScopes(permission.grants, "customer_pool", "read").includes(
					"all",
				) ||
				(!!companyIds &&
					!grantScopes(permission.grants, "customer_pool", "update").includes(
						"all",
					))
			: !isWorkspaceAdmin(role)
	)
		throw new ForbiddenException("没有读取或修改公海客户分组的权限");
	if (
		companyIds &&
		(await db.company.count({
			where: { id: { in: companyIds }, poolState: "PUBLIC" },
		})) !== companyIds.length
	)
		throw new NotFoundException("所选公海客户不存在或已移出公海");
}

export async function requireCustomerAssignmentAccess(
	db: Db,
	userId: string,
	companyId: string,
) {
	await requireWorkspaceRole(db, userId);
	if (!(await customerTaskIsActive(db, { companyId }, true)))
		throw new NotFoundException("客户不存在或已进入回收箱");
	await assertCompanyAccess(db, userId, companyId);
	const access = new AccessService(db);
	await access.assert(userId, "company", "read");
	await access.assert(userId, "company", "update");
	const readable = await access.scope(userId, "company", "read");
	const writable = await access.scope(userId, "company", "update");
	const company = await db.company.findFirst({
		where: { id: companyId, AND: [readable, writable] },
		select: { id: true },
	});
	if (!company) throw new NotFoundException("客户不存在或没有读取／修改权限");
}

export async function requireCustomerBulkAssignmentAccess(
	db: Db,
	userId: string,
	companyIds: string[],
) {
	const role = await requireWorkspaceRole(db, userId);
	for (const companyId of [...new Set(companyIds)].sort()) {
		if (!(await customerTaskIsActive(db, { companyId }, true)))
			throw new NotFoundException("客户不存在或已进入回收箱");
	}
	const access = new AccessService(db);
	await access.assert(userId, "company", "read");
	await access.assert(userId, "company", "update");
	const readable = await access.scope(userId, "company", "read");
	const writable = await access.scope(userId, "company", "update");
	const previous = currentAccess();
	const previousWrite = previous?.writeScopes?.Company;
	const rows = await db.company.findMany({
		where: {
			AND: [
				{ id: { in: companyIds } },
				readable,
				writable,
				...(previousWrite ? [previousWrite] : []),
				...(!previous && !isWorkspaceAdmin(role) ? [{ ownerId: userId }] : []),
			],
		},
		select: { id: true },
	});
	if (rows.length !== companyIds.length)
		throw new NotFoundException("所选客户不存在或没有读取／修改权限");
}

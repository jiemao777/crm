import type { Db } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";

export async function requireCustomerReleasePermission(db: Db, userId: string) {
	const role = await requireWorkspaceRole(db, userId);
	const access = new AccessService(db);
	const permission = await access.effective(userId);
	if (!permission.enabled && role !== "owner" && role !== "admin")
		throw new ForbiddenException("需要配置移入公海权限");
	if (
		permission.enabled &&
		(!grantScopes(permission.grants, "company", "read").length ||
			!grantScopes(permission.grants, "company", "release").length)
	)
		throw new ForbiddenException("没有读取客户或移入公海的权限");
	return access;
}

export async function requireCustomerReleaseAccess(
	db: Db,
	userId: string,
	companyId: string,
) {
	const access = await requireCustomerReleasePermission(db, userId);
	const [readable, releasable] = await Promise.all([
		access.scope(userId, "company", "read"),
		access.scope(userId, "company", "release"),
	]);
	const company = await db.company.findFirst({
		where: { id: companyId, poolState: "PRIVATE", AND: [readable, releasable] },
		select: { id: true, ownerId: true, poolVersion: true },
	});
	if (!company) throw new NotFoundException("客户不存在或没有移入公海的权限");
	return company;
}

export async function requireCustomerClaimPermission(db: Db, userId: string) {
	const role = await requireWorkspaceRole(db, userId);
	const permission = await new AccessService(db).effective(userId);
	if (!permission.enabled && role !== "owner" && role !== "admin")
		throw new ForbiddenException("需要配置公海领取权限");
	if (
		permission.enabled &&
		(!grantScopes(permission.grants, "customer_pool", "read").includes("all") ||
			!grantScopes(permission.grants, "customer_pool", "claim").includes("all"))
	)
		throw new ForbiddenException("没有读取全部公海客户或领取的权限");
	return permission;
}

export async function requireCustomerClaimAccess(
	db: Db,
	userId: string,
	companyId: string,
) {
	await requireCustomerClaimPermission(db, userId);
	const company = await db.company.findFirst({
		where: { id: companyId, poolState: "PUBLIC", ownerId: null },
		select: {
			id: true,
			poolVersion: true,
			poolEnteredAt: true,
			poolPreviousOwnerId: true,
		},
	});
	if (!company) throw new NotFoundException("公海客户不存在或不能领取");
	return company;
}

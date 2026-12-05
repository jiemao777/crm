import { type Db, type Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import {
	ConflictException,
	ForbiddenException,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { assertCompanyAccess } from "../crm/access";

export async function sampleCustomerReadScope(db: Db, userId: string) {
	return withAccess(null, async (): Promise<Prisma.CompanyWhereInput> => {
		const access = new AccessService(db);
		const effective = await access.effective(userId);
		const privateScope = await access.scope(userId, "company", "read");
		const publicScopes = grantScopes(effective.grants, "customer_pool", "read");
		const publicScope: Prisma.CompanyWhereInput = publicScopes.length
			? {
					poolState: "PUBLIC",
					...(publicScopes.includes("all") ? {} : { ownerId: userId }),
				}
			: { id: { in: [] } };
		return { OR: [privateScope, publicScope] };
	});
}

export async function requireSampleCompany(
	db: Db,
	userId: string,
	companyId: string,
) {
	return withAccess(null, async () => {
		if (!(await customerTaskIsActive(db, { companyId }, true)))
			throw new ConflictException("客户已进入回收箱，请恢复后再操作");
		const access = new AccessService(db);
		const effective = await access.assert(userId, "company", "update");
		if (!effective.enabled) return assertCompanyAccess(db, userId, companyId);
		if (!grantScopes(effective.grants, "company", "read").length)
			throw new ForbiddenException("没有客户读取权限");
		const [read, write] = await Promise.all([
			access.scope(userId, "company", "read"),
			access.scope(userId, "company", "update"),
		]);
		const company = await db.company.findFirst({
			where: { id: companyId, fumengLegacyId: null, AND: [read, write] },
			select: { id: true, ownerId: true },
		});
		if (!company) throw new NotFoundException("客户不存在或不可维护样品");
		return company;
	});
}

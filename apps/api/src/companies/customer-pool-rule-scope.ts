import type { Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { companyListInput } from "./companies.contracts";
import { companyListScope } from "./company-list-scope";
import { companyRecentContactWhere } from "./company-recent-contact";
import { customerResolvedListFilterWhere } from "./customer-continent-filter";
import { customerPoolGroupScope } from "./customer-pool-group-scope";
import { customerPoolRuleTarget } from "./customer-pool-rules.contracts";
import { customerSegmentFilters } from "./customer-segments.contracts";

export async function customerPoolAuthorizedRuleScope(
	db: Db,
	configuredById: string,
	raw: unknown,
	now = new Date(),
): Promise<Prisma.CompanyWhereInput> {
	const access = new AccessService(db);
	const authorization = access.requestAuthorization(configuredById);
	const permission = await authorization.effective();
	if (
		permission.enabled
			? !grantScopes(permission.grants, "settings", "manage_customer").includes(
					"all",
				)
			: !["owner", "admin"].includes(permission.systemRole)
	)
		throw new ForbiddenException("规则配置者已失去公海管理权限");
	const context = await access.requestContext(
		configuredById,
		"companies.list",
		false,
		authorization,
	);
	const resolve = async () => ({
		AND: [
			await customerPoolRuleScope(db, configuredById, raw, now),
			context
				? (context.scopes.Company ??
					(permission.enabled ? { id: { in: [] } } : { poolState: "PRIVATE" }))
				: { poolState: "PRIVATE" },
		],
	});
	return context ? withAccess(context, resolve) : resolve();
}

export async function customerPoolRuleScope(
	db: Db,
	configuredById: string,
	raw: unknown,
	now = new Date(),
): Promise<Prisma.CompanyWhereInput> {
	const target = customerPoolRuleTarget.parse(raw);
	if (target.kind === "GROUP") {
		const groups =
			target.groupId === null
				? []
				: await db.customerGroup.findMany({
						select: { id: true, parentId: true },
					});
		return customerPoolGroupScope(groups, target.groupId);
	}
	if (target.kind === "STAGE") {
		if (
			target.stageId !== null &&
			!(await db.customerStage.findUnique({
				where: { id: target.stageId },
				select: { id: true },
			}))
		)
			throw new ConflictException("客户阶段已删除，请重新配置规则");
		return { customerStageId: target.stageId };
	}
	const segment = await db.customerSegment.findFirst({
		where: { id: target.segmentId, userId: configuredById },
		select: { filters: true },
	});
	if (!segment)
		throw new ConflictException("客群已删除或无权使用，请重新配置规则");
	const saved = companyListInput.parse(
		customerSegmentFilters.parse(segment.filters),
	);
	return {
		AND: [
			await customerResolvedListFilterWhere(db, saved, configuredById),
			companyListScope(saved.scope, configuredById),
			...(saved.contactWindow === "last7days"
				? [companyRecentContactWhere(configuredById, now)]
				: []),
		],
	};
}

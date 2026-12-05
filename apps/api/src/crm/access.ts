import {
	isWorkspaceAdmin,
	isWorkspaceRole,
	WORKSPACE_ID,
	type WorkspaceRole,
} from "@crm/auth";
import type { Db } from "@crm/db";
import {
	departmentOwnerIds,
	managedDepartmentOwnerIds,
} from "@crm/db/access-departments";
import {
	type AccessScope,
	grantScopes,
	parseGrants,
} from "@crm/db/access-policy";
import {
	ordinaryActivityPoolBoundary,
	recordActionAllowed,
} from "@crm/db/access-runtime";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { currentAccess, withAccess } from "../access/access-context";

export async function workspaceRole(
	db: Pick<Db, "member">,
	userId: string,
): Promise<WorkspaceRole | null> {
	const member = await db.member.findUnique({
		where: {
			organizationId_userId: {
				organizationId: WORKSPACE_ID,
				userId,
			},
		},
		select: { role: true },
	});

	return member && isWorkspaceRole(member.role) ? member.role : null;
}

export async function requireWorkspaceRole(
	db: Pick<Db, "member" | "user">,
	userId: string,
): Promise<WorkspaceRole> {
	const role = await workspaceRole(db, userId);
	if (!role)
		throw new ForbiddenException("You are not a member of this workspace.");
	const account = await db.user.findUnique({
		where: { id: userId },
		select: { disabledAt: true },
	});
	if (!account || account.disabledAt)
		throw new ForbiddenException("该账号已停用");
	if (!role) {
		throw new ForbiddenException("You are not a member of this workspace.");
	}
	return role;
}

export async function requireWorkspaceAdmin(
	db: Pick<Db, "member" | "user">,
	userId: string,
): Promise<WorkspaceRole> {
	const role = await requireWorkspaceRole(db, userId);
	if (!isWorkspaceAdmin(role)) {
		throw new ForbiddenException(
			"Only an owner or an admin can perform this action.",
		);
	}
	return role;
}

export async function resolveOwnerId(
	db: Db,
	userId: string,
	requestedOwnerId: string | null | undefined,
	resource?: "company" | "contact",
	recordId?: string,
	assignmentAction: "assign" | "reassign" = "assign",
): Promise<string | null> {
	const role = await requireWorkspaceRole(db, userId);
	const context = currentAccess();
	const policy =
		context && resource && requestedOwnerId !== undefined
			? await db.accessPolicy.findUnique({ where: { id: WORKSPACE_ID } })
			: null;
	if (
		context &&
		resource &&
		requestedOwnerId !== undefined &&
		(policy?.enabled || context.grants.length > 0)
	) {
		if (
			recordId &&
			!(await recordActionAllowed(
				db,
				userId,
				resource,
				recordId,
				assignmentAction,
			))
		)
			throw new ForbiddenException("没有分配此记录负责人的权限");
		if (
			!recordId &&
			requestedOwnerId !== userId &&
			!grantScopes(context.grants, resource, assignmentAction).length
		)
			throw new ForbiddenException("没有分配负责人的权限");
		const scopes = grantScopes(context.grants, resource, assignmentAction);
		let freshScopes: AccessScope[] = scopes;
		if (policy?.enabled) {
			if (isWorkspaceAdmin(role)) freshScopes = ["all"];
			else {
				const assignment = await db.accessMember.findUnique({
					where: { userId },
				});
				const roles = await db.accessRole.findMany({
					where: { id: { in: assignment?.roleIds ?? [] } },
					select: { grants: true },
				});
				freshScopes = grantScopes(
					roles.flatMap((entry) => parseGrants(entry.grants)),
					resource,
					assignmentAction,
				);
			}
			if (requestedOwnerId !== userId && !freshScopes.length)
				throw new ForbiddenException("没有分配负责人的权限");
		}
		if (requestedOwnerId && requestedOwnerId !== userId) {
			const [actor, target] = await Promise.all([
				db.accessMember.findUnique({ where: { userId } }),
				db.accessMember.findUnique({ where: { userId: requestedOwnerId } }),
			]);
			for (const scopes of [
				grantScopes(context.grants, resource, assignmentAction),
				freshScopes,
			]) {
				let permitted =
					scopes.includes("all") ||
					(scopes.includes("team") &&
						!!actor?.teamIds.some((id) => target?.teamIds.includes(id)));
				if (
					!permitted &&
					(scopes.includes("department") || scopes.includes("department_tree"))
				) {
					permitted = (
						await departmentOwnerIds(
							db,
							actor?.teamIds ?? [],
							scopes.includes("department_tree"),
						)
					).includes(requestedOwnerId);
				}
				if (!permitted && scopes.includes("managed_department_tree")) {
					permitted = (
						await managedDepartmentOwnerIds(
							db,
							userId,
							actor?.managedTeamIds ?? [],
						)
					).includes(requestedOwnerId);
				}
				if (!permitted)
					throw new ForbiddenException("只能分配给授权范围内的成员");
			}
		}
		if (requestedOwnerId) await requireWorkspaceRole(db, requestedOwnerId);
		return requestedOwnerId;
	}
	if (isWorkspaceAdmin(role)) {
		const ownerId = requestedOwnerId ?? null;
		if (ownerId) await assertWorkspaceMember(db, ownerId);
		return ownerId;
	}
	if (
		requestedOwnerId !== undefined &&
		requestedOwnerId !== null &&
		requestedOwnerId !== userId
	) {
		throw new ForbiddenException(
			"Members can only assign records to themselves.",
		);
	}
	return userId;
}

async function assertWorkspaceMember(db: Db, userId: string): Promise<void> {
	const member = await db.member.findUnique({
		where: {
			organizationId_userId: {
				organizationId: WORKSPACE_ID,
				userId,
			},
		},
		select: { userId: true },
	});
	if (!member) {
		throw new ForbiddenException(
			"Records can only be assigned to workspace members.",
		);
	}
}

export async function assertCanMutateOwner(
	db: Db,
	userId: string,
	ownerId: string | null,
): Promise<void> {
	const role = await requireWorkspaceRole(db, userId);
	if (isWorkspaceAdmin(role)) return;
	if (ownerId !== userId) {
		throw new ForbiddenException("Members can only change records they own.");
	}
}

export async function assertCompanyAccess(
	db: Db,
	userId: string,
	companyId: string,
): Promise<{ id: string; ownerId: string | null }> {
	const context = currentAccess();
	const scope = context?.writeScopes?.Company;
	const company = await db.company.findUnique({
		where: {
			...privateCompanyWhere(companyId),
			...(scope ? { AND: [scope] } : {}),
		},
		select: { id: true, ownerId: true, fumengLegacyId: true },
	});
	if (!company) {
		const readScope = context?.scopes.Company;
		if (
			readScope &&
			scope &&
			(await withAccess(null, () =>
				db.company.findFirst({
					where: {
						...privateCompanyWhere(companyId),
						fumengLegacyId: { not: null },
						AND: [readScope, scope],
					},
					select: { id: true },
				}),
			))
		)
			throw new ForbiddenException("孚盟历史客户为只读");
		throw new NotFoundException(`No company with id ${companyId}.`);
	}
	if (!context) await assertCanMutateOwner(db, userId, company.ownerId);
	if (company.fumengLegacyId)
		throw new ForbiddenException("孚盟历史客户为只读");
	return { id: company.id, ownerId: company.ownerId };
}

export function privateCompanyWhere(id: string) {
	return { id, poolState: "PRIVATE" as const };
}

export function privateContactWhere(id: string) {
	return {
		id,
		OR: [
			{ companyId: null },
			{ company: { is: { poolState: "PRIVATE" as const } } },
		],
	};
}

export async function assertContactAccess(
	db: Db,
	userId: string,
	contactId: string,
): Promise<{ id: string; ownerId: string | null }> {
	const scope = currentAccess()?.writeScopes?.Contact;
	const contact = await db.contact.findUnique({
		where: {
			...privateContactWhere(contactId),
			...(scope ? { AND: [scope] } : {}),
		},
		select: { id: true, ownerId: true },
	});
	if (!contact) throw new NotFoundException(`No contact with id ${contactId}.`);
	if (!currentAccess()) await assertCanMutateOwner(db, userId, contact.ownerId);
	return contact;
}

export async function assertDealAccess(
	db: Db,
	userId: string,
	dealId: string,
): Promise<{ id: string; ownerId: string }> {
	const deal = await db.deal.findUnique({
		where: { id: dealId, company: { is: { poolState: "PRIVATE" } } },
		select: { id: true, ownerId: true },
	});
	if (!deal) throw new NotFoundException(`No inquiry with id ${dealId}.`);
	await assertCanMutateOwner(db, userId, deal.ownerId);
	return deal;
}

export async function assertQuotationAccess(
	db: Db,
	userId: string,
	quotationId: string,
) {
	const quotation = await db.quotation.findUnique({
		where: { id: quotationId, company: { is: { poolState: "PRIVATE" } } },
		select: {
			id: true,
			dealId: true,
			companyId: true,
			deal: { select: { ownerId: true } },
		},
	});
	if (!quotation)
		throw new NotFoundException(`No quotation with id ${quotationId}.`);
	if (quotation.dealId) {
		if (!quotation.deal) throw new NotFoundException("报价不存在或无权限");
		await assertCanMutateOwner(db, userId, quotation.deal.ownerId);
	} else {
		const company = await assertCompanyAccess(db, userId, quotation.companyId);
		if (currentAccess() && !currentAccess()?.writeScopes?.Company)
			await assertCanMutateOwner(db, userId, company.ownerId);
	}
	return quotation;
}

export async function assertSalesOrderAccess(
	db: Db,
	userId: string,
	orderId: string,
) {
	const order = await db.salesOrder.findUnique({
		where: {
			id: orderId,
			legacySource: null,
			company: { is: { poolState: "PRIVATE" } },
		},
		select: {
			id: true,
			companyId: true,
			company: { select: { ownerId: true } },
			deal: { select: { ownerId: true } },
			status: true,
			approvalState: true,
		},
	});
	if (!order) throw new NotFoundException(`No order with id ${orderId}.`);
	await assertCanMutateOwner(
		db,
		userId,
		order.deal?.ownerId ?? order.company.ownerId,
	);
	return {
		id: order.id,
		companyId: order.companyId,
		status: order.status,
		approvalState: order.approvalState,
	};
}

export async function assertPaymentAccess(
	db: Db,
	userId: string,
	paymentId: string,
): Promise<{ id: string; orderId: string }> {
	const payment = await db.payment.findUnique({
		where: {
			id: paymentId,
			order: {
				is: { legacySource: null, company: { is: { poolState: "PRIVATE" } } },
			},
		},
		select: {
			id: true,
			orderId: true,
			order: {
				select: {
					deal: { select: { ownerId: true } },
					company: { select: { ownerId: true } },
				},
			},
		},
	});
	if (!payment) {
		throw new NotFoundException(`No payment with id ${paymentId}.`);
	}
	await assertCanMutateOwner(
		db,
		userId,
		payment.order.deal?.ownerId ?? payment.order.company.ownerId,
	);
	return { id: payment.id, orderId: payment.orderId };
}

export async function assertSampleAccess(
	db: Db,
	userId: string,
	sampleId: string,
): Promise<{ id: string; dealId: string }> {
	const sample = await db.sample.findUnique({
		where: {
			id: sampleId,
			deal: { is: { company: { is: { poolState: "PRIVATE" } } } },
		},
		select: {
			id: true,
			dealId: true,
			deal: { select: { ownerId: true } },
		},
	});
	if (!sample?.deal || !sample.dealId)
		throw new NotFoundException(`No sample with id ${sampleId}.`);
	await assertCanMutateOwner(db, userId, sample.deal.ownerId);
	return { id: sample.id, dealId: sample.dealId };
}

export async function assertTaskAccess(
	db: Db,
	userId: string,
	activityId: string,
): Promise<void> {
	const scope = currentAccess()?.writeScopes?.Activity;
	const activity = await db.activity.findUnique({
		where: {
			id: activityId,
			AND: [ordinaryActivityPoolBoundary(), ...(scope ? [scope] : [])],
		},
		select: { id: true, createdById: true },
	});
	if (!activity)
		throw new NotFoundException(`No activity with id ${activityId}.`);
	if (!currentAccess())
		await assertCanMutateOwner(db, userId, activity.createdById);
}

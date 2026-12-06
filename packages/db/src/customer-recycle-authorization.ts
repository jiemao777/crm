import { grantScopes, parseGrants } from "./access-policy";
import type { Prisma } from "./generated/prisma/client";
import { WORKSPACE_ID } from "./workspace";

export class CustomerRecycleQualificationDenied extends Error {
	constructor() {
		super("没有回收站操作资格或账号已不可用");
		this.name = "CustomerRecycleQualificationDenied";
	}
}

export async function requireCustomerRecycleQualification(
	tx: Prisma.TransactionClient,
	actorId: string,
) {
	const policies = await tx.$queryRaw<
		Array<{ version: number }>
	>`SELECT version FROM "accessPolicy" WHERE id=${WORKSPACE_ID} FOR SHARE`;
	const [policy] = policies;
	if (!policy || policies.length !== 1)
		throw new CustomerRecycleQualificationDenied();
	const users = await tx.$queryRaw<
		Array<{ disabledAt: Date | null }>
	>`SELECT "disabledAt" FROM "user" WHERE id=${actorId} FOR SHARE`;
	const membership = await tx.$queryRaw<
		Array<{ role: string }>
	>`SELECT role FROM member WHERE "organizationId"=${WORKSPACE_ID} AND "userId"=${actorId} FOR SHARE`;
	if (
		users.length !== 1 ||
		!users[0] ||
		users[0].disabledAt ||
		membership.length !== 1 ||
		!membership[0] ||
		!["owner", "admin", "member"].includes(membership[0].role)
	)
		throw new CustomerRecycleQualificationDenied();
	const member = await tx.accessMember.findUnique({
		where: { userId: actorId },
		select: { roleIds: true, version: true },
	});
	const roles = await tx.accessRole.findMany({
		where: { id: { in: member?.roleIds ?? [] } },
		select: { grants: true },
	});
	const grants = roles.flatMap((role) => parseGrants(role.grants));
	if (
		!member ||
		!grantScopes(grants, "settings", "manage_recycle_bin").includes("all")
	)
		throw new CustomerRecycleQualificationDenied();
	return {
		policyVersion: policy.version,
		memberVersion: member.version,
	};
}

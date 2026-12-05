import type { Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { ForbiddenException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { customerFollowTaskTarget } from "./customer-follow-task.contracts";
import { customerFollowTaskTargetWhere } from "./customer-follow-task-query";

export async function customerFollowTaskAuthorizedScope(
	db: Db,
	rule: {
		configuredById: string;
		roleIds: string[];
		target: unknown;
		executorMode?: "ROLE" | "MEMBER";
		memberIds?: string[];
	},
	executorId: string,
): Promise<
	| { allowed: true; scope: Prisma.CompanyWhereInput }
	| { allowed: false; reason: string }
> {
	const target = customerFollowTaskTarget.safeParse(rule.target);
	if (!target.success) return { allowed: false, reason: "RULE_TARGET_INVALID" };
	const access = new AccessService(db);
	try {
		const role = await requireWorkspaceRole(db, rule.configuredById);
		await requireWorkspaceRole(db, executorId);
		if (role !== "owner" && role !== "admin") {
			const permission = await access.effective(rule.configuredById);
			if (
				!permission.enabled ||
				!grantScopes(permission.grants, "settings", "manage_customer").includes(
					"all",
				)
			)
				throw new ForbiddenException();
		}
		await access.assert(rule.configuredById, "company", "read");
		await access.assert(executorId, "company", "read");
	} catch (error) {
		if (error instanceof ForbiddenException)
			return { allowed: false, reason: "MEMBER_OR_PERMISSION_UNAVAILABLE" };
		throw error;
	}
	if (rule.executorMode === "MEMBER") {
		if (!rule.memberIds?.includes(executorId))
			return { allowed: false, reason: "EXECUTOR_MEMBER_UNAVAILABLE" };
	} else {
		const assignment = await db.accessMember.findUnique({
			where: { userId: executorId },
			select: { roleIds: true },
		});
		const roles = await db.accessRole.count({
			where: {
				id: {
					in: rule.roleIds.filter((id) => assignment?.roleIds.includes(id)),
				},
			},
		});
		if (!roles) return { allowed: false, reason: "EXECUTOR_ROLE_UNAVAILABLE" };
	}
	return {
		allowed: true,
		scope: {
			AND: [
				await access.scope(rule.configuredById, "company", "read"),
				await access.scope(executorId, "company", "read"),
				customerFollowTaskTargetWhere(target.data),
			],
		},
	};
}

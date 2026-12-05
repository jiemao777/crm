import type { Db, Prisma } from "@crm/db";
import {
	departmentOwnerIds,
	managedDepartmentOwnerIds,
} from "@crm/db/access-departments";
import { grantScopes } from "@crm/db/access-policy";
import { AccessService } from "../access/access.service";

export async function customerScheduleActionScope(
	db: Db,
	userId: string,
	action: "update" | "delete",
): Promise<Prisma.CustomerScheduleWhereInput> {
	const effective = await new AccessService(db).effective(userId);
	const scopes = grantScopes(effective.grants, "followup", action);
	if (!effective.enabled || scopes.includes("all")) return {};
	const owners = new Set<string>();
	if (scopes.includes("own")) owners.add(userId);
	if (scopes.includes("team") && effective.teamIds.length) {
		owners.add(userId);
		for (const member of await db.accessMember.findMany({
			where: { teamIds: { hasSome: effective.teamIds } },
			select: { userId: true },
		}))
			owners.add(member.userId);
	}
	if (scopes.includes("department") || scopes.includes("department_tree")) {
		for (const owner of await departmentOwnerIds(
			db,
			effective.teamIds,
			scopes.includes("department_tree"),
		))
			owners.add(owner);
	}
	if (scopes.includes("managed_department_tree")) {
		for (const owner of await managedDepartmentOwnerIds(
			db,
			userId,
			effective.managedTeamIds,
		))
			owners.add(owner);
	}
	return { createdById: { in: [...owners] } };
}

import { type Db, Prisma } from "@crm/db";
import {
	departmentOwnerIds,
	managedDepartmentOwnerIds,
} from "@crm/db/access-departments";
import { grantScopes } from "@crm/db/access-policy";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ForbiddenException, Injectable } from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { customerOwnerTargetInput } from "./customer-owner-transfer.contracts";

@Injectable()
export class CustomerOwnerTargetsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	async list(userId: string, raw: z.input<typeof customerOwnerTargetInput>) {
		const input = customerOwnerTargetInput.parse(raw);
		const action = input.mode === "REASSIGN" ? "reassign" : "assign";
		return this.db.$transaction(
			async (tx) => {
				const role = await requireWorkspaceRole(tx as Db, userId);
				const access = new AccessService(tx as Db);
				const permission = await access.assert(userId, "company", action);
				if (!permission.enabled && role !== "owner" && role !== "admin")
					throw new ForbiddenException("需要配置客户分配权限");
				const scopes = grantScopes(permission.grants, "company", action);
				const all = !permission.enabled || scopes.includes("all");
				const allowed = new Set([userId]);
				if (!all) {
					const member = await tx.accessMember.findUnique({
						where: { userId },
					});
					if (scopes.includes("team") && member?.teamIds.length) {
						for (const peer of await tx.accessMember.findMany({
							where: { teamIds: { hasSome: member.teamIds } },
							select: { userId: true },
						}))
							allowed.add(peer.userId);
					}
					if (
						scopes.includes("department") ||
						scopes.includes("department_tree")
					) {
						for (const id of await departmentOwnerIds(
							tx as Db,
							member?.teamIds ?? [],
							scopes.includes("department_tree"),
						))
							allowed.add(id);
					}
					if (scopes.includes("managed_department_tree")) {
						for (const id of await managedDepartmentOwnerIds(
							tx as Db,
							userId,
							member?.managedTeamIds ?? [],
						))
							allowed.add(id);
					}
				}
				const where: Prisma.UserWhereInput = {
					disabledAt: null,
					members: { some: { organizationId: WORKSPACE_ID } },
					...(all ? {} : { id: { in: [...allowed] } }),
					...(input.q
						? { name: { contains: input.q, mode: "insensitive" } }
						: {}),
				};
				const [rows, total] = await Promise.all([
					tx.user.findMany({
						where,
						orderBy: [{ name: "asc" }, { id: "asc" }],
						skip: (input.page - 1) * input.pageSize,
						take: input.pageSize,
						select: { id: true, name: true },
					}),
					tx.user.count({ where }),
				]);
				return { rows, total, page: input.page, pageSize: input.pageSize };
			},
			{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
		);
	}
}

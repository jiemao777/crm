import { DEFAULT_ACCESS_ROLES } from "./access-policy";
import type { Prisma } from "./generated/prisma/client";
import { WORKSPACE_ID } from "./workspace";

type Tx = Prisma.TransactionClient;

export async function lockAssignmentRoles(tx: Tx, ids: string[]) {
	if (!ids.length) return [];
	return tx.$queryRaw<
		{ id: string; hidden: boolean }[]
	>`SELECT id, hidden FROM "accessRole" WHERE id = ANY(${ids}::text[]) ORDER BY id FOR SHARE`;
}

export async function roleReferences(tx: Tx, id: string) {
	const where = { roleIds: { has: id } };
	const [members, invitations, followTasks, replyTasks] = await Promise.all([
		tx.accessMember.count({ where }),
		tx.accessInvitation.count({ where: { ...where, acceptedAt: null } }),
		tx.customerFollowTaskRule.count({ where }),
		tx.customerMailReplyTaskRule.count({ where }),
	]);
	return Object.entries({
		"成员（含停用账号）": members,
		未接受的邀请: invitations,
		客户跟进任务规则: followTasks,
		邮件回复任务规则: replyTasks,
	})
		.filter(([, count]) => count > 0)
		.map(([label, count]) => `${label}（${count}）`);
}

export function roleSnapshot(
	role: Prisma.AccessRoleGetPayload<{ include: { fieldPolicy: true } }>,
) {
	return {
		...role,
		createdAt: role.createdAt.toISOString(),
		updatedAt: role.updatedAt.toISOString(),
		fieldPolicy: role.fieldPolicy && {
			...role.fieldPolicy,
			updatedAt: role.fieldPolicy.updatedAt.toISOString(),
		},
	};
}

export async function recordRoleDeletion(
	tx: Tx,
	id: string,
	replacedDefaultName?: string,
) {
	const defaults = DEFAULT_ACCESS_ROLES.filter(
		(role) => role.id === id || role.name === replacedDefaultName,
	);
	for (const role of defaults) {
		await tx.accessPolicy.updateMany({
			where: {
				id: WORKSPACE_ID,
				NOT: { deletedDefaultRoleIds: { has: role.id } },
			},
			data: { deletedDefaultRoleIds: { push: role.id } },
		});
	}
	await tx.$executeRaw`UPDATE "accessInvitation" SET "roleIds" = array_remove("roleIds", ${id}) WHERE "acceptedAt" IS NOT NULL AND ${id} = ANY("roleIds")`;
}

import type { Prisma } from "@crm/db";
import { customerGroupSubtreeIds } from "@crm/db/customer-group-tree";
import { ConflictException } from "@nestjs/common";

export function customerPoolGroupScope(
	groups: { id: string; parentId: string | null }[],
	groupId: string | null,
): Prisma.CompanyWhereInput {
	if (groupId === null) return { customerGroups: { none: {} } };
	const ids = customerGroupSubtreeIds(groups, groupId);
	if (!ids) throw new ConflictException("分组不存在或层级无效，请重新配置规则");
	return { customerGroups: { some: { groupId: { in: ids } } } };
}

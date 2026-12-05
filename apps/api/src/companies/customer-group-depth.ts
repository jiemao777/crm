import { customerGroupParentError } from "@crm/db/customer-group-tree";
import { BadRequestException, NotFoundException } from "@nestjs/common";

export function assertCustomerGroupDepth(
	groups: { id: string; parentId: string | null }[],
	id: string | undefined,
	parentId: string | null,
) {
	const error = customerGroupParentError(groups, id, parentId);
	if (error === "MISSING_PARENT") throw new NotFoundException("上级分组不存在");
	if (error === "CYCLE") throw new BadRequestException("分组不能形成循环层级");
	if (error === "DEPTH")
		throw new BadRequestException("客户分组最多支持两级子分组");
	if (error === "SUBTREE_DEPTH")
		throw new BadRequestException("移动后客户分组将超过两级子分组");
}

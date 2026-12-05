import type { Prisma } from "@crm/db";
import {
	readCustomerDuplicateScope,
	resolveNewCustomerPoolGroup,
} from "@crm/db/customer-duplicate-check";
import { ConflictException } from "@nestjs/common";
import type { z } from "zod";
import type { customerImportRecordInput } from "./customer-import-record";

export async function assertCustomerImportOrganizationSnapshot(
	tx: Prisma.TransactionClient,
	userId: string,
	input: z.infer<typeof customerImportRecordInput>,
) {
	const settings = await readCustomerDuplicateScope(tx);
	const selection = input.organizationPoolSelection;
	if (!settings.enabled) {
		if (selection)
			throw new ConflictException("公海分组已关闭，请重新预览导入");
		return;
	}
	if (
		!selection ||
		selection.settingsVersion !== settings.version ||
		selection.groupId !== input.poolGroupId
	)
		throw new ConflictException("公海组归属快照已失效，请重新预览导入");
	const group = await tx.customerPoolGroup.findUnique({
		where: { id: selection.groupId },
		select: { version: true },
	});
	if (!group || group.version !== selection.groupVersion)
		throw new ConflictException("公海组配置已变化，请重新预览导入");
	await resolveNewCustomerPoolGroup(tx, {
		ownerId: input.importTarget === "PUBLIC" ? null : userId,
		poolGroupId: selection.groupId,
	});
}

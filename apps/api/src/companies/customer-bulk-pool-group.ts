import { Prisma } from "@crm/db";
import {
	assertStoredCustomerDuplicateAllowed,
	CustomerDuplicateRejectedError,
	readCustomerDuplicateScope,
	recordManualCustomerPoolSelection,
} from "@crm/db/customer-duplicate-check";
import { WORKSPACE_ID } from "@crm/db/workspace";
import { ConflictException, NotFoundException } from "@nestjs/common";
import type { z } from "zod";
import type { customerBulkFieldInput } from "./customer-bulk-fields.contracts";
import { appendCustomerHistory } from "./customer-history";

export async function applyCustomerBulkPoolGroup(
	tx: Prisma.TransactionClient,
	userId: string,
	input: Extract<
		z.infer<typeof customerBulkFieldInput>,
		{ field: "poolGroupId" }
	>,
) {
	const settings = await readCustomerDuplicateScope(tx);
	if (!settings.enabled) throw new ConflictException("请先启用公海分组");
	const group = await tx.customerPoolGroup.findUnique({
		where: { id: input.value },
		select: { id: true, name: true },
	});
	if (!group) throw new NotFoundException("目标公海组已不存在");
	const ids = [...input.companyIds].sort();
	await tx.$queryRaw(
		Prisma.sql`SELECT id FROM company WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`,
	);
	const companies = await tx.company.findMany({
		where: { id: { in: ids }, poolState: "PRIVATE", recycleEntry: null },
		select: {
			id: true,
			ownerId: true,
			poolGroupId: true,
			poolGroup: { select: { name: true } },
			followingMembers: { select: { userId: true } },
		},
		orderBy: { id: "asc" },
	});
	if (companies.length !== ids.length)
		throw new ConflictException("所选客户已变化，请重新加载");
	const people = new Set<string>();
	for (const company of companies) {
		const followers = [
			...company.followingMembers.map((item) => item.userId),
			...(company.ownerId ? [company.ownerId] : []),
		];
		if (!followers.length)
			throw new ConflictException("私海客户必须具有有效负责人或跟进人");
		for (const id of followers) people.add(id);
	}
	const valid = await tx.customerPoolGroupMember.count({
		where: {
			groupId: group.id,
			userId: { in: [...people] },
			user: {
				disabledAt: null,
				members: { some: { organizationId: WORKSPACE_ID } },
			},
		},
	});
	if (valid !== people.size)
		throw new ConflictException("全部客户负责人和跟进人必须属于目标公海组");
	const changed = companies.filter(
		(company) => company.poolGroupId !== group.id,
	);
	if (changed.length) {
		const result = await tx.company.updateMany({
			where: {
				id: { in: changed.map((company) => company.id) },
				poolState: "PRIVATE",
			},
			data: { poolGroupId: group.id, poolVersion: { increment: 1 } },
		});
		if (result.count !== changed.length)
			throw new ConflictException("所选客户已变化，请重新加载");
		for (const company of changed) {
			try {
				await assertStoredCustomerDuplicateAllowed(
					tx,
					company.id,
					input.confirmations?.find((item) => item.companyId === company.id)
						?.confirmation,
				);
			} catch (error) {
				if (error instanceof CustomerDuplicateRejectedError)
					throw new ConflictException({
						message: error.message,
						duplicate: error.decision,
						duplicateTargetId: company.id,
					});
				throw error;
			}
			await appendCustomerHistory(tx, {
				companyId: company.id,
				actorId: userId,
				kind: "COMPANY_EDIT",
				changes: [
					{
						field: "poolGroup",
						before: company.poolGroup?.name ?? null,
						after: group.name,
					},
				],
			});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: "customer_pool_group.customer_edit",
					targetId: company.id,
					before: { poolGroupId: company.poolGroupId },
					after: { poolGroupId: group.id, batchSize: ids.length },
				},
			});
		}
	}
	await recordManualCustomerPoolSelection(tx, userId, ids[0] ?? "", group.id);
	return {
		companyIds: input.companyIds,
		field: input.field,
		value: group.id,
		updated: changed.length,
	};
}

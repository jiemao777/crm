import type { Prisma } from "@crm/db";
import type { customerFollowTaskTarget } from "@crm/db/customer-follow-task-contracts";
import { ConflictException } from "@nestjs/common";
import type { z } from "zod";

export async function assertCustomerTaskBusinessTypes(
	tx: Prisma.TransactionClient,
	target: z.infer<typeof customerFollowTaskTarget>,
) {
	const ids =
		target.mode === "ALL"
			? []
			: [
					...new Set(
						target.conditions
							.filter((condition) => condition.field === "businessTypeId")
							.flatMap(
								(condition) =>
									condition.values ??
									(condition.value ? [condition.value] : []),
							),
					),
				];
	if (
		ids.length &&
		(await tx.customerBusinessType.count({ where: { id: { in: ids } } })) !==
			ids.length
	)
		throw new ConflictException("客户类型已删除，请重新选择");
}

export function customerTaskBusinessTypeReferences(id: string) {
	return {
		deletedAt: null,
		OR: [
			{
				target: {
					path: ["conditions"],
					array_contains: [{ field: "businessTypeId", value: id }],
				},
			},
			{
				target: {
					path: ["conditions"],
					array_contains: [{ field: "businessTypeId", values: [id] }],
				},
			},
		],
	};
}

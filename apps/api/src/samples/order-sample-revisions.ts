import type { Db, Prisma } from "@crm/db";
import { ConflictException } from "@nestjs/common";
import { withAccess } from "../access/access-context";
import { sampleCustomerReadScope } from "./sample-access";

export async function replaceOrderSampleRevisions(
	tx: Prisma.TransactionClient,
	userId: string,
	input: { orderId: string; companyId: string; sampleRevisionIds: string[] },
) {
	const ids = [...new Set(input.sampleRevisionIds)];
	const scope = await sampleCustomerReadScope(tx as Db, userId);
	await withAccess(null, async () => {
		const order = await tx.salesOrder.findUnique({
			where: { id: input.orderId, companyId: input.companyId },
			select: { id: true },
		});
		if (!order) throw new ConflictException("订单与样品的客户不一致");
		const existing = await tx.salesOrderSampleRevision.findMany({
			where: { orderId: input.orderId },
			select: { revisionId: true },
		});
		const kept = existing
			.map((row) => row.revisionId)
			.filter((id) => ids.includes(id));
		const added = ids.filter((id) => !kept.includes(id));
		const eligible = await tx.sampleRevision.count({
			where: {
				status: "APPROVED",
				OR: [
					{ id: { in: kept } },
					{ id: { in: added }, sample: { archivedAt: null } },
				],
				sample: {
					companyId: input.companyId,
					company: { AND: [scope, { poolState: "PRIVATE" }] },
				},
			},
		});
		if (eligible !== ids.length)
			throw new ConflictException("仅可引用当前客户的已确认样品");
		await tx.salesOrderSampleRevision.deleteMany({
			where: { orderId: input.orderId, revisionId: { notIn: ids } },
		});
		if (added.length)
			await tx.salesOrderSampleRevision.createMany({
				data: added.map((revisionId) => ({
					orderId: input.orderId,
					revisionId,
				})),
			});
	});
}

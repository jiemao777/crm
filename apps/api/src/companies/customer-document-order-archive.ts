import type { Db, Prisma } from "@crm/db";
import { NotFoundException } from "@nestjs/common";
import { salesOrderDocumentWhere } from "../deals/sales-order-document-snapshot";
import { shipmentReadWhere } from "../shipments/shipments.scope";

export const ordinaryCustomerDocument: Prisma.CustomerDocumentWhereInput = {
	OR: [
		{ orderGeneration: null },
		{ orderGeneration: { is: { number: null } } },
	],
};

export async function requireNumberedArchiveAccess(
	tx: Prisma.TransactionClient,
	userId: string,
	documentId: string,
	companyId: string,
) {
	const generation = await tx.salesOrderDocumentGeneration.findUnique({
		where: { documentId },
		select: { number: true, orderId: true, companyId: true, shipmentId: true },
	});
	if (!generation?.number) return;
	if (generation.companyId !== companyId)
		throw new NotFoundException("单证不存在或没有读取权限");
	const order = await tx.salesOrder.findFirst({
		where: {
			AND: [
				await salesOrderDocumentWhere(tx as Db, userId, generation.orderId),
				{
					companyId,
					legacySource: null,
					company: { is: { poolState: "PRIVATE" } },
				},
			],
		},
		select: { id: true },
	});
	if (!order) throw new NotFoundException("单证不存在或没有读取权限");
	if (
		generation.shipmentId &&
		!(await tx.shipment.findFirst({
			where: {
				AND: [
					{
						id: generation.shipmentId,
						companyId,
						orders: { some: { orderId: order.id } },
					},
					await shipmentReadWhere(tx, userId),
				],
			},
			select: { id: true },
		}))
	)
		throw new NotFoundException("单证不存在或没有读取权限");
}

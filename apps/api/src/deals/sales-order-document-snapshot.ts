import { createHash } from "node:crypto";
import { WORKSPACE_ID } from "@crm/auth";
import { type Db, Prisma } from "@crm/db";
import { NotFoundException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { orderBalance } from "../receipts/receipts.logic";
import { fundAccountFields, maskBankNumber } from "./order-fund-account";
import { approvedSalesOrderWhere } from "./sales-order-scope";

export async function salesOrderDocumentWhere(
	database: Db,
	userId: string,
	orderId: string,
): Promise<Prisma.SalesOrderWhereInput> {
	const access = new AccessService(database);
	const context = await access.requestContext(userId, "deals.orders", false);
	const customerScope = await access.scope(userId, "company", "read");
	return {
		id: orderId,
		AND: [
			(context?.scopes.SalesOrder as Prisma.SalesOrderWhereInput) ?? {},
			{ company: { is: customerScope } },
		],
	};
}

export async function salesOrderDocumentSnapshot(
	database: Db,
	userId: string,
	orderId: string,
	numbered = false,
) {
	const order = await database.salesOrder.findFirst({
		where: {
			AND: [
				await salesOrderDocumentWhere(database, userId, orderId),
				approvedSalesOrderWhere(),
			],
		},
		select: {
			id: true,
			orderNumber: true,
			status: true,
			currency: true,
			totalAmount: true,
			orderName: true,
			orderDate: true,
			companyId: true,
			exchangeRate: true,
			additionCostAmount: true,
			importedReceivedCny: true,
			importedOutstandingCny: true,
			payments: {
				where: { receivedAt: { not: null } },
				select: { amount: true },
			},
			receiptAllocations: {
				where: {
					paymentId: { not: null },
					sampleFeeCreditRequestId: { not: null },
					receipt: { voidedAt: null },
				},
				select: { orderAmount: true },
			},
			incoterm: true,
			paymentTerms: true,
			notes: true,
			createdAt: true,
			updatedAt: true,
			productionStart: true,
			productionEnd: true,
			shipDate: true,
			deliveryDate: true,
			packingRequirements: true,
			deliveryTerms: true,
			portOfLoading: true,
			portOfDischarge: true,
			fundAccount: { select: fundAccountFields },
			dealId: true,
			company: {
				select: {
					id: true,
					name: true,
					domain: true,
					country: true,
					city: true,
					address: true,
				},
			},
			items: {
				orderBy: [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }],
				select: {
					id: true,
					sku: true,
					description: true,
					quantity: true,
					unitPrice: true,
					totalPrice: true,
					unit: true,
				},
			},
		},
	});
	if (!order) throw new NotFoundException("销售订单不存在或没有读取权限");
	const { address, ...customer } = order.company;
	const sampleFeeApplied =
		!numbered && order.receiptAllocations.length
			? order.receiptAllocations.reduce(
					(total, item) => total.plus(item.orderAmount),
					new Prisma.Decimal(0),
				)
			: null;
	const seller = numbered
		? await database.organization.findUnique({
				where: { id: WORKSPACE_ID },
				select: { name: true },
			})
		: null;
	const snapshot = {
		schemaVersion: 1 as const,
		order: {
			id: order.id,
			number: order.orderNumber,
			status: order.status,
			currency: order.currency,
			totalAmount: order.totalAmount.toFixed(2),
			...(sampleFeeApplied
				? {
						sampleFeeApplied: sampleFeeApplied.toFixed(2),
						outstandingAmount: orderBalance(order).outstanding.toFixed(2),
					}
				: {}),
			incoterm: order.incoterm,
			paymentTerms: order.paymentTerms,
			notes: order.notes,
			createdAt: order.createdAt.toISOString(),
			updatedAt: order.updatedAt.toISOString(),
			productionStart: order.productionStart?.toISOString() ?? null,
			productionEnd: order.productionEnd?.toISOString() ?? null,
			shipDate: order.shipDate?.toISOString() ?? null,
			deliveryDate: order.deliveryDate?.toISOString() ?? null,
			...(numbered
				? {
						packingRequirements: order.packingRequirements,
						deliveryTerms: order.deliveryTerms,
						portOfLoading: order.portOfLoading,
						portOfDischarge: order.portOfDischarge,
					}
				: {}),
		},
		dealId: order.dealId,
		customer: numbered ? { ...customer, address } : customer,
		...(seller ? { seller } : {}),
		...(order.fundAccount ? { fundAccount: order.fundAccount } : {}),
		items: order.items.map((item) => ({
			id: item.id,
			sku: item.sku,
			description: item.description,
			quantity: item.quantity.toFixed(numbered ? 4 : 3),
			unitPrice: item.unitPrice.toFixed(numbered ? 6 : 2),
			totalPrice: item.totalPrice.toFixed(2),
			...(numbered ? { unit: item.unit } : {}),
		})),
	};
	return documentSnapshotWithHash(snapshot);
}

export function documentSnapshotWithHash<T>(snapshot: T) {
	return {
		snapshot,
		sha256: createHash("sha256").update(JSON.stringify(snapshot)).digest("hex"),
	};
}

type OrderSnapshot = Awaited<
	ReturnType<typeof salesOrderDocumentSnapshot>
>["snapshot"];
export type OrderDocumentSnapshot = Omit<OrderSnapshot, "items"> & {
	document?: { number: string };
	shipment?: Record<string, string | null>;
	items: Array<
		OrderSnapshot["items"][number] & {
			cartonCount?: string | null;
			netWeight?: string | null;
			grossWeight?: string | null;
			volume?: string | null;
		}
	>;
};

export function maskDocumentFundAccount(snapshot: OrderDocumentSnapshot) {
	return snapshot.fundAccount
		? {
				...snapshot,
				fundAccount: {
					...snapshot.fundAccount,
					number: maskBankNumber(snapshot.fundAccount.number),
				},
			}
		: snapshot;
}

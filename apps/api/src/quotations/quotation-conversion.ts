import type { Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { assertCanMutateOwner, assertCompanyAccess } from "../crm/access";
import { salesOrderDocumentWhere } from "../deals/sales-order-document-snapshot";

type Quote = {
	id: string;
	companyId: string;
	rootQuotationId: string | null;
};

export function quotationChain(quote: Quote) {
	const root = quote.rootQuotationId ?? quote.id;
	return {
		companyId: quote.companyId,
		dealId: null,
		OR: [{ id: root }, { rootQuotationId: root }],
	} satisfies Prisma.QuotationWhereInput;
}

export async function assertQuoteOrderCustomer(
	tx: Prisma.TransactionClient,
	userId: string,
	companyId: string,
) {
	const db = tx as Db;
	const company = await assertCompanyAccess(db, userId, companyId);
	await assertCanMutateOwner(db, userId, company.ownerId);
	if (!(await customerTaskIsActive(tx, { companyId }, true)))
		throw new ConflictException("客户已进入回收箱，请先恢复");
	const access = await withAccess(null, () =>
		AccessService.effective(db, userId),
	);
	if (
		access.enabled &&
		!grantScopes(access.grants, "sales_order", "read").length
	)
		throw new ForbiddenException("没有销售订单读取权限");
	return company;
}

export async function existingQuotationOrder(
	tx: Prisma.TransactionClient,
	userId: string,
	quote: Quote,
) {
	return withAccess(null, async () => {
		const where = {
			companyId: quote.companyId,
			legacySource: null,
		} satisfies Prisma.SalesOrderWhereInput;
		const select = {
			id: true,
			orderNumber: true,
			status: true,
			sourceQuotationVersion: true,
			quotation: { select: { version: true } },
		} satisfies Prisma.SalesOrderSelect;
		const existing =
			(await tx.salesOrder.findFirst({
				where: { ...where, quotationId: quote.id },
				select,
			})) ??
			(await tx.salesOrder.findFirst({
				where: {
					...where,
					status: { not: "CANCELLED" },
					OR: [
						{ sourceQuotationRootId: quote.rootQuotationId ?? quote.id },
						{ quotation: { is: quotationChain(quote) } },
					],
				},
				select,
			}));
		if (!existing) return { hasOrder: false, order: null };
		const db = tx as Db;
		const access = await AccessService.effective(db, userId);
		if (
			access.enabled &&
			!grantScopes(access.grants, "sales_order", "read").length
		)
			return { hasOrder: true, order: null };
		const visible = await tx.salesOrder.findFirst({
			where: await salesOrderDocumentWhere(db, userId, existing.id),
			select: { id: true },
		});
		return {
			hasOrder: true,
			order: visible
				? {
						id: existing.id,
						orderNumber: existing.orderNumber,
						status: existing.status,
						version:
							existing.sourceQuotationVersion ??
							existing.quotation?.version ??
							null,
					}
				: null,
		};
	});
}

export function quotationOrderItems(
	items: Pick<
		Prisma.QuotationItemGetPayload<object>,
		| "productId"
		| "productName"
		| "specification"
		| "unit"
		| "notes"
		| "sku"
		| "quantity"
		| "unitPrice"
		| "lineTotal"
	>[],
) {
	return items.map((item) => ({
		productId: item.productId,
		productName: item.productName,
		specification: item.specification,
		unit: item.unit,
		notes: item.notes,
		sku: item.sku,
		description: [item.productName, item.specification]
			.filter(Boolean)
			.join(" — "),
		quantity: item.quantity,
		unitPrice: item.unitPrice,
		totalPrice: item.lineTotal,
	}));
}

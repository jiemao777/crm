import type { Prisma } from "@crm/db";
import { type AccessGrant, grantScopes } from "@crm/db/access-policy";

type Scopes = Record<string, Record<string, unknown>>;

export function poolDealOwnerFilter(
	userId: string,
	grants: AccessGrant[],
): Prisma.DealWhereInput {
	return grantScopes(grants, "customer_pool", "read").includes("all")
		? {}
		: { ownerId: userId };
}

export function poolDealReadScope(
	userId: string,
	grants: AccessGrant[],
): Prisma.DealWhereInput {
	return {
		...poolDealOwnerFilter(userId, grants),
		company: { is: { poolState: "PUBLIC" } },
	};
}

export function widenPublicPoolDealReads(
	scopes: Scopes,
	writeScopes: Scopes,
	publicDeal: Prisma.DealWhereInput,
) {
	const { company: _company, ...owner } = publicDeal;
	const publicCustomer = { poolState: "PUBLIC", ...owner };
	const publicOrder = {
		OR: [
			{ deal: { is: publicDeal } },
			{ dealId: null, company: { is: publicCustomer } },
		],
	};
	const widened: Record<string, Record<string, unknown>> = {
		Deal: publicDeal,
		Quotation: publicOrder,
		Sample: publicOrder,
		SampleRevision: { sample: { is: publicOrder } },
		SalesOrder: publicOrder,
		SalesOrderItem: { order: { is: publicOrder } },
		Payment: { order: { is: publicOrder } },
		QuotationItem: { quotation: { is: publicOrder } },
		Company: {
			poolState: "PUBLIC",
			OR: [
				{ deals: { some: owner } },
				{ ...owner, quotations: { some: { dealId: null } } },
				{
					...owner,
					salesOrders: { some: { dealId: null, legacySource: null } },
				},
			],
		},
	};
	for (const [model, extra] of Object.entries(widened)) {
		const original = scopes[model];
		if (!original) continue;
		writeScopes[model] ??= original;
		scopes[model] = { OR: [original, extra] };
	}
}

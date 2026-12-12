import type { Db } from "@crm/db";
import { type AccessResource, grantScopes } from "@crm/db/access-policy";
import { contactDisplayName } from "@crm/db/contact-display-name";
import { activeCustomerScope } from "@crm/db/customer-lifecycle-scopes";
import { Injectable } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { InjectDatabase } from "../database/database.constants";
import { workbenchSalesOrderScope } from "../deals/sales-order-scope";
import { paymentRequestReadScope } from "../payment-requests/payment-requests.service";
import { purchaseOrderReadScope } from "../purchase-orders/purchase-orders.service";
import { shipmentReadScope } from "../shipments/shipments.scope";

export type SearchHit = {
	kind:
		| "company"
		| "contact"
		| "deal"
		| "supplier"
		| "purchaseOrder"
		| "salesOrder"
		| "shipment"
		| "paymentRequest"
		| "receipt";
	id: string;
	label: string;
	detail: string | null;
	iconUrl: string | null;
	iconDarkUrl: string | null;
	iconTone: string | null;
	imageUrl: string | null;
};

const PER_KIND = 5;

@Injectable()
export class SearchService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	private async trade(userId: string, term: string): Promise<SearchHit[]> {
		const service = new AccessService(this.db);
		const authorization = service.requestAuthorization(userId);
		const access = await authorization.effective();
		const scopes = (resource: AccessResource) =>
			grantScopes(access.grants, resource, "read");
		const contains = { contains: term, mode: "insensitive" as const };
		const query = { take: PER_KIND, orderBy: { id: "asc" as const } };
		const hit = (
			kind: SearchHit["kind"],
			id: string,
			label: string,
			detail: string | null = null,
		): SearchHit => ({
			kind,
			id,
			label,
			detail,
			iconUrl: null,
			iconDarkUrl: null,
			iconTone: null,
			imageUrl: null,
		});
		const sales = async () => {
			const context = await service.requestContext(
				userId,
				"deals.orderList",
				false,
				authorization,
			);
			const salesGrants = scopes("sales_order");
			return withAccess(context, () =>
				this.db.salesOrder.findMany({
					...query,
					where: {
						AND: [
							{
								legacySource: null,
								company: {
									is: {
										...activeCustomerScope(),
										...(context?.publicPoolDealReads
											? {}
											: { poolState: "PRIVATE" as const }),
									},
								},
							},
							context?.scopes.SalesOrder ?? {},
							salesGrants.includes("own") && !salesGrants.includes("all")
								? workbenchSalesOrderScope(access.grants, userId, false)
								: {},
							{ OR: [{ orderNumber: contains }, { orderName: contains }] },
						],
					},
					select: { id: true, orderNumber: true, orderName: true },
				}),
			).then((rows) =>
				rows.map((row) =>
					hit("salesOrder", row.id, row.orderNumber, row.orderName),
				),
			);
		};
		const groups = await Promise.all([
			!access.enabled ||
			["sales_order", "company", "customer_pool"].some(
				(resource) => scopes(resource as AccessResource).length,
			)
				? sales()
				: [],
			scopes("supplier").includes("all")
				? this.db.supplier
						.findMany({
							...query,
							where: {
								OR: [
									{ name: contains },
									{ code: contains },
									{ shortName: contains },
								],
							},
							select: { id: true, name: true, code: true },
						})
						.then((rows) =>
							rows.map((row) => hit("supplier", row.id, row.name, row.code)),
						)
				: [],
			scopes("purchase_order").length
				? this.db.purchaseOrder
						.findMany({
							...query,
							where: {
								AND: [
									purchaseOrderReadScope(access),
									{ OR: [{ poNumber: contains }, { legacyNumber: contains }] },
								],
							},
							select: { id: true, poNumber: true, legacyNumber: true },
						})
						.then((rows) =>
							rows.map((row) =>
								hit("purchaseOrder", row.id, row.legacyNumber ?? row.poNumber),
							),
						)
				: [],
			scopes("payment_request").length
				? this.db.paymentRequest
						.findMany({
							...query,
							where: {
								AND: [
									paymentRequestReadScope(access),
									{
										OR: [
											{ requestNumber: contains },
											{ legacyNumber: contains },
											{ payee: contains },
										],
									},
								],
							},
							select: {
								id: true,
								requestNumber: true,
								legacyNumber: true,
								payee: true,
							},
						})
						.then((rows) =>
							rows.map((row) =>
								hit(
									"paymentRequest",
									row.id,
									row.legacyNumber ?? row.requestNumber,
									row.payee,
								),
							),
						)
				: [],
			scopes("shipment").length
				? this.db.shipment
						.findMany({
							...query,
							where: {
								AND: [
									await shipmentReadScope(this.db, access),
									{
										OR: [
											{ shipmentNumber: contains },
											{ legacyNumber: contains },
											{ trackingNo: contains },
										],
									},
								],
							},
							select: { id: true, shipmentNumber: true, legacyNumber: true },
						})
						.then((rows) =>
							rows.map((row) =>
								hit("shipment", row.id, row.legacyNumber ?? row.shipmentNumber),
							),
						)
				: [],
			scopes("receipt").includes("all")
				? this.db.receipt
						.findMany({
							...query,
							where: {
								company: { is: await authorization.companyReadScope() },
								OR: [{ receiptNumber: contains }, { bankReference: contains }],
							},
							select: { id: true, receiptNumber: true },
						})
						.then((rows) =>
							rows.map((row) => hit("receipt", row.id, row.receiptNumber)),
						)
				: [],
		]);
		return groups.flat();
	}

	async quick(q: string, userId?: string): Promise<{ hits: SearchHit[] }> {
		const term = q.trim();
		if (term.length < 2) return { hits: [] };

		const [companies, contacts, deals, trade] = await Promise.all([
			this.db.company.findMany({
				where: {
					OR: [
						{ name: { contains: term, mode: "insensitive" } },
						{ domain: { contains: term, mode: "insensitive" } },
					],
				},
				take: PER_KIND,
				orderBy: { name: "asc" },
				select: {
					id: true,
					name: true,
					domain: true,
					iconUrl: true,
					iconDarkUrl: true,
					iconTone: true,
				},
			}),
			this.db.contact.findMany({
				where: {
					OR: [
						{ nickname: { contains: term, mode: "insensitive" } },
						{ firstName: { contains: term, mode: "insensitive" } },
						{ lastName: { contains: term, mode: "insensitive" } },
						{ email: { contains: term, mode: "insensitive" } },
					],
				},
				take: PER_KIND,
				orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
				select: {
					id: true,
					firstName: true,
					lastName: true,
					nickname: true,
					email: true,
					imageUrl: true,
					company: { select: { name: true } },
				},
			}),
			this.db.deal.findMany({
				where: { name: { contains: term, mode: "insensitive" } },
				take: PER_KIND,
				orderBy: [{ stage: "asc" }, { name: "asc" }],
				select: {
					id: true,
					name: true,
					company: {
						select: {
							name: true,
							iconUrl: true,
							iconDarkUrl: true,
							iconTone: true,
						},
					},
				},
			}),
			userId ? this.trade(userId, term) : [],
		]);

		return {
			hits: [
				...trade,
				...companies.map(
					(company): SearchHit => ({
						kind: "company",
						id: company.id,
						label: company.name,
						detail: company.domain,
						iconUrl: company.iconUrl,
						iconDarkUrl: company.iconDarkUrl,
						iconTone: company.iconTone,
						imageUrl: null,
					}),
				),
				...contacts.map(
					(contact): SearchHit => ({
						kind: "contact",
						id: contact.id,
						label: contactDisplayName(contact) || (contact.email ?? "Unnamed"),
						detail: contact.company?.name ?? contact.email,
						iconUrl: null,
						iconDarkUrl: null,
						iconTone: null,
						imageUrl: contact.imageUrl,
					}),
				),
				...deals.map(
					(deal): SearchHit => ({
						kind: "deal",
						id: deal.id,
						label: deal.name,
						detail: deal.company.name,
						iconUrl: deal.company.iconUrl,
						iconDarkUrl: deal.company.iconDarkUrl,
						iconTone: deal.company.iconTone,
						imageUrl: null,
					}),
				),
			],
		};
	}
}

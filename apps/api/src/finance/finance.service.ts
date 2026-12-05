import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { businessDay } from "../dashboard/dashboard-workbench";
import { InjectDatabase } from "../database/database.constants";
import { receivableOrderWhere } from "../receipts/receipts.logic";
import { paginate, resolveOrderBy } from "../trpc/list-input";
import type {
	payablesInput,
	profitInput,
	receivablesInput,
} from "./finance.contracts";

const day = (value: Date | null) => value?.toISOString().slice(0, 10) ?? null;
const search = (value: string) => ({
	contains: value,
	mode: "insensitive" as const,
});
const named = { select: { id: true, name: true } } as const;
const orderHeader = {
	id: true,
	orderNumber: true,
	orderName: true,
	orderDate: true,
	company: named,
	currency: true,
	totalAmount: true,
} as const;
const consistent = {
	isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
};
const nullableSort = (sort: Prisma.SortOrder) => ({
	sort,
	nulls: "last" as const,
});

@Injectable()
export class FinanceService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	async receivables(
		userId: string,
		input: z.infer<typeof receivablesInput>,
		now = new Date(),
	) {
		const scope = await this.scope(userId);
		const today = businessDay(now);
		const where: Prisma.FinanceReceivableWhereInput = {
			order: {
				is: {
					AND: [
						receivableOrderWhere(input.companyId),
						{ company: { is: scope } },
						input.q
							? {
									OR: [
										{ orderNumber: search(input.q) },
										{ orderName: search(input.q) },
										{ company: { name: search(input.q) } },
									],
								}
							: {},
					],
				},
			},
			...(input.overdue ? { nextExpectedAt: { lt: today } } : {}),
		};
		const orderBy =
			resolveOrderBy<Prisma.FinanceReceivableOrderByWithRelationInput>(
				input,
				{
					orderDate: (dir) => ({ order: { orderDate: nullableSort(dir) } }),
					outstandingCny: (dir) => ({ outstandingCny: nullableSort(dir) }),
					nextExpectedAt: (dir) => ({ nextExpectedAt: nullableSort(dir) }),
				},
				{ order: { orderDate: nullableSort("asc") } },
			);
		const [rows, totals, overdue] = await this.db.$transaction(
			[
				this.db.financeReceivable.findMany({
					where,
					orderBy: [orderBy, { id: "asc" }],
					...paginate(input),
					include: { order: { select: orderHeader } },
				}),
				this.db.financeReceivable.aggregate({
					where,
					_sum: { outstandingCny: true },
					_count: { _all: true, outstandingCny: true },
				}),
				this.db.financeReceivable.count({
					where: { ...where, nextExpectedAt: { lt: today } },
				}),
			],
			consistent,
		);
		return {
			rows: rows.map(
				({ order, received, outstanding, outstandingCny, nextExpectedAt }) => ({
					...order,
					orderDate: day(order.orderDate),
					totalAmount: order.totalAmount.toString(),
					receivedAmount: received.toString(),
					outstandingAmount: outstanding.toString(),
					outstandingCny: outstandingCny?.toString() ?? null,
					nextExpectedAt: day(nextExpectedAt),
					overdue: !!nextExpectedAt && nextExpectedAt < today,
				}),
			),
			total: totals._count._all,
			page: input.page,
			pageSize: input.pageSize,
			summary: {
				outstandingCny: totals._sum.outstandingCny?.toString() ?? "0",
				unconverted: totals._count._all - totals._count.outstandingCny,
				overdue,
			},
		};
	}

	async payables(userId: string, input: z.infer<typeof payablesInput>) {
		await this.requireReport(userId);
		const where: Prisma.FinancePayableWhereInput = {
			order: {
				is: {
					supplierId: input.supplierId,
					...(input.q
						? {
								OR: [
									{ poNumber: search(input.q) },
									{ supplier: { name: search(input.q) } },
								],
							}
						: {}),
				},
			},
		};
		const orderBy =
			resolveOrderBy<Prisma.FinancePayableOrderByWithRelationInput>(
				input,
				{
					orderDate: (dir) => ({ order: { orderDate: nullableSort(dir) } }),
					outstandingCny: (dir) => ({ outstandingCny: nullableSort(dir) }),
				},
				{ order: { orderDate: nullableSort("asc") } },
			);
		const [rows, totals, unlinked, paidByRequest] = await this.db.$transaction(
			async (tx) => {
				const [rows, totals, requests] = await Promise.all([
					tx.financePayable.findMany({
						where,
						orderBy: [orderBy, { id: "asc" }],
						...paginate(input),
						include: {
							order: {
								select: {
									poNumber: true,
									orderDate: true,
									status: true,
									supplier: named,
									currency: true,
									totalAmount: true,
								},
							},
						},
					}),
					tx.financePayable.aggregate({
						where,
						_sum: { outstandingCny: true },
						_count: { _all: true, outstandingCny: true },
					}),
					tx.paymentRequest.findMany({
						where: {
							legacySource: null,
							purchaseOrderId: null,
							status: "APPROVED",
							...(input.supplierId ? { supplierId: input.supplierId } : {}),
						},
						orderBy: [
							{ dueDate: { sort: "asc", nulls: "last" } },
							{ id: "asc" },
						],
						take: 100,
						select: {
							id: true,
							requestNumber: true,
							payee: true,
							currency: true,
							amount: true,
							dueDate: true,
							supplier: { select: { id: true, name: true } },
						},
					}),
				]);
				const amounts = await tx.supplierPayment.groupBy({
					by: ["paymentRequestId"],
					where: {
						paymentRequestId: { in: requests.map((row) => row.id) },
						voidedAt: null,
					},
					_sum: { amount: true },
				});
				return [
					rows,
					totals,
					requests,
					new Map(
						amounts.map((row) => [row.paymentRequestId, row._sum.amount]),
					),
				] as const;
			},
			consistent,
		);
		return {
			rows: rows.map(
				({
					id,
					order,
					requested,
					paid,
					paidBase,
					outstanding,
					outstandingCny,
				}) => ({
					id,
					...order,
					orderDate: day(order.orderDate),
					totalAmount: order.totalAmount?.toString() ?? "0",
					requestedAmount: requested?.toString() ?? null,
					paidAmount: paid.toString(),
					paidBaseAmount: paidBase.toString(),
					outstandingAmount: outstanding.toString(),
					outstandingCny: outstandingCny?.toString() ?? null,
				}),
			),
			total: totals._count._all,
			page: input.page,
			pageSize: input.pageSize,
			summary: {
				outstandingCny: totals._sum.outstandingCny?.toString() ?? "0",
				unconverted: totals._count._all - totals._count.outstandingCny,
			},
			approvedRequests: unlinked.map((request) => {
				const paid = paidByRequest.get(request.id) ?? 0;
				return {
					id: request.id,
					requestNumber: request.requestNumber,
					supplier: request.supplier,
					payee: request.payee,
					currency: request.currency,
					amount: request.amount.toString(),
					remainingAmount: request.amount.minus(paid).toString(),
					dueDate: day(request.dueDate),
				};
			}),
		};
	}

	async profit(userId: string, input: z.infer<typeof profitInput>) {
		const scope = await this.scope(userId);
		const where: Prisma.FinanceProfitWhereInput = {
			order: {
				is: {
					AND: [
						receivableOrderWhere(),
						{ company: { is: scope } },
						{
							orderDate: {
								gte: input.from ? new Date(input.from) : undefined,
								lte: input.to ? new Date(input.to) : undefined,
							},
						},
						input.q
							? {
									OR: [
										{ orderNumber: search(input.q) },
										{ company: { name: search(input.q) } },
									],
								}
							: {},
					],
				},
			},
		};
		const orderBy =
			resolveOrderBy<Prisma.FinanceProfitOrderByWithRelationInput>(
				input,
				{
					orderDate: (dir) => ({ order: { orderDate: nullableSort(dir) } }),
					revenueCny: (dir) => ({ revenueCny: nullableSort(dir) }),
					grossProfitCny: (dir) => ({ grossProfitCny: nullableSort(dir) }),
					grossMargin: (dir) => ({ grossMargin: nullableSort(dir) }),
				},
				{ order: { orderDate: nullableSort("asc") } },
			);
		const [rows, totals, withoutPurchase] = await this.db.$transaction(
			[
				this.db.financeProfit.findMany({
					where,
					orderBy: [orderBy, { id: "asc" }],
					...paginate(input),
					include: { order: { select: orderHeader } },
				}),
				this.db.financeProfit.aggregate({
					where,
					_sum: {
						revenueCny: true,
						purchaseCostCny: true,
						grossProfitCny: true,
						receivedCny: true,
						paidCny: true,
					},
					_count: { _all: true, revenueCny: true },
				}),
				this.db.financeProfit.count({
					where: { ...where, hasPurchase: false },
				}),
			],
			consistent,
		);
		return {
			rows: rows.map((row) => ({
				...row.order,
				orderDate: day(row.order.orderDate),
				totalAmount: row.order.totalAmount.toString(),
				revenueCny: row.revenueCny?.toString() ?? null,
				purchaseCostCny: row.purchaseCostCny.toString(),
				grossProfitCny: row.grossProfitCny?.toString() ?? null,
				grossMargin: row.grossMargin?.toString() ?? null,
				receivedCny: row.receivedCny?.toString() ?? null,
				paidCny: row.paidCny.toString(),
				cashNetCny: row.cashNetCny?.toString() ?? null,
				hasPurchase: row.hasPurchase,
			})),
			total: totals._count._all,
			page: input.page,
			pageSize: input.pageSize,
			summary: {
				revenueCny: totals._sum.revenueCny?.toString() ?? "0",
				purchaseCostCny: totals._sum.purchaseCostCny?.toString() ?? "0",
				grossProfitCny: totals._sum.grossProfitCny?.toString() ?? "0",
				receivedCny: totals._sum.receivedCny?.toString() ?? "0",
				paidCny: totals._sum.paidCny?.toString() ?? "0",
				unconverted: totals._count._all - totals._count.revenueCny,
				withoutPurchase,
			},
		};
	}

	private async requireReport(userId: string) {
		const access = await this.access.effective(userId);
		if (!grantScopes(access.grants, "finance_report", "read").includes("all"))
			throw new ForbiddenException("没有查看应收应付与利润的权限");
		return access;
	}

	private async scope(userId: string): Promise<Prisma.CompanyWhereInput> {
		const access = await this.requireReport(userId);
		if (access.enabled && !grantScopes(access.grants, "company", "read").length)
			throw new ForbiddenException(
				"请联系管理员分配客户读取范围，以查看对应客户的财务记录",
			);
		return this.access.scope(userId, "company");
	}
}

import { isWorkspaceAdmin } from "@crm/auth";
import { type Db, Prisma } from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { activeCustomerScope } from "@crm/db/customer-lifecycle-scopes";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Inject,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { AccessService } from "../access/access.service";
import { InjectDatabase } from "../database/database.constants";
import {
	cleanText,
	financeDecimal,
	reserveFinanceNumber,
} from "../payment-requests/payment-requests.logic";
import { paginate, resolveOrderBy } from "../trpc/list-input";
import {
	sampleFeeBalanceSelect,
	sumSampleFeeBalances,
} from "./order-sample-credits";
import type {
	ReceiptAllocationInput,
	receiptAllocateInput,
	receiptCreateInput,
	receiptListInput,
	receiptOptionsInput,
	receiptVoidInput,
	sampleCreditFulfillInput,
	sampleCreditOptionsInput,
	sampleCreditQueueInput,
	sampleCreditRejectInput,
	sampleCreditReverseInput,
	sampleFeeConfigureInput,
	sampleReceiptLinkInput,
} from "./receipts.contracts";
import {
	checkAllocations,
	orderBalance,
	type ReceivableOrder,
	receivableOrderSelect,
	receivableOrderWhere,
} from "./receipts.logic";

type Tx = Prisma.TransactionClient;
type Access = Awaited<ReturnType<typeof AccessService.effective>>;
const day = (value: Date | null) => value?.toISOString().slice(0, 10) ?? null;
const search = (value: string) => ({
	contains: value,
	mode: "insensitive" as const,
});
const named = { id: true, name: true } as const;
const sampleReceiptLabel = { id: true, product: true } as const;

const SORTABLE = {
	receiptNumber: (direction) => [{ receiptNumber: direction }, { id: "asc" }],
	receiptDate: (direction) => [{ receiptDate: direction }, { id: "asc" }],
	amount: (direction) => [{ amount: direction }, { id: "asc" }],
} satisfies Record<
	string,
	(direction: "asc" | "desc") => Prisma.ReceiptOrderByWithRelationInput[]
>;

function allocatedOf(
	rows: Array<{ receiptAmount: Prisma.Decimal; paymentId: string | null }>,
) {
	return rows
		.filter((row) => row.paymentId)
		.reduce((sum, row) => sum.plus(row.receiptAmount), financeDecimal(0));
}

@Injectable()
export class ReceiptsService {
	constructor(
		@InjectDatabase() private readonly db: Db,
		@Inject(AccessService) private readonly access: AccessService,
	) {}

	async list(userId: string, input: z.infer<typeof receiptListInput>) {
		const access = await this.readable(userId);
		const where = {
			AND: [
				{ company: { is: await this.companyScope(userId) } },
				input.companyId ? { companyId: input.companyId } : {},
				input.state === "unallocated"
					? { balance: { is: { unallocated: { gt: 0 } } } }
					: {},
				input.state === "voided"
					? { voidedAt: { not: null } }
					: input.state === "all"
						? {}
						: { voidedAt: null },
				input.q
					? {
							OR: [
								{ receiptNumber: search(input.q) },
								{ bankReference: search(input.q) },
								{ company: { name: search(input.q) } },
							],
						}
					: {},
			],
		} satisfies Prisma.ReceiptWhereInput;
		const [rows, total] = await this.db.$transaction(
			[
				this.db.receipt.findMany({
					where,
					...paginate(input),
					include: {
						company: { select: named },
						fundAccount: { select: named },
						balance: { select: { allocated: true, unallocated: true } },
						sample: { select: sampleReceiptLabel },
					},
					orderBy: resolveOrderBy<Prisma.ReceiptOrderByWithRelationInput[]>(
						input,
						SORTABLE,
						[{ receiptDate: "desc" }, { createdAt: "desc" }, { id: "desc" }],
					),
				}),
				this.db.receipt.count({ where }),
			],
			{ isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
		);
		const shaped = rows.map((row) => {
			const allocated = row.balance?.allocated ?? financeDecimal(0);
			return {
				id: row.id,
				receiptNumber: row.receiptNumber,
				company: row.company,
				sample: row.sample,
				fundAccount: row.fundAccount,
				receiptDate: day(row.receiptDate),
				currency: row.currency,
				amount: row.amount.toString(),
				allocatedAmount: allocated.toString(),
				unallocatedAmount: row.balance?.unallocated.toString() ?? "0",
				bankReference: row.bankReference,
				voidedAt: row.voidedAt?.toISOString() ?? null,
			};
		});
		return {
			rows: shaped,
			total,
			page: input.page,
			pageSize: input.pageSize,
			canCreate: grantScopes(access.grants, "receipt", "create").includes(
				"all",
			),
		};
	}

	async detail(userId: string, id: string) {
		const access = await this.readable(userId);
		const row = await this.db.receipt.findFirst({
			where: { id, company: { is: await this.companyScope(userId) } },
			include: {
				company: { select: named },
				fundAccount: { select: named },
				sample: { select: sampleReceiptLabel },
				allocations: {
					include: {
						salesOrder: {
							select: { id: true, orderNumber: true, currency: true },
						},
					},
					orderBy: { createdAt: "asc" },
				},
			},
		});
		if (!row) throw new NotFoundException("找不到收款单");
		const users = await this.db.user.findMany({
			where: {
				id: {
					in: [
						row.createdById,
						row.voidedById,
						...row.allocations.map((item) => item.createdById),
					].filter((value): value is string => !!value),
				},
			},
			select: named,
		});
		const names = new Map(users.map((user) => [user.id, user]));
		const allocated = row.voidedAt
			? financeDecimal(0)
			: allocatedOf(row.allocations);
		return {
			id: row.id,
			version: row.version,
			receiptNumber: row.receiptNumber,
			company: row.company,
			sample: row.sample,
			fundAccount: row.fundAccount,
			receiptDate: day(row.receiptDate),
			currency: row.currency,
			amount: row.amount.toString(),
			allocatedAmount: allocated.toString(),
			unallocatedAmount: row.voidedAt
				? "0"
				: financeDecimal(row.amount).minus(allocated).toString(),
			method: row.method,
			bankReference: row.bankReference,
			notes: row.notes,
			createdBy: names.get(row.createdById ?? "") ?? null,
			createdAt: row.createdAt.toISOString(),
			voidedAt: row.voidedAt?.toISOString() ?? null,
			voidedBy: names.get(row.voidedById ?? "") ?? null,
			voidReason: row.voidReason,
			allocations: row.allocations.map((item) => ({
				id: item.id,
				salesOrder: item.salesOrder,
				orderAmount: item.orderAmount.toString(),
				receiptAmount: item.receiptAmount.toString(),
				active: !!item.paymentId,
				sampleFeeCreditRequestId: item.sampleFeeCreditRequestId,
				reverseReason: item.reverseReason,
				createdBy: names.get(item.createdById ?? "") ?? null,
				createdAt: item.createdAt.toISOString(),
			})),
			canAllocate:
				!row.sampleId &&
				!row.voidedAt &&
				financeDecimal(row.amount).gt(allocated) &&
				grantScopes(access.grants, "receipt", "create").includes("all"),
			canVoid:
				!row.voidedAt &&
				(!row.sampleId || !allocated.gt(0)) &&
				grantScopes(access.grants, "receipt", "void").includes("all"),
			canLinkSample:
				!row.voidedAt &&
				!row.sampleId &&
				!row.allocations.length &&
				grantScopes(access.grants, "receipt", "create").includes("all"),
		};
	}

	async options(userId: string, input: z.infer<typeof receiptOptionsInput>) {
		await this.readable(userId);
		const scope = await this.companyScope(userId);
		const [companies, fundAccounts, orders, sampleTargets] = await Promise.all([
			this.db.company.findMany({
				where: {
					AND: [
						scope,
						activeCustomerScope(),
						{ poolState: "PRIVATE" },
						input.companyQuery
							? {
									OR: [
										{ name: search(input.companyQuery) },
										{ shortName: search(input.companyQuery) },
									],
								}
							: {},
					],
				},
				orderBy: [{ name: "asc" }, { id: "asc" }],
				take: 30,
				select: named,
			}),
			this.db.fundAccount.findMany({
				where: { active: true },
				orderBy: [{ name: "asc" }, { id: "asc" }],
				select: named,
			}),
			input.companyId
				? this.db.salesOrder.findMany({
						where: {
							AND: [
								receivableOrderWhere(input.companyId),
								{ company: { is: scope } },
							],
						},
						orderBy: [{ orderDate: "asc" }, { id: "asc" }],
						take: 200,
						select: receivableOrderSelect,
					})
				: [],
			input.companyId && input.sampleCurrency
				? this.db.sample.findMany({
						where: {
							companyId: input.companyId,
							archivedAt: null,
							feeCurrency: input.sampleCurrency,
							company: {
								is: {
									AND: [scope, activeCustomerScope(), { poolState: "PRIVATE" }],
								},
							},
						},
						select: sampleReceiptLabel,
						orderBy: [{ createdAt: "desc" }, { id: "desc" }],
						take: 100,
					})
				: [],
		]);
		return {
			companies,
			fundAccounts,
			sampleTargets,
			orders: orders
				.map((order) => ({ order, balance: orderBalance(order) }))
				.filter(({ balance }) => balance.outstanding.gt(0))
				.map(({ order, balance }) => ({
					id: order.id,
					orderNumber: order.orderNumber,
					orderName: order.orderName,
					orderDate: day(order.orderDate),
					currency: order.currency,
					totalAmount: order.totalAmount.toString(),
					exchangeRate: order.exchangeRate?.toString() ?? null,
					receivedAmount: balance.received.toString(),
					outstandingAmount: balance.outstanding.toString(),
				})),
		};
	}

	async create(userId: string, input: z.infer<typeof receiptCreateInput>) {
		return this.write(async (tx) => {
			const access = await this.writable(tx, userId, "create");
			const company = await tx.company.findFirst({
				where: {
					AND: [
						{ id: input.companyId },
						await this.companyScope(userId),
						activeCustomerScope(),
						{ poolState: "PRIVATE" },
					],
				},
				select: { id: true },
			});
			if (!company) throw new BadRequestException("客户不存在或不在可见范围内");
			if (input.sampleId) {
				if (!input.requestKey || input.allocations.length)
					throw new BadRequestException("样品收款须独立登记，再按申请核销");
				const prior = await tx.receipt.findUnique({
					where: { sampleRequestKey: input.requestKey },
					select: {
						id: true,
						receiptNumber: true,
						version: true,
						receiptDate: true,
						companyId: true,
						sampleId: true,
						currency: true,
						amount: true,
						fundAccountId: true,
						method: true,
						bankReference: true,
						notes: true,
					},
				});
				if (prior) {
					if (
						prior.companyId !== input.companyId ||
						prior.sampleId !== input.sampleId ||
						prior.currency !== input.currency ||
						!prior.amount.eq(input.amount) ||
						day(prior.receiptDate) !== input.receiptDate ||
						prior.fundAccountId !== input.fundAccountId ||
						prior.method !== cleanText(input.method) ||
						prior.bankReference !== cleanText(input.bankReference) ||
						prior.notes !== cleanText(input.notes)
					)
						throw new ConflictException("该收款请求已使用，请刷新后重试");
					const { id, receiptNumber, version, receiptDate } = prior;
					return { id, receiptNumber, version, receiptDate };
				}
				await this.requireSampleReceiptTarget(
					tx,
					input.sampleId,
					input.companyId,
					input.currency,
				);
			}
			const account = await tx.fundAccount.findFirst({
				where: { id: input.fundAccountId, active: true },
				select: { id: true },
			});
			if (!account) throw new BadRequestException("入账账户不存在或已停用");
			const amount = financeDecimal(input.amount);
			const orders = await this.lockOrders(
				tx,
				userId,
				input.companyId,
				input.allocations,
			);
			checkAllocations(
				{ currency: input.currency, amount, allocated: financeDecimal(0) },
				input.allocations,
				orders,
			);
			const receipt = await tx.receipt.create({
				data: {
					receiptNumber: await reserveFinanceNumber(
						tx,
						"RCPT",
						input.receiptDate,
					),
					companyId: input.companyId,
					sampleId: input.sampleId,
					sampleRequestKey: input.sampleId ? input.requestKey : undefined,
					receiptDate: new Date(input.receiptDate),
					currency: input.currency,
					amount,
					fundAccountId: input.fundAccountId,
					method: cleanText(input.method),
					bankReference: cleanText(input.bankReference),
					notes: cleanText(input.notes),
					createdById: userId,
				},
				select: {
					id: true,
					receiptNumber: true,
					version: true,
					receiptDate: true,
				},
			});
			await this.allocate(tx, access.userId, receipt, input.allocations);
			await tx.accessAudit.create({
				data: {
					action: "receipt.create",
					targetId: receipt.id,
					actorId: userId,
					after: {
						receiptNumber: receipt.receiptNumber,
						companyId: input.companyId,
						currency: input.currency,
						sampleId: input.sampleId ?? null,
						amount: amount.toString(),
						allocations: input.allocations,
					},
				},
			});
			return receipt;
		});
	}

	async addAllocations(
		userId: string,
		input: z.infer<typeof receiptAllocateInput>,
	) {
		return this.write(async (tx) => {
			await this.writable(tx, userId, "create");
			const receipt = await this.lockReceipt(
				tx,
				userId,
				input.id,
				input.version,
			);
			if (receipt.sampleId)
				throw new BadRequestException("样品费请从样品费抵扣申请核销");
			const orders = await this.lockOrders(
				tx,
				userId,
				receipt.companyId,
				input.allocations,
			);
			checkAllocations(
				{
					currency: receipt.currency,
					amount: receipt.amount,
					allocated: allocatedOf(receipt.allocations),
				},
				input.allocations,
				orders,
			);
			await this.allocate(tx, userId, receipt, input.allocations);
			const updated = await tx.receipt.update({
				where: { id: receipt.id, version: receipt.version, voidedAt: null },
				data: { version: { increment: 1 } },
				select: { id: true, version: true },
			});
			await tx.accessAudit.create({
				data: {
					action: "receipt.allocate",
					targetId: receipt.id,
					actorId: userId,
					after: { allocations: input.allocations },
				},
			});
			return updated;
		});
	}

	async void(userId: string, input: z.infer<typeof receiptVoidInput>) {
		return this.write(async (tx) => {
			await this.writable(tx, userId, "void");
			const receipt = await this.lockReceipt(
				tx,
				userId,
				input.id,
				input.version,
			);
			const paymentIds = receipt.allocations.flatMap(
				(row) => row.paymentId ?? [],
			);
			if (receipt.sampleId && paymentIds.length)
				throw new ConflictException("请先撤销样品费抵扣，再作废原收款");
			if (paymentIds.length)
				await tx.payment.deleteMany({ where: { id: { in: paymentIds } } });
			const updated = await tx.receipt.update({
				where: { id: receipt.id, version: receipt.version, voidedAt: null },
				data: {
					voidedAt: new Date(),
					voidedById: userId,
					voidReason: input.reason,
					version: { increment: 1 },
				},
				select: { id: true, version: true },
			});
			await tx.accessAudit.create({
				data: {
					action: "receipt.void",
					targetId: receipt.id,
					actorId: userId,
					before: {
						receiptNumber: receipt.receiptNumber,
						allocated: allocatedOf(receipt.allocations).toString(),
					},
					after: { voided: true, reason: input.reason },
				},
			});
			return updated;
		});
	}

	async sampleFeeDetail(userId: string, sampleId: string) {
		const scope = await this.access.scope(userId, "company");
		const sample = await this.db.sample.findFirst({
			where: { id: sampleId, company: { is: scope } },
			select: {
				companyId: true,
				company: {
					select: {
						name: true,
						ownerId: true,
						poolState: true,
						fumengLegacyId: true,
						recycleEntry: true,
					},
				},
				product: true,
				archivedAt: true,
				sampleCost: true,
				currency: true,
				feeAmount: true,
				feeCurrency: true,
				feeCreditEligible: true,
				feeVersion: true,
				receipts: { where: { voidedAt: null }, select: sampleFeeBalanceSelect },
			},
		});
		if (!sample) throw new NotFoundException("找不到样品");
		const access = await this.access.effective(userId);
		const amounts = sumSampleFeeBalances(sample.receipts);
		const active =
			!sample.archivedAt &&
			sample.company.poolState === "PRIVATE" &&
			!sample.company.fumengLegacyId &&
			!sample.company.recycleEntry;
		return {
			sampleId,
			companyId: sample.companyId,
			companyName: sample.company.name,
			label: sample.product,
			feeAmount: sample.feeAmount?.toString() ?? null,
			feeCurrency: sample.feeCurrency,
			feeCreditEligible: sample.feeCreditEligible,
			legacyAmount: sample.sampleCost?.toString() ?? null,
			legacyCurrency: sample.currency,
			received: amounts.received.toString(),
			applied: amounts.applied.toString(),
			available:
				active && sample.feeCreditEligible ? amounts.available.toString() : "0",
			outstanding: Prisma.Decimal.max(
				financeDecimal(sample.feeAmount ?? 0).minus(amounts.received),
				0,
			).toString(),
			version: sample.feeVersion,
			canEdit:
				active &&
				(await this.canEditSampleFee(
					this.db,
					access,
					userId,
					sample.companyId,
					sample.company.ownerId,
				)),
			canManageReceipts:
				active &&
				Boolean(sample.feeCurrency) &&
				grantScopes(access.grants, "receipt", "read").includes("all") &&
				grantScopes(access.grants, "receipt", "create").includes("all"),
		};
	}

	async configureSampleFee(
		userId: string,
		input: z.infer<typeof sampleFeeConfigureInput>,
	) {
		return this.write(async (tx) => {
			const access = await AccessService.effective(tx, userId);
			const companyScope = await new AccessService(tx as Db).scope(
				userId,
				"company",
			);
			const sample = await tx.sample.findFirst({
				where: {
					id: input.sampleId,
					archivedAt: null,
					company: {
						is: {
							AND: [
								companyScope,
								activeCustomerScope(),
								{ poolState: "PRIVATE" },
							],
						},
					},
				},
				select: {
					companyId: true,
					company: { select: { ownerId: true } },
					feeCurrency: true,
					feeVersion: true,
					_count: { select: { receipts: true } },
				},
			});
			if (
				!sample ||
				!(await this.canEditSampleFee(
					tx,
					access,
					userId,
					sample.companyId,
					sample.company.ownerId,
				))
			)
				throw new ForbiddenException("没有修改该样品费用的权限");
			if (sample.feeVersion !== input.version)
				throw new ConflictException("样品费用已修改，请刷新后重试");
			if (sample._count.receipts && sample.feeCurrency !== input.feeCurrency)
				throw new ConflictException("样品已有财务凭证，币种必须与原收款一致");
			const result = await tx.sample.update({
				where: { id: input.sampleId, feeVersion: input.version },
				data: {
					feeAmount: input.feeAmount,
					feeCurrency: input.feeCurrency,
					feeCreditEligible: input.feeCreditEligible,
					feeVersion: { increment: 1 },
				},
				select: { id: true, feeVersion: true },
			});
			if (!input.feeCreditEligible || sample.feeCurrency !== input.feeCurrency)
				await tx.sampleFeeCreditRequest.updateMany({
					where: { sampleId: input.sampleId, status: "PENDING" },
					data: {
						status: "CANCELLED",
						resolvedAt: new Date(),
						resolvedById: userId,
						reason: "样品费抵扣条件已变更",
						version: { increment: 1 },
					},
				});
			await this.sampleFeeAudit(tx, userId, result.id, "sample.fee.configure", {
				feeAmount: input.feeAmount,
				feeCurrency: input.feeCurrency,
				feeCreditEligible: input.feeCreditEligible,
			});
			return { id: result.id, version: result.feeVersion };
		});
	}

	async sampleCreditOptions(
		userId: string,
		input: z.infer<typeof sampleCreditOptionsInput>,
	) {
		const scope = await this.access.scope(userId, "company");
		const samples = await this.db.sample.findMany({
			where: {
				companyId: input.companyId,
				archivedAt: null,
				feeCreditEligible: true,
				feeCurrency: input.currency,
				company: {
					is: { AND: [scope, activeCustomerScope(), { poolState: "PRIVATE" }] },
				},
				receipts: {
					some: { voidedAt: null, balance: { is: { unallocated: { gt: 0 } } } },
				},
			},
			orderBy: [{ createdAt: "desc" }, { id: "desc" }],
			take: 100,
			select: {
				id: true,
				product: true,
				receipts: { where: { voidedAt: null }, select: sampleFeeBalanceSelect },
			},
		});
		return {
			rows: samples.map((sample) => ({
				sampleId: sample.id,
				label: sample.product,
				available: sumSampleFeeBalances(sample.receipts).available.toString(),
			})),
		};
	}

	async linkSampleReceipt(
		userId: string,
		input: z.infer<typeof sampleReceiptLinkInput>,
	) {
		return this.write(async (tx) => {
			await this.writable(tx, userId, "create");
			const receipt = await this.findScopedReceipt(tx, userId, input.id);
			if (receipt.voidedAt) throw new ConflictException("收款单已作废");
			if (receipt.sampleId === input.sampleId)
				return { id: receipt.id, version: receipt.version };
			if (receipt.version !== input.version)
				throw new ConflictException("收款单已修改，请刷新后重试");
			if (receipt.sampleId || receipt.allocations.length)
				throw new ConflictException("只能关联尚未核销和未关联样品的整笔收款");
			await this.requireSampleReceiptTarget(
				tx,
				input.sampleId,
				receipt.companyId,
				receipt.currency,
			);
			const updated = await tx.receipt.update({
				where: { id: receipt.id, version: receipt.version },
				data: { sampleId: input.sampleId, version: { increment: 1 } },
				select: { id: true, version: true },
			});
			await this.sampleFeeAudit(tx, userId, receipt.id, "receipt.sample.link", {
				sampleId: input.sampleId,
			});
			return updated;
		});
	}

	async sampleFeeQueue(
		userId: string,
		input: z.infer<typeof sampleCreditQueueInput>,
	) {
		const access = await this.readable(userId);
		const scope = await this.companyScope(userId);
		const where = {
			status: { in: ["PENDING", "APPLIED"] },
			...(input.orderId ? { salesOrderId: input.orderId } : {}),
			salesOrder: { company: { is: scope } },
		} satisfies Prisma.SampleFeeCreditRequestWhereInput;
		const [requests, total] = await this.db.$transaction(
			[
				this.db.sampleFeeCreditRequest.findMany({
					where,
					...paginate(input),
					orderBy: [{ status: "asc" }, { createdAt: "desc" }, { id: "desc" }],
					select: {
						id: true,
						amount: true,
						currency: true,
						status: true,
						version: true,
						sample: {
							select: {
								id: true,
								product: true,
								feeCreditEligible: true,
								archivedAt: true,
							},
						},
						salesOrder: {
							select: {
								id: true,
								orderNumber: true,
								status: true,
								approvalState: true,
								company: { select: named },
							},
						},
						allocations: {
							where: { paymentId: { not: null } },
							select: {
								id: true,
								orderAmount: true,
								receipt: { select: { receiptNumber: true } },
							},
							orderBy: { createdAt: "asc" },
						},
					},
				}),
				this.db.sampleFeeCreditRequest.count({ where }),
			],
			{ isolationLevel: "RepeatableRead" },
		);
		const canProcess = grantScopes(access.grants, "receipt", "create").includes(
			"all",
		);
		return {
			rows: requests.map(({ amount, allocations, ...request }) => ({
				...request,
				amount: amount.toString(),
				allocations: allocations.map(({ orderAmount, ...row }) => ({
					...row,
					amount: orderAmount.toString(),
				})),
				canFulfill:
					canProcess &&
					request.status === "PENDING" &&
					request.sample.feeCreditEligible &&
					!request.sample.archivedAt &&
					request.salesOrder.approvalState === "APPROVED" &&
					!["DRAFT", "CANCELLED"].includes(request.salesOrder.status),
				canReject: canProcess && request.status === "PENDING",
			})),
			total,
			canReverse: grantScopes(access.grants, "receipt", "void").includes("all"),
		};
	}

	async fulfillSampleFeeCredit(
		userId: string,
		input: z.infer<typeof sampleCreditFulfillInput>,
	) {
		return this.write(async (tx) => {
			await this.writable(tx, userId, "create");
			const scope = await this.companyScope(userId);
			const request = await this.findSampleCredit(tx, userId, input.id);
			if (request.status === "APPLIED")
				return { id: request.id, version: request.version };
			this.requirePendingSampleCredit(request, input.version);
			await tx.$queryRaw`SELECT id FROM "salesOrder" WHERE id = ${request.salesOrderId} FOR UPDATE`;
			const order = await tx.salesOrder.findFirst({
				where: {
					AND: [
						{
							id: request.salesOrderId,
							approvalState: "APPROVED",
							currency: request.currency,
						},
						receivableOrderWhere(),
						{ company: { is: scope } },
					],
				},
				select: receivableOrderSelect,
			});
			if (!order)
				throw new ConflictException(
					"订单须审批通过且进入可核销状态，币种应与样品费一致",
				);
			const sample = await this.requireSampleReceiptTarget(
				tx,
				request.sampleId,
				order.companyId,
				order.currency,
			);
			if (!sample.feeCreditEligible)
				throw new ConflictException("该样品费已停止抵扣");
			if (request.amount.gt(orderBalance(order).outstanding))
				throw new ConflictException("抵扣金额超过该订单待收金额");
			await tx.$queryRaw`SELECT id FROM "receipt" WHERE "sampleId" = ${request.sampleId} AND "voidedAt" IS NULL ORDER BY id FOR UPDATE`;
			const receipts = await tx.receipt.findMany({
				where: {
					sampleId: request.sampleId,
					companyId: order.companyId,
					currency: request.currency,
					voidedAt: null,
				},
				orderBy: [{ receiptDate: "asc" }, { id: "asc" }],
				select: {
					id: true,
					receiptNumber: true,
					receiptDate: true,
					...sampleFeeBalanceSelect,
				},
			});
			if (request.amount.gt(sumSampleFeeBalances(receipts).available))
				throw new ConflictException(
					"可抵扣样品费余额不足，请重新核对到账和已抵扣金额",
				);
			let remaining = request.amount;
			for (const receipt of receipts) {
				if (!remaining.gt(0)) break;
				const amount = Prisma.Decimal.min(
					remaining,
					receipt.balance?.unallocated ?? receipt.amount,
				);
				if (!amount.gt(0)) continue;
				await this.allocate(
					tx,
					userId,
					receipt,
					[
						{
							salesOrderId: order.id,
							orderAmount: amount.toString(),
							receiptAmount: amount.toString(),
						},
					],
					request.id,
				);
				await tx.receipt.update({
					where: { id: receipt.id },
					data: { version: { increment: 1 } },
				});
				remaining = remaining.minus(amount);
			}
			return this.resolveSampleCredit(tx, userId, request.id, "APPLIED", null);
		});
	}

	async rejectSampleFeeCredit(
		userId: string,
		input: z.infer<typeof sampleCreditRejectInput>,
	) {
		return this.write(async (tx) => {
			await this.writable(tx, userId, "create");
			const request = await this.findSampleCredit(tx, userId, input.id);
			if (request.status === "REJECTED" && request.reason === input.reason)
				return { id: request.id, version: request.version };
			this.requirePendingSampleCredit(request, input.version);
			return this.resolveSampleCredit(
				tx,
				userId,
				request.id,
				"REJECTED",
				input.reason,
			);
		});
	}

	async reverseSampleFeeCredit(
		userId: string,
		input: z.infer<typeof sampleCreditReverseInput>,
	) {
		return this.write(async (tx) => {
			await this.writable(tx, userId, "void");
			const request = await this.findSampleCredit(tx, userId, input.id);
			await tx.$queryRaw`SELECT id FROM "salesOrder" WHERE id = ${request.salesOrderId} FOR UPDATE`;
			const allocation = await tx.receiptAllocation.findFirst({
				where: { id: input.allocationId, sampleFeeCreditRequestId: request.id },
				select: {
					id: true,
					receiptId: true,
					paymentId: true,
					reversedAt: true,
				},
			});
			if (!allocation) throw new NotFoundException("找不到该笔样品费抵扣");
			if (allocation.reversedAt)
				return { id: request.id, version: request.version };
			if (
				request.version !== input.version ||
				request.status !== "APPLIED" ||
				!allocation.paymentId
			)
				throw new ConflictException("抵扣记录已修改，请刷新后重试");
			await tx.$queryRaw`SELECT id FROM "receipt" WHERE id = ${allocation.receiptId} FOR UPDATE`;
			await tx.payment.delete({ where: { id: allocation.paymentId } });
			await tx.receiptAllocation.update({
				where: { id: allocation.id },
				data: {
					reversedAt: new Date(),
					reversedById: userId,
					reverseReason: input.reason,
				},
			});
			await tx.receipt.update({
				where: { id: allocation.receiptId },
				data: { version: { increment: 1 } },
			});
			const remaining = await tx.receiptAllocation.count({
				where: {
					sampleFeeCreditRequestId: request.id,
					paymentId: { not: null },
				},
			});
			await this.sampleFeeAudit(
				tx,
				userId,
				allocation.id,
				"sample.fee.reverse",
				{ reason: input.reason, requestId: request.id },
			);
			return this.resolveSampleCredit(
				tx,
				userId,
				request.id,
				remaining ? "APPLIED" : "REVERSED",
				input.reason,
			);
		});
	}

	private async canEditSampleFee(
		tx: Tx,
		access: Access,
		userId: string,
		companyId: string,
		ownerId: string | null,
	) {
		if (!access.enabled)
			return isWorkspaceAdmin(access.systemRole) || userId === ownerId;
		const updateScope = await new AccessService(tx as Db).scope(
			userId,
			"company",
			"update",
		);
		return Boolean(
			await tx.company.findFirst({
				where: { AND: [{ id: companyId }, updateScope] },
				select: { id: true },
			}),
		);
	}

	private async requireSampleReceiptTarget(
		tx: Tx,
		sampleId: string,
		companyId: string,
		currency: string,
	) {
		const sample = await tx.sample.findFirst({
			where: {
				id: sampleId,
				companyId,
				archivedAt: null,
				feeCurrency: currency,
				company: {
					is: { AND: [activeCustomerScope(), { poolState: "PRIVATE" }] },
				},
			},
			select: { id: true, feeCreditEligible: true },
		});
		if (!sample)
			throw new BadRequestException(
				"样品不存在、已归档，或收款客户和币种与样品不一致",
			);
		return sample;
	}

	private async findSampleCredit(tx: Tx, userId: string, id: string) {
		const request = await tx.sampleFeeCreditRequest.findFirst({
			where: {
				id,
				salesOrder: { company: { is: await this.companyScope(userId) } },
			},
		});
		if (!request) throw new NotFoundException("找不到样品费抵扣申请");
		return request;
	}

	private requirePendingSampleCredit(
		request: { status: string; version: number },
		version: number,
	) {
		if (request.version !== version || request.status !== "PENDING")
			throw new ConflictException("抵扣申请已修改，请刷新后重试");
	}

	private async resolveSampleCredit(
		tx: Tx,
		userId: string,
		id: string,
		status: "APPLIED" | "REJECTED" | "REVERSED",
		reason: string | null,
	) {
		const request = await tx.sampleFeeCreditRequest.update({
			where: { id },
			data: {
				status,
				resolvedAt: new Date(),
				resolvedById: userId,
				reason,
				version: { increment: 1 },
			},
			select: { id: true, version: true },
		});
		await this.sampleFeeAudit(tx, userId, id, "sample.fee.resolve", {
			status,
			reason,
		});
		return request;
	}

	private async sampleFeeAudit(
		tx: Tx,
		userId: string,
		id: string,
		action: string,
		after: Prisma.InputJsonObject,
	) {
		await tx.accessAudit.create({
			data: { action, targetId: id, actorId: userId, after },
		});
	}

	private async allocate(
		tx: Tx,
		userId: string,
		receipt: { id: string; receiptNumber: string; receiptDate: Date },
		rows: ReceiptAllocationInput[],
		sampleFeeCreditRequestId?: string,
	) {
		for (const row of rows) {
			const payment = await tx.payment.create({
				data: {
					orderId: row.salesOrderId,
					kind: "INSTALLMENT",
					amount: financeDecimal(row.orderAmount),
					receivedAt: receipt.receiptDate,
					reference: receipt.receiptNumber,
					notes: sampleFeeCreditRequestId ? "样品费转入" : "收款核销",
				},
				select: { id: true },
			});
			await tx.receiptAllocation.create({
				data: {
					receiptId: receipt.id,
					salesOrderId: row.salesOrderId,
					orderAmount: financeDecimal(row.orderAmount),
					receiptAmount: financeDecimal(row.receiptAmount),
					paymentId: payment.id,
					sampleFeeCreditRequestId,
					createdById: userId,
				},
			});
		}
	}

	private async lockReceipt(
		tx: Tx,
		userId: string,
		id: string,
		version: number,
	) {
		const receipt = await this.findScopedReceipt(tx, userId, id);
		if (receipt.voidedAt) throw new ConflictException("收款单已作废");
		if (receipt.version !== version)
			throw new ConflictException("收款单已被修改，请刷新后重试");
		return receipt;
	}

	private async findScopedReceipt(tx: Tx, userId: string, id: string) {
		const receipt = await tx.receipt.findFirst({
			where: { id, company: { is: await this.companyScope(userId) } },
			select: {
				id: true,
				version: true,
				receiptNumber: true,
				receiptDate: true,
				companyId: true,
				sampleId: true,
				currency: true,
				amount: true,
				voidedAt: true,
				allocations: { select: { receiptAmount: true, paymentId: true } },
			},
		});
		if (!receipt) throw new NotFoundException("找不到收款单");
		return receipt;
	}

	private async lockOrders(
		tx: Tx,
		userId: string,
		companyId: string,
		rows: ReceiptAllocationInput[],
	) {
		if (!rows.length) return new Map<string, ReceivableOrder>();
		const ids = rows.map((row) => row.salesOrderId);
		await tx.$queryRaw`SELECT id FROM "salesOrder" WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
		const orders = await tx.salesOrder.findMany({
			where: {
				AND: [
					{ id: { in: ids } },
					receivableOrderWhere(companyId),
					{ company: { is: await this.companyScope(userId) } },
				],
			},
			select: receivableOrderSelect,
		});
		return new Map(orders.map((order) => [order.id, order]));
	}

	private async readable(userId: string) {
		const access = await this.access.effective(userId);
		if (!grantScopes(access.grants, "receipt", "read").includes("all"))
			throw new ForbiddenException("没有查看收款核销的权限");
		return access;
	}

	private async writable(tx: Tx, userId: string, action: "create" | "void") {
		const access = await AccessService.effective(tx, userId);
		if (!grantScopes(access.grants, "receipt", action).includes("all"))
			throw new ForbiddenException(
				action === "void" ? "没有作废收款单的权限" : "没有登记收款的权限",
			);
		return access;
	}

	private async companyScope(
		userId: string,
	): Promise<Prisma.CompanyWhereInput> {
		const access = await this.access.effective(userId);
		if (access.enabled && !grantScopes(access.grants, "company", "read").length)
			throw new ForbiddenException(
				"请联系管理员分配客户读取范围，以处理对应客户的收款",
			);
		return this.access.scope(
			userId,
			"company",
		) as Promise<Prisma.CompanyWhereInput>;
	}

	private async write<T>(operation: (tx: Tx) => Promise<T>): Promise<T> {
		for (let attempt = 0; ; attempt++) {
			try {
				return await this.db.$transaction(operation, {
					isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
				});
			} catch (error) {
				if (isTransactionWriteConflict(error)) {
					if (attempt >= 7)
						throw new ConflictException("收款数据有并发变更，请刷新后重试");
					await new Promise<void>((resolve) =>
						setTimeout(resolve, 12 * (attempt + 1)),
					);
					continue;
				}
				if (error instanceof Prisma.PrismaClientKnownRequestError) {
					if (error.code === "P2025")
						throw new ConflictException("收款单已被修改，请刷新后重试");
					if (error.code === "P2002")
						throw new ConflictException("收款编号冲突，请刷新后重试");
				}
				throw error;
			}
		}
	}
}

export type { Access };

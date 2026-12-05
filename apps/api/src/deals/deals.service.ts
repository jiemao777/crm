import { randomUUID } from "node:crypto";
import { isWorkspaceAdmin, WORKSPACE_ID } from "@crm/auth";
import {
	ActivityType,
	type Db,
	type DealStage,
	type Incoterm,
	type Prisma,
	Prisma as PrismaNamespace,
	type QuotationStatus,
	type SalesOrderStatus,
} from "@crm/db";
import { grantScopes } from "@crm/db/access-policy";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { paymentPlanInstallments } from "@crm/db/payment-plan-values";
import { quoteLineTotal } from "@crm/db/quotation-pricing";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import { syncLegacySampleRevision } from "../samples/sample-legacy";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	Logger,
	NotFoundException,
} from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { currentAccess, withAccess } from "../access/access-context";
import {
	mayApprove,
	readApproverRestrictions,
} from "../access/approver-restriction";
import { AgentTriggerService } from "../agent/agent-trigger.service";
import { resolveCustomerSourceValue } from "../companies/customer-source-value";
import {
	assertCanMutateOwner,
	assertCompanyAccess,
	assertDealAccess,
	assertPaymentAccess,
	assertQuotationAccess,
	assertSalesOrderAccess,
	assertSampleAccess,
	requireWorkspaceRole,
	resolveOwnerId,
} from "../crm/access";
import {
	ActivityStampService,
	type StampTargets,
} from "../crm/activity-stamp.service";
import { csvRows } from "../crm/csv";
import { blankToNull, fromCents, toCents } from "../crm/values";
import { InjectDatabase } from "../database/database.constants";
import {
	assertQuoteOrderCustomer,
	existingQuotationOrder,
	quotationOrderItems,
} from "../quotations/quotation-conversion";
import { quotationNumber } from "../quotations/quotation-number";
import {
	lockQuotationExchangeRate,
	shanghaiDay,
} from "../quotations/quotation-rate";
import { nextQuotationVersion } from "../quotations/quotation-version";
import type { ConvertCustomerQuotationInput } from "../quotations/quotations.contracts";
import {
	guardOrderSampleCreditsForChange,
	listOrderSampleCreditRequests,
} from "../receipts/order-sample-credits";
import { shipmentReadWhere } from "../shipments/shipments.scope";
import {
	countsByKey,
	FACET_ALL,
	FACET_UNASSIGNED,
	type ListResult,
	paginate,
	resolveOrderBy,
} from "../trpc/list-input";
import {
	CLOSED_INQUIRY_STAGES,
	isClosedInquiryStage,
	isLosingInquiryStage,
	OPEN_INQUIRY_STAGES,
} from "./deal-stage";
import type {
	ClosingWindow,
	DealCreateInput,
	DealListInput,
	DealUpdateInput,
	OrderCreateInput,
	OrderListInput,
	OrderUpdateInput,
	PaymentCreateInput,
	PaymentPlanTemplateInput,
	PaymentUpdateInput,
	QuotationCreateInput,
	QuotationUpdateInput,
	SampleCreateInput,
	SampleUpdateInput,
	SetStageInput,
} from "./deals.contracts";
import { CLOSING_WINDOWS, ORDER_STATUSES } from "./deals.contracts";
import {
	type OrderCnySummary,
	orderAmountCny,
	orderCny,
	orderRate,
	summarizeOrderCny,
} from "./order-cny";
import {
	exchangeRateDay,
	snapshotOrderExchangeRate,
} from "./order-exchange-rate";
import { projectOrderFee, resolveOrderFees } from "./order-fees";
import {
	type OrderFundAccountInput,
	projectOrderFundAccount,
	resolveOrderFundAccount,
} from "./order-fund-account";
import {
	applyOrderSampleChoices,
	type SetOrderSampleChoicesInput,
} from "./order-sample-choices";
import { salesOrderDocumentWhere } from "./sales-order-document-snapshot";
import { salesTotal } from "./sales-order-pricing";
import {
	historicalSalesOrderScope,
	rejectHistoricalSalesOrderWrite,
	requireSalesOrderOperational,
	salesOrderOwnerWhere,
} from "./sales-order-scope";
import { requireSalesOrderSettingsAccess } from "./sales-order-settings-access";
import { assignedSalesOrderWhere } from "./sales-order-workflow.service";

const OWNER_SELECT = {
	id: true,
	name: true,
	email: true,
	image: true,
} as const;

function dealPoolBoundary(): Prisma.DealWhereInput {
	return currentAccess()?.publicPoolDealReads
		? {}
		: { company: { is: { poolState: "PRIVATE" } } };
}

export async function findSalesOrderReadHeader(
	db: Db,
	id: string,
	scope: Prisma.SalesOrderWhereInput = {
		...orderPoolBoundary(),
		legacySource: null,
	},
) {
	const row = await db.salesOrder.findFirst({
		where: { id, ...scope },
		select: {
			dealId: true,
			legacySource: true,
			company: {
				select: { ...COMPANY_SELECT, owner: { select: OWNER_SELECT } },
			},
		},
	});
	if (!row) return null;
	const deal = row.dealId
		? await db.deal.findUnique({
				where: { id: row.dealId },
				select: {
					id: true,
					name: true,
					inquiryNo: true,
					owner: { select: OWNER_SELECT },
				},
			})
		: null;
	if (row.dealId && !deal) return null;
	const { owner: companyOwner, ...company } = row.company;
	return {
		deal: deal && { id: deal.id, name: deal.name, inquiryNo: deal.inquiryNo },
		company,
		owner: row.legacySource ? null : (deal?.owner ?? companyOwner),
	};
}

function orderPoolBoundary(): Prisma.SalesOrderWhereInput {
	return currentAccess()?.publicPoolDealReads
		? {}
		: { company: { is: { poolState: "PRIVATE" } } };
}

async function assertWritableSalesOrderAccess(
	db: Db,
	userId: string,
	id: string,
) {
	try {
		return await assertSalesOrderAccess(db, userId, id);
	} catch (error) {
		if (error instanceof NotFoundException)
			await rejectHistoricalSalesOrderWrite(db, userId, id);
		throw error;
	}
}

export async function ownSalesOrderExportScope(
	db: Db,
	userId: string,
): Promise<Prisma.SalesOrderWhereInput | null> {
	const access = await AccessService.effective(db, userId);
	if (
		!isWorkspaceAdmin(access.systemRole) &&
		!(
			access.enabled &&
			grantScopes(access.grants, "sales_order", "export").includes("own")
		)
	)
		return null;
	return {
		legacySource: null,
		company: { is: { poolState: "PRIVATE" } },
		...salesOrderOwnerWhere(userId),
	};
}

function parseOrderDate(
	value: string | null | undefined,
	fallback: Date | null,
): Date | null {
	if (value === undefined) return fallback;
	if (!value) return null;
	const date = new Date(value);
	if (!Number.isFinite(date.getTime()))
		throw new BadRequestException("订单日期无效");
	return date;
}

async function resolveStatusOption(
	db: Db,
	optionId: string | undefined,
	phase: SalesOrderStatus | undefined,
) {
	const select = { id: true, phase: true, name: true } as const;
	if (optionId !== undefined)
		return db.salesOrderStatusOption.findUnique({
			where: { id: optionId },
			select,
		});
	if (phase === undefined) return null;
	return db.salesOrderStatusOption.findFirst({
		where: { phase },
		orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
		select,
	});
}

async function requirePerformanceOwner(db: Db, ownerId: string) {
	await requireWorkspaceRole(db, ownerId);
	const member = await db.accessMember.findUnique({
		where: { userId: ownerId },
		select: { userId: true },
	});
	if (!member) throw new BadRequestException("业绩归属人不是工作区成员");
}

async function requireMerchandiser(db: Db, userId: string) {
	await requireWorkspaceRole(db, userId);
	const member = await db.accessMember.findUnique({
		where: { userId },
		select: { userId: true },
	});
	if (!member) throw new BadRequestException("跟单员不是工作区成员");
}

async function paymentPlanSnapshot(
	tx: Prisma.TransactionClient,
	paymentPlanId: string,
	expectedVersion?: number,
) {
	const template = await tx.paymentPlanTemplate.findUnique({
		where: { id: paymentPlanId },
	});
	if (!template) throw new BadRequestException("付款计划不存在");
	if (expectedVersion !== undefined && template.version !== expectedVersion)
		throw new ConflictException("付款计划已变化，请刷新重试");
	return {
		paymentPlanId: template.id,
		templateVersion: template.version,
		name: template.name,
		installments: template.installments as Prisma.InputJsonValue,
	};
}

const COMPANY_SELECT = {
	id: true,
	name: true,
	domain: true,
	iconUrl: true,
	iconDarkUrl: true,
	iconTone: true,
	logoUrl: true,
	poolState: true,
} as const;

const SORTABLE: Record<
	string,
	(dir: Prisma.SortOrder) => Prisma.DealOrderByWithRelationInput[]
> = {
	name: (dir) => [{ name: dir }],
	company: (dir) => [{ company: { name: dir } }, { name: "asc" }],
	stage: (dir) => [{ stage: dir }, { expectedOrderDate: "asc" }],
	amount: (dir) => [{ amount: dir }],
	expectedOrderDate: (dir) => [{ expectedOrderDate: dir }],
	createdAt: (dir) => [{ createdAt: dir }],
	owner: (dir) => [{ owner: { name: dir } }, { name: "asc" }],
	lastActivity: (dir) => [{ lastActivityAt: { sort: dir, nulls: "last" } }],
};

const ORDER_SORTABLE: Record<
	string,
	(dir: Prisma.SortOrder) => Prisma.SalesOrderOrderByWithRelationInput[]
> = {
	orderNumber: (dir) => [{ orderNumber: dir }],
	company: (dir) => [{ company: { name: dir } }, { orderNumber: "asc" }],
	status: (dir) => [{ status: dir }, { createdAt: "desc" }],
	total: (dir) => [{ totalAmount: dir }],
	owner: (dir) => [{ deal: { owner: { name: dir } } }, { orderNumber: "asc" }],
	createdAt: (dir) => [{ createdAt: dir }],
};

@Injectable()
export class DealsService {
	private readonly logger = new Logger(DealsService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly stamp: ActivityStampService,
		private readonly agent: AgentTriggerService,
	) {}

	async list(input: DealListInput) {
		const where = this.buildWhere(input);
		const { skip, take } = paginate(input);

		const [rows, total, facetCounts, openValue] = await Promise.all([
			this.db.deal.findMany({
				where,
				skip,
				take,
				orderBy: resolveOrderBy(input, SORTABLE, [{ createdAt: "desc" }]),
				select: {
					id: true,
					name: true,
					inquiryNo: true,
					productSummary: true,
					stage: true,
					amount: true,
					currency: true,
					expectedOrderDate: true,
					quoteValidUntil: true,
					closedAt: true,
					company: { select: COMPANY_SELECT },
					owner: { select: OWNER_SELECT },
					lastActivityAt: true,
					createdAt: true,
				},
			}),
			this.db.deal.count({ where }),
			this.facetCounts(input),
			this.db.deal.groupBy({
				by: ["currency"],
				where: { ...where, stage: { in: [...OPEN_INQUIRY_STAGES] } },
				_sum: { amount: true },
			}),
		]);

		return {
			rows: rows.map(
				({
					amount,
					expectedOrderDate,
					quoteValidUntil,
					closedAt,
					lastActivityAt,
					createdAt,
					...row
				}) => ({
					...row,
					amountCents: toCents(amount),
					expectedOrderDate: expectedOrderDate?.toISOString() ?? null,
					quoteValidUntil: quoteValidUntil?.toISOString() ?? null,
					closedAt: closedAt?.toISOString() ?? null,
					lastActivityAt: lastActivityAt?.toISOString() ?? null,
					createdAt: createdAt.toISOString(),
				}),
			),
			total,
			facetCounts,
			openValue: openValue
				.map((row) => ({
					currency: row.currency,
					valueCents: toCents(row._sum.amount) ?? 0,
				}))
				.filter((row) => row.valueCents !== 0)
				.sort((a, b) => a.currency.localeCompare(b.currency)),
		} satisfies ListResult<unknown> & {
			openValue: { currency: string; valueCents: number }[];
		};
	}

	async byId(id: string) {
		const deal = await this.db.deal.findUnique({
			where: currentAccess()?.publicPoolDealReads
				? { id }
				: { id, company: { is: { poolState: "PRIVATE" } } },
			select: {
				id: true,
				name: true,
				leadSource: true,
				inquiryNo: true,
				stage: true,
				stageChangedAt: true,
				amount: true,
				currency: true,
				inquiryReceivedAt: true,
				expectedOrderDate: true,
				requiredDeliveryDate: true,
				productSummary: true,
				specification: true,
				quantity: true,
				unit: true,
				targetPrice: true,
				incoterm: true,
				originPort: true,
				destinationPort: true,
				paymentTerms: true,
				quoteValidUntil: true,
				quotedAt: true,
				closedAt: true,
				closedReason: true,
				score: true,
				scoreSummary: true,
				scoredAt: true,
				forecastContext: true,
				forecastContextManual: true,
				forecastUpdatedAt: true,
				createdAt: true,
				company: { select: { ...COMPANY_SELECT, industry: true } },
				emailThreads: {
					select: { id: true, subject: true, lastMessageAt: true },
					orderBy: { lastMessageAt: "desc" },
				},
				owner: { select: OWNER_SELECT },
				contacts: {
					select: {
						role: true,
						contact: {
							select: {
								id: true,
								firstName: true,
								lastName: true,
								nickname: true,
								email: true,
								title: true,
								imageUrl: true,
							},
						},
					},
				},
				quotations: {
					orderBy: { version: "desc" },
					select: {
						id: true,
						quoteNumber: true,
						updatedAt: true,
						version: true,
						status: true,
						currency: true,
						incoterm: true,
						originPort: true,
						destinationPort: true,
						paymentTerms: true,
						leadTimeDays: true,
						validUntil: true,
						customerReference: true,
						quotationDate: true,
						paymentNetDays: true,
						deliveryTerms: true,
						packingRequirements: true,
						notes: true,
						subtotal: true,
						total: true,
						sentAt: true,
						createdAt: true,
						items: {
							orderBy: { sortOrder: "asc" },
							select: {
								id: true,
								productId: true,
								productName: true,
								sku: true,
								specification: true,
								quantity: true,
								unit: true,
								unitPrice: true,
								lineTotal: true,
								costAmount: true,
								costCurrency: true,
								notes: true,
							},
						},
					},
				},
			},
		});

		if (!deal) {
			throw new NotFoundException(`No inquiry with id ${id}.`);
		}

		const { contacts, quotations, amount, targetPrice, ...rest } = deal;

		return {
			...rest,
			amountCents: toCents(amount),
			targetPriceCents: toCents(targetPrice),
			stageChangedAt: deal.stageChangedAt.toISOString(),
			inquiryReceivedAt: deal.inquiryReceivedAt.toISOString(),
			expectedOrderDate: deal.expectedOrderDate?.toISOString() ?? null,
			requiredDeliveryDate: deal.requiredDeliveryDate?.toISOString() ?? null,
			quoteValidUntil: deal.quoteValidUntil?.toISOString() ?? null,
			quotedAt: deal.quotedAt?.toISOString() ?? null,
			closedAt: deal.closedAt?.toISOString() ?? null,
			createdAt: deal.createdAt.toISOString(),
			contacts: contacts.map(({ role, contact }) => ({ ...contact, role })),
			quotations: quotations.map(
				({
					subtotal,
					total,
					validUntil,
					sentAt,
					createdAt,
					quotationDate,
					items,
					...quotation
				}) => ({
					...quotation,
					updatedAt: quotation.updatedAt.toISOString(),
					subtotalCents: toCents(subtotal) ?? 0,
					totalCents: toCents(total) ?? 0,
					validUntil: validUntil?.toISOString() ?? null,
					sentAt: sentAt?.toISOString() ?? null,
					createdAt: createdAt.toISOString(),
					quotationDate: quotationDate?.toISOString() ?? null,
					grossProfit: quotationGrossProfit(total, quotation.currency, items),
					items: items.map(
						({ quantity, unitPrice, lineTotal, costAmount, ...item }) => ({
							...item,
							quantity: Number(quantity),
							unitPriceCents: toCents(unitPrice) ?? 0,
							lineTotalCents: toCents(lineTotal) ?? 0,
							unitPrice: unitPrice.toString(),
							lineTotal: lineTotal.toString(),
							costAmount: costAmount?.toString() ?? null,
						}),
					),
				}),
			),
		};
	}

	async create(input: DealCreateInput, actingUserId: string) {
		await assertCompanyAccess(this.db, actingUserId, input.companyId);
		const leadSource = await resolveCustomerSourceValue(
			this.db,
			input.leadSource,
			"DEAL",
		);
		const stage = input.stage ?? "NEW_INQUIRY";
		const now = new Date();
		const receivedAt = parseDate(input.inquiryReceivedAt) ?? now;

		try {
			const inquiryNo = inquiryNumber(receivedAt);
			const deal = await this.db.$transaction(
				async (tx) => {
					if (
						!(await customerTaskIsActive(
							tx,
							{ companyId: input.companyId },
							true,
						))
					)
						throw new ConflictException(
							"客户已进入回收箱，请先恢复后再创建商机",
						);
					await assertCompanyAccess(tx as Db, actingUserId, input.companyId);
					const ownerId = await resolveOwnerId(
						tx as Db,
						actingUserId,
						input.ownerId,
					);
					return tx.deal.create({
						data: {
							name: input.name.trim(),
							leadSource,
							inquiryNo,
							companyId: input.companyId,
							ownerId: ownerId ?? input.ownerId,
							stage,
							stageChangedAt: now,
							closedAt: isClosedInquiryStage(stage) ? now : null,
							amount: fromCents(input.amountCents),
							currency: (input.currency ?? "USD").toUpperCase(),
							inquiryReceivedAt: receivedAt,
							expectedOrderDate: parseDate(
								input.expectedOrderDate ?? input.expectedCloseDate,
							),
							expectedCloseDate: parseDate(
								input.expectedOrderDate ?? input.expectedCloseDate,
							),
							requiredDeliveryDate: parseDate(input.requiredDeliveryDate),
							productSummary: textValue(input.productSummary),
							specification: textValue(input.specification),
							quantity: textValue(input.quantity),
							unit: textValue(input.unit),
							targetPrice: fromCents(input.targetPriceCents),
							incoterm: input.incoterm ?? null,
							originPort: textValue(input.originPort),
							destinationPort: textValue(input.destinationPort),
							paymentTerms: textValue(input.paymentTerms),
							quoteValidUntil: parseDate(input.quoteValidUntil),
						},
						select: { id: true, name: true, companyId: true },
					});
				},
				{
					isolationLevel:
						PrismaNamespace.TransactionIsolationLevel.Serializable,
				},
			);

			this.logger.log({
				message: "Inquiry created",
				dealId: deal.id,
				inquiryNo,
				stage,
			});

			return deal;
		} catch (error) {
			throw this.translateRelations(error);
		}
	}

	async update(id: string, input: DealUpdateInput, actingUserId: string) {
		await assertDealAccess(this.db, actingUserId, id);
		if (input.companyId) {
			await assertCompanyAccess(this.db, actingUserId, input.companyId);
		}
		try {
			return await this.db.$transaction(
				async (tx) => {
					if (
						!(await customerTaskIsActive(
							tx,
							{ dealId: id, companyId: input.companyId },
							true,
						))
					)
						throw new ConflictException(
							"关联客户已进入回收箱，请先恢复后再编辑商机",
						);
					await assertDealAccess(tx as Db, actingUserId, id);
					if (input.companyId) {
						await assertCompanyAccess(tx as Db, actingUserId, input.companyId);
					}
					const data: Prisma.DealUpdateInput = {};
					if (input.leadSource !== undefined) {
						const existing = await tx.deal.findUnique({
							where: { id, company: { is: { poolState: "PRIVATE" } } },
							select: { leadSource: true },
						});
						if (!existing) throw new NotFoundException("商机不存在");
						data.leadSource = await resolveCustomerSourceValue(
							tx as Db,
							input.leadSource,
							"DEAL",
							existing.leadSource,
						);
					}

					if (input.name !== undefined) data.name = input.name.trim();
					if (input.companyId !== undefined) {
						data.company = {
							connect: { id: input.companyId, poolState: "PRIVATE" },
						};
					}
					if (input.ownerId !== undefined) {
						const ownerId = await resolveOwnerId(
							tx as Db,
							actingUserId,
							input.ownerId,
						);
						data.owner = { connect: { id: ownerId ?? input.ownerId } };
					}
					if (input.amountCents !== undefined)
						data.amount = fromCents(input.amountCents);
					if (input.currency !== undefined)
						data.currency = input.currency.toUpperCase();
					if (input.inquiryReceivedAt !== undefined) {
						data.inquiryReceivedAt =
							parseDate(input.inquiryReceivedAt) ?? new Date();
					}
					if (
						input.expectedOrderDate !== undefined ||
						input.expectedCloseDate !== undefined
					) {
						const expectedOrderDate = parseDate(
							input.expectedOrderDate ?? input.expectedCloseDate,
						);
						data.expectedOrderDate = expectedOrderDate;
						data.expectedCloseDate = expectedOrderDate;
					}
					if (input.requiredDeliveryDate !== undefined) {
						data.requiredDeliveryDate = parseDate(input.requiredDeliveryDate);
					}
					if (input.productSummary !== undefined) {
						data.productSummary = textValue(input.productSummary);
					}
					if (input.specification !== undefined) {
						data.specification = textValue(input.specification);
					}
					if (input.quantity !== undefined)
						data.quantity = textValue(input.quantity);
					if (input.unit !== undefined) data.unit = textValue(input.unit);
					if (input.targetPriceCents !== undefined) {
						data.targetPrice = fromCents(input.targetPriceCents);
					}
					if (input.incoterm !== undefined) data.incoterm = input.incoterm;
					if (input.originPort !== undefined)
						data.originPort = textValue(input.originPort);
					if (input.destinationPort !== undefined) {
						data.destinationPort = textValue(input.destinationPort);
					}
					if (input.paymentTerms !== undefined) {
						data.paymentTerms = textValue(input.paymentTerms);
					}
					if (input.quoteValidUntil !== undefined) {
						data.quoteValidUntil = parseDate(input.quoteValidUntil);
					}
					if (input.forecastContextManual !== undefined) {
						data.forecastContextManual = textValue(input.forecastContextManual);
					}

					return await tx.deal.update({
						where: { id, company: { is: { poolState: "PRIVATE" } } },
						data,
						select: { id: true, name: true },
					});
				},
				{
					isolationLevel:
						PrismaNamespace.TransactionIsolationLevel.Serializable,
				},
			);
		} catch (error) {
			throw this.translate(error, id);
		}
	}

	async createQuotation(input: QuotationCreateInput, actingUserId: string) {
		await assertDealAccess(this.db, actingUserId, input.dealId);

		const create = () =>
			this.db.$transaction(
				async (tx) => {
					if (!(await customerTaskIsActive(tx, { dealId: input.dealId }, true)))
						throw new ConflictException(
							"关联客户已进入回收箱，请先恢复后再创建报价",
						);
					await assertDealAccess(tx as Db, actingUserId, input.dealId);
					const deal = await tx.deal.findUnique({
						where: {
							id: input.dealId,
							company: { is: { poolState: "PRIVATE" } },
						},
						select: {
							id: true,
							companyId: true,
							currency: true,
							incoterm: true,
							originPort: true,
							destinationPort: true,
							paymentTerms: true,
						},
					});
					if (!deal)
						throw new NotFoundException(`No inquiry with id ${input.dealId}.`);

					const id = randomUUID();
					const version = await nextQuotationVersion(tx, input.dealId, id);
					await requireLinkedCatalogProducts(tx, input.items);
					const lines = quotationLines(input.items);
					const total = lineSum(lines.map((line) => line.lineTotal));
					const currency = (input.currency ?? deal.currency).toUpperCase();
					const quoteDay = input.quotationDate ?? shanghaiDay(new Date());
					const quote = await tx.quotation.create({
						data: {
							id,
							rootQuotationId: id,
							companyId: deal.companyId,
							createdById: actingUserId,
							quoteNumber: quotationNumber(),
							dealId: input.dealId,
							version,
							currency,
							exchangeRate: await lockQuotationExchangeRate(
								tx,
								currency,
								quoteDay,
							),
							incoterm: input.incoterm ?? deal.incoterm,
							originPort: textValue(input.originPort) ?? deal.originPort,
							destinationPort:
								textValue(input.destinationPort) ?? deal.destinationPort,
							paymentTerms: textValue(input.paymentTerms) ?? deal.paymentTerms,
							leadTimeDays: input.leadTimeDays ?? null,
							validUntil: parseDate(input.validUntil),
							notes: textValue(input.notes),
							...quotationDelivery(input),
							subtotal: total,
							total,
							items: {
								create: lines,
							},
						},
						select: { id: true, quoteNumber: true, version: true, total: true },
					});
					await tx.deal.update({
						where: {
							id: input.dealId,
							company: { is: { poolState: "PRIVATE" } },
						},
						data: {
							amount: quote.total,
							currency,
						},
					});
					return quote;
				},
				{
					isolationLevel:
						PrismaNamespace.TransactionIsolationLevel.Serializable,
				},
			);

		let result: Awaited<ReturnType<typeof create>>;
		for (let attempt = 1; ; attempt++) {
			try {
				result = await create();
				break;
			} catch (error) {
				if (!isTransactionWriteConflict(error)) throw error;
				if (attempt >= 5)
					throw new ConflictException("报价正在并发更新，请重试");
			}
		}

		this.logger.log({
			message: "Quotation created",
			dealId: input.dealId,
			quotationId: result.id,
			quoteNumber: result.quoteNumber,
		});
		return { ...result, totalCents: toCents(result.total) ?? 0 };
	}

	async updateQuotation(
		id: string,
		input: QuotationUpdateInput,
		actingUserId: string,
	) {
		await assertQuotationAccess(this.db, actingUserId, id);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await this.requireActiveQuotation(tx, actingUserId, id);
					const existing = await tx.quotation.findUnique({
						where: {
							id,
							deal: { is: { company: { is: { poolState: "PRIVATE" } } } },
						},
						select: {
							id: true,
							dealId: true,
							currency: true,
							quotationDate: true,
							createdAt: true,
						},
					});
					if (!existing)
						throw new NotFoundException(`No quotation with id ${id}.`);

					await requireLinkedCatalogProducts(tx, input.items);
					const lines = input.items ? quotationLines(input.items) : null;
					const total = lines && lineSum(lines.map((line) => line.lineTotal));
					const currency = input.currency?.toUpperCase();
					const quoteDay =
						input.quotationDate === undefined
							? existing.quotationDate
								? exchangeRateDay(existing.quotationDate)
								: shanghaiDay(existing.createdAt)
							: (input.quotationDate ?? shanghaiDay(existing.createdAt));
					const replacementRate =
						currency && currency !== existing.currency
							? await lockQuotationExchangeRate(tx, currency, quoteDay)
							: undefined;
					const quotation = await tx.quotation.update({
						where: {
							id,
							deal: { is: { company: { is: { poolState: "PRIVATE" } } } },
						},
						data: {
							rowVersion: { increment: 1 },
							...quotationDelivery(input),
							currency,
							exchangeRate: replacementRate,
							...(input.incoterm !== undefined
								? { incoterm: input.incoterm }
								: {}),
							...(input.originPort !== undefined
								? { originPort: textValue(input.originPort) }
								: {}),
							...(input.destinationPort !== undefined
								? { destinationPort: textValue(input.destinationPort) }
								: {}),
							...(input.paymentTerms !== undefined
								? { paymentTerms: textValue(input.paymentTerms) }
								: {}),
							...(input.leadTimeDays !== undefined
								? { leadTimeDays: input.leadTimeDays }
								: {}),
							...(input.validUntil !== undefined
								? { validUntil: parseDate(input.validUntil) }
								: {}),
							...(input.notes !== undefined
								? { notes: textValue(input.notes) }
								: {}),
							...(!total || !lines
								? {}
								: {
										subtotal: total,
										total,
										items: { deleteMany: {}, create: lines },
									}),
						},
						select: { id: true, dealId: true, total: true, currency: true },
					});
					if (total && quotation.dealId) {
						await tx.deal.update({
							where: {
								id: quotation.dealId,
								company: { is: { poolState: "PRIVATE" } },
							},
							data: { amount: quotation.total, currency: quotation.currency },
						});
					}
					return { ...quotation, totalCents: toCents(quotation.total) ?? 0 };
				},
				{
					isolationLevel:
						PrismaNamespace.TransactionIsolationLevel.Serializable,
				},
			);
		} catch (error) {
			throw this.translateQuotation(error, id);
		}
	}

	async deleteQuotation(id: string, actingUserId: string) {
		await assertQuotationAccess(this.db, actingUserId, id);
		try {
			const quotation = await this.db.$transaction(async (tx) => {
				await this.requireActiveQuotation(tx, actingUserId, id);
				if (await tx.quotation.count({ where: { parentQuotationId: id } }))
					throw new ConflictException("该报价有后续版本");
				return tx.quotation.delete({
					where: {
						id,
						deal: { is: { company: { is: { poolState: "PRIVATE" } } } },
					},
					select: { id: true, quoteNumber: true },
				});
			});
			return quotation;
		} catch (error) {
			throw this.translateQuotation(error, id);
		}
	}

	async convertQuotationToOrder(
		id: string,
		actingUserId: string,
		account: OrderFundAccountInput = {},
	) {
		await assertQuotationAccess(this.db, actingUserId, id);
		try {
			const result = await this.db.$transaction(
				async (tx) => {
					await this.requireActiveQuotation(tx, actingUserId, id);
					const quotation = await tx.quotation.findUnique({
						where: {
							id,
							company: { is: { poolState: "PRIVATE" } },
						},
						select: {
							id: true,
							quoteNumber: true,
							currency: true,
							incoterm: true,
							originPort: true,
							destinationPort: true,
							deliveryTerms: true,
							packingRequirements: true,
							paymentTerms: true,
							notes: true,
							total: true,
							dealId: true,
							deal: { select: { stage: true, companyId: true } },
							items: { orderBy: { sortOrder: "asc" } },
						},
					});
					if (!quotation) {
						throw new NotFoundException(`No quotation with id ${id}.`);
					}

					if (!quotation.dealId || !quotation.deal)
						throw new BadRequestException("历史报价不能转为订单");
					const existing = await tx.salesOrder.findUnique({
						where: {
							quotationId: id,
							company: { is: { poolState: "PRIVATE" } },
						},
						select: { id: true, orderNumber: true },
					});
					if (existing) {
						return {
							...existing,
							created: false,
							companyId: quotation.deal.companyId,
							dealId: quotation.dealId,
						};
					}

					const now = new Date();
					const fundAccount = await resolveOrderFundAccount(tx, account);
					const initialStatus = await resolveStatusOption(
						tx as Db,
						undefined,
						"DRAFT",
					);
					const order = await tx.salesOrder.create({
						data: {
							orderNumber: proformaNumber(),
							companyId: quotation.deal.companyId,
							dealId: quotation.dealId,
							quotationId: id,
							statusOptionId: initialStatus?.id ?? null,
							approvalState: "DRAFT",
							currency: quotation.currency,
							orderDate: now,
							exchangeRate: await snapshotOrderExchangeRate(
								tx,
								quotation.currency,
								now,
								undefined,
							),
							incoterm: quotation.incoterm,
							paymentTerms: quotation.paymentTerms,
							deliveryTerms: quotation.deliveryTerms,
							packingRequirements: quotation.packingRequirements,
							portOfLoading: quotation.originPort,
							portOfDischarge: quotation.destinationPort,
							notes: quotation.notes,
							totalAmount: quotation.total,
							...(fundAccount ? { fundAccount: { create: fundAccount } } : {}),
							items: { create: quotationOrderItems(quotation.items) },
						},
						select: { id: true, orderNumber: true },
					});

					if (
						!isClosedInquiryStage(quotation.deal.stage) &&
						quotation.deal.stage !== "PROFORMA_INVOICE"
					) {
						await tx.deal.update({
							where: {
								id: quotation.dealId,
								company: { is: { poolState: "PRIVATE" } },
							},
							data: { stage: "PROFORMA_INVOICE", stageChangedAt: now },
						});
						await tx.activity.create({
							data: {
								type: ActivityType.STAGE_CHANGE,
								subject: "Inquiry stage changed",
								occurredAt: now,
								companyId: quotation.deal.companyId,
								dealId: quotation.dealId,
								createdById: actingUserId,
								meta: { from: quotation.deal.stage, to: "PROFORMA_INVOICE" },
							},
						});
					}

					await this.stamp.touch(
						{ companyId: quotation.deal.companyId, dealId: quotation.dealId },
						now,
						tx,
					);
					return {
						...order,
						created: true,
						companyId: quotation.deal.companyId,
						dealId: quotation.dealId,
					};
				},
				{
					isolationLevel:
						PrismaNamespace.TransactionIsolationLevel.Serializable,
				},
			);

			if (result.created) {
				this.logger.log({
					message: "Quotation converted to proforma invoice",
					quotationId: id,
					orderId: result.id,
					orderNumber: result.orderNumber,
				});
				await this.agent.inquiryChanged(
					result.dealId,
					"A quotation became a proforma invoice",
				);
			}

			return result;
		} catch (error) {
			throw this.translateQuotation(error, id);
		}
	}

	async convertCustomerQuotationToOrder(
		input: ConvertCustomerQuotationInput,
		actingUserId: string,
	) {
		for (let attempt = 0; ; attempt++) {
			try {
				return await this.db.$transaction(
					async (tx) => {
						const quotation = await tx.quotation.findUnique({
							where: { id: input.id, dealId: null },
							include: {
								company: { select: { address: true } },
								items: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
							},
						});
						if (!quotation)
							throw new NotFoundException("报价不存在或无读取权限");
						const { companyId } = quotation;
						const customer = await assertQuoteOrderCustomer(
							tx,
							actingUserId,
							companyId,
						);
						const existing = await existingQuotationOrder(
							tx,
							actingUserId,
							quotation,
						);
						if (existing.hasOrder) return { created: false, ...existing };
						if (quotation.sourceType !== "CRM")
							throw new BadRequestException("请复核历史报价并另存新版后转单");
						if (quotation.status === "DECLINED")
							throw new BadRequestException("请从已拒绝的报价另存新版后转单");
						if (!input.confirmedCustomerAcceptance)
							throw new BadRequestException("请确认客户接受所选报价版本");
						if (quotation.rowVersion !== input.expectedRowVersion)
							throw new ConflictException("报价已修改，请刷新后重新核对");
						if (!quotation.items.length)
							throw new BadRequestException("报价需要至少一条商品明细");
						await tx.$queryRaw`SELECT id FROM quotation WHERE id = ${quotation.id} FOR SHARE`;
						const now = new Date();
						const orderDate = parseOrderDate(undefined, now);
						const performanceOwnerId = customer.ownerId ?? actingUserId;
						await requirePerformanceOwner(tx as Db, performanceOwnerId);
						const [fundAccount, initialStatus, exchangeRate] =
							await Promise.all([
								resolveOrderFundAccount(tx, input),
								resolveStatusOption(tx as Db, undefined, "DRAFT"),
								snapshotOrderExchangeRate(
									tx,
									quotation.currency,
									orderDate,
									undefined,
								),
							]);
						const order = await tx.salesOrder.create({
							data: {
								orderNumber: salesOrderNumber(),
								companyId,
								quotationId: quotation.id,
								sourceQuotationRootId:
									quotation.rootQuotationId ?? quotation.id,
								sourceQuotationNumber: quotation.quoteNumber,
								sourceQuotationVersion: quotation.version,
								status: "DRAFT",
								approvalState: "DRAFT",
								statusOptionId: initialStatus?.id ?? null,
								currency: quotation.currency,
								orderDate,
								exchangeRate,
								customerAddress: quotation.company.address,
								performanceOwnerId,
								incoterm: quotation.incoterm,
								paymentTerms: quotation.paymentTerms,
								deliveryTerms: quotation.deliveryTerms,
								packingRequirements: quotation.packingRequirements,
								portOfLoading: quotation.originPort,
								portOfDischarge: quotation.destinationPort,
								notes: quotation.notes,
								totalAmount: salesTotal(quotation.total),
								...(fundAccount
									? { fundAccount: { create: fundAccount } }
									: {}),
								items: {
									create: quotationOrderItems(quotation.items).map(
										(line, position) => ({
											...line,
											position,
										}),
									),
								},
							},
							select: { id: true, orderNumber: true, status: true },
						});
						await applyOrderSampleChoices(tx, actingUserId, {
							orderId: order.id,
							companyId,
							currency: quotation.currency,
							sampleRevisionIds: input.sampleRevisionIds,
							sampleCreditRequests: input.sampleCreditRequests,
						});
						await tx.accessAudit.create({
							data: {
								action: "quotation.convertToOrder",
								targetId: quotation.id,
								actorId: actingUserId,
								after: {
									version: quotation.version,
									rowVersion: quotation.rowVersion,
									confirmedCustomerAcceptance: true,
									orderId: order.id,
								},
							},
						});
						await this.stamp.touch({ companyId }, now, tx);
						return {
							created: true,
							hasOrder: true,
							order: { ...order, version: quotation.version },
						};
					},
					{
						isolationLevel:
							PrismaNamespace.TransactionIsolationLevel.Serializable,
					},
				);
			} catch (error) {
				if (
					isTransactionWriteConflict(error) ||
					(error instanceof PrismaNamespace.PrismaClientKnownRequestError &&
						error.code === "P2002")
				) {
					if (attempt < 4) continue;
					throw new ConflictException("报价转单有并发变更，请刷新后重试");
				}
				throw error;
			}
		}
	}

	async samples(dealId: string) {
		const rows = await this.db.sample.findMany({
			where: {
				dealId,
				archivedAt: null,
				deal: { is: dealPoolBoundary() },
			},
			orderBy: { createdAt: "desc" },
			include: {
				items: { where: { revisionId: null }, orderBy: { lineNo: "asc" } },
				revisions: {
					orderBy: { version: "desc" },
					take: 1,
					select: { items: { orderBy: { lineNo: "asc" } } },
				},
			},
		});
		return rows.map(({ revisions, ...row }) => ({
			...row,
			sampleDate: row.sampleDate?.toISOString() ?? null,
			sampleCost: row.sampleCost?.toString() ?? null,
			feedbackDate: row.feedbackDate?.toISOString() ?? null,
			items: (revisions[0]?.items ?? row.items).map((item) => ({
				...item,
				quantity: Number(item.quantity),
				unitPrice: item.unitPrice?.toString() ?? null,
				createdAt: item.createdAt.toISOString(),
				updatedAt: item.updatedAt.toISOString(),
			})),
			sentAt: row.shippedAt?.toISOString() ?? null,
			deliveredAt: row.deliveredAt?.toISOString() ?? null,
			createdAt: row.createdAt.toISOString(),
			updatedAt: row.updatedAt.toISOString(),
		}));
	}

	async createSample(input: SampleCreateInput, actingUserId: string) {
		await assertDealAccess(this.db, actingUserId, input.dealId);
		if (input.sampleCost != null && !input.currency)
			throw new BadRequestException("请填写样品费用币种");
		const row = await this.db.$transaction(
			async (tx) => {
				await this.requireActiveDeal(tx, input.dealId);
				await assertDealAccess(tx as Db, actingUserId, input.dealId);
				await requireLinkedCatalogProducts(tx, input.items);
				const deal = await tx.deal.findUniqueOrThrow({
					where: { id: input.dealId },
					select: { companyId: true },
				});
				const sample = await tx.sample.create({
					data: {
						dealId: input.dealId,
						companyId: deal.companyId,
						product: input.product.trim(),
						variant: input.variant?.trim() ?? null,
						quantity: input.quantity,
						shipTo: input.shipTo?.trim() ?? null,
						courier: input.courier?.trim() ?? null,
						trackingNo: input.trackingNo?.trim() ?? null,
						notes: input.notes?.trim() ?? null,
						...sampleTerms(input),
						...(input.items
							? { items: { create: sampleLines(input.items) } }
							: {}),
					},
					select: { id: true },
				});
				await syncLegacySampleRevision(tx, sample.id, actingUserId);
				return sample;
			},
			{
				isolationLevel: PrismaNamespace.TransactionIsolationLevel.Serializable,
			},
		);
		return row;
	}

	async updateSample(
		id: string,
		input: SampleUpdateInput,
		actingUserId: string,
	) {
		await assertSampleAccess(this.db, actingUserId, id);
		const data: Prisma.SampleUpdateInput = sampleTerms(input);
		if (input.status !== undefined) data.status = input.status;
		if (input.product !== undefined) data.product = input.product.trim();
		if (input.variant !== undefined)
			data.variant = input.variant?.trim() ?? null;
		if (input.quantity !== undefined) data.quantity = input.quantity;
		if (input.shipTo !== undefined) data.shipTo = input.shipTo?.trim() ?? null;
		if (input.courier !== undefined)
			data.courier = input.courier?.trim() ?? null;
		if (input.trackingNo !== undefined)
			data.trackingNo = input.trackingNo?.trim() ?? null;
		if (input.notes !== undefined) data.notes = input.notes?.trim() ?? null;
		if (input.status === "SHIPPED") data.shippedAt = new Date();
		if (input.status === "DELIVERED") data.deliveredAt = new Date();
		return this.db.$transaction(async (tx) => {
			await this.requireActiveRelatedRecord(tx, "sample", id, actingUserId);
			const currentRevision = await tx.sampleRevision.findFirst({
				where: { sampleId: id },
				orderBy: { version: "desc" },
				select: { id: true, status: true, shippedAt: true },
			});
			const contentLocked =
				currentRevision &&
				(currentRevision.shippedAt || currentRevision.status === "APPROVED");
			if (contentLocked) {
				delete data.product;
				delete data.variant;
				delete data.quantity;
				delete data.notes;
				if (currentRevision.status === "APPROVED") delete data.status;
				if (input.status === "REQUESTED" || input.status === "PREPARING")
					delete data.status;
			}
			if (input.sampleCost !== undefined || input.currency !== undefined) {
				const current = await tx.sample.findUniqueOrThrow({
					where: { id },
					select: { sampleCost: true, currency: true },
				});
				const cost =
					input.sampleCost === undefined
						? current.sampleCost
						: input.sampleCost;
				const currency =
					input.currency === undefined ? current.currency : input.currency;
				if (cost != null && !currency)
					throw new BadRequestException("请填写样品费用币种");
			}
			await requireLinkedCatalogProducts(tx, input.items);
			if (input.items && !contentLocked)
				data.items = {
					deleteMany: {
						OR: [
							{ revisionId: null },
							{ revisionId: currentRevision?.id ?? null },
						],
					},
					create: sampleLines(input.items),
				};
			const sample = await tx.sample.update({
				where: {
					id,
					archivedAt: null,
					deal: { is: { company: { is: { poolState: "PRIVATE" } } } },
				},
				data: { ...data, rowVersion: { increment: 1 } },
				select: { id: true },
			});
			await syncLegacySampleRevision(tx, sample.id, actingUserId);
			return sample;
		});
	}

	async deleteSample(id: string, actingUserId: string) {
		await assertSampleAccess(this.db, actingUserId, id);
		return this.db.$transaction(async (tx) => {
			await this.requireActiveRelatedRecord(tx, "sample", id, actingUserId);
			return tx.sample.update({
				where: {
					id,
					deal: { is: { company: { is: { poolState: "PRIVATE" } } } },
				},
				data: { archivedAt: new Date(), rowVersion: { increment: 1 } },
				select: { id: true },
			});
		});
	}

	private orderListWhere(
		input: OrderListInput,
		base: Prisma.SalesOrderWhereInput,
	): Prisma.SalesOrderWhereInput {
		const { merchandiser } = input;
		return {
			...(merchandiser && merchandiser !== FACET_ALL
				? {
						merchandiserId:
							merchandiser === FACET_UNASSIGNED ? null : merchandiser,
					}
				: {}),
			AND: [
				base,
				input.status === FACET_ALL
					? {}
					: (ORDER_STATUSES as readonly string[]).includes(input.status)
						? {
								status: input.status as SalesOrderStatus,
								...(input.source === "fumeng"
									? {}
									: { statusOptionId: { not: null } }),
							}
						: { statusOptionId: input.status },
				input.owner !== FACET_ALL
					? input.source === "fumeng"
						? {
								legacyOwnerId:
									input.owner === FACET_UNASSIGNED ? null : input.owner,
							}
						: salesOrderOwnerWhere(
								input.owner === FACET_UNASSIGNED ? null : input.owner,
							)
					: {},
			],
		};
	}

	async exportOwnOrders(input: OrderListInput, actingUserId: string) {
		if (input.source && input.source !== "current")
			throw new ForbiddenException("只支持导出当前业务订单");
		const scope = await ownSalesOrderExportScope(this.db, actingUserId);
		if (!scope) throw new ForbiddenException("没有批量下载本人销售订单的权限");
		const limit = 10000;
		const rows = await this.db.salesOrder.findMany({
			where: {
				AND: [this.orderListWhere(input, this.orderSearchWhere(input)), scope],
			},
			orderBy: resolveOrderBy(input, ORDER_SORTABLE, [
				{ createdAt: "desc" },
				{ id: "asc" },
			]),
			take: limit + 1,
			select: {
				orderNumber: true,
				orderName: true,
				status: true,
				orderDate: true,
				currency: true,
				totalAmount: true,
				statusOption: { select: { name: true } },
				company: { select: { name: true } },
			},
		});
		if (rows.length > limit)
			throw new BadRequestException(
				"每次最多下载 10,000 张订单，请缩小筛选范围",
			);
		return csvRows([
			[
				"订单编号",
				"订单名称",
				"客户",
				"订单状态",
				"订单日期",
				"币种",
				"订单金额",
			],
			...rows.map((row) => [
				row.orderNumber,
				row.orderName ?? "",
				row.company.name,
				row.statusOption?.name ?? row.status,
				row.orderDate?.toISOString().slice(0, 10) ?? "",
				row.currency,
				row.totalAmount.toFixed(2),
			]),
		]);
	}

	async orderList(input: OrderListInput, userId?: string) {
		if (input.source && input.source !== "current") {
			if (!userId) throw new ForbiddenException("没有读取该订单来源的权限");
			const scope =
				input.source === "fumeng"
					? await historicalSalesOrderScope(this.db, userId)
					: ((await assignedSalesOrderWhere(this.db, userId)) ?? {
							id: { in: [] },
						});
			return withAccess(null, () => this.listOrders(input, scope));
		}
		return this.listOrders(input, {
			...orderPoolBoundary(),
			legacySource: null,
		});
	}

	private async listOrders(
		input: OrderListInput,
		visibleScope: Prisma.SalesOrderWhereInput,
	) {
		const base = this.orderSearchWhere(input, visibleScope);
		const where = this.orderListWhere(input, base);
		const { skip, take } = paginate(input);
		const nonCommercial =
			input.source === "fumeng" || input.source === "assigned";

		const [
			rows,
			total,
			statuses,
			owners,
			merchandisers,
			totals,
			summary,
			summaryCny,
		] = await Promise.all([
			this.db.salesOrder.findMany({
				where,
				skip,
				take,
				orderBy: resolveOrderBy(input, ORDER_SORTABLE, [{ createdAt: "desc" }]),
				select: {
					id: true,
					orderNumber: true,
					legacyNumber: true,
					legacySource: true,
					approvalState: true,
					orderName: true,
					status: true,
					statusOption: { select: { id: true, name: true } },
					currency: true,
					totalAmount: true,
					exchangeRate: true,
					deliveryDate: true,
					incoterm: true,
					notes: true,
					customerAddress: true,
					createdAt: true,
					_count: { select: { items: true } },
					merchandiser: { select: { id: true, name: true } },
					company: {
						select: { ...COMPANY_SELECT, owner: { select: OWNER_SELECT } },
					},
					deal: {
						select: {
							id: true,
							name: true,
							inquiryNo: true,
							owner: { select: OWNER_SELECT },
						},
					},
				},
			}),
			this.db.salesOrder.count({ where }),
			this.db.salesOrder.groupBy({
				by: ["statusOptionId"],
				where: base,
				_count: { _all: true },
			}),
			nonCommercial
				? Promise.resolve<Record<string, number>>({})
				: this.orderOwnerCounts(base),
			this.db.salesOrder.groupBy({
				by: ["merchandiserId"],
				where: base,
				_count: { _all: true },
			}),
			nonCommercial
				? Promise.resolve([])
				: this.db.salesOrder.groupBy({
						by: ["currency"],
						where,
						_sum: { totalAmount: true },
					}),
			this.orderSummary(nonCommercial ? { id: { in: [] } } : where),
			this.orderSummaryCny(nonCommercial ? { id: { in: [] } } : where),
		]);

		return {
			rows: rows.map(
				({
					totalAmount,
					exchangeRate,
					deliveryDate,
					createdAt,
					_count,
					deal,
					company: { owner: companyOwner, ...company },
					...row
				}) => ({
					...row,
					orderNumber: row.legacyNumber ?? row.orderNumber,
					totalAmount: totalAmount.toString(),
					totalCents: toCents(totalAmount) ?? 0,
					exchangeRate:
						orderRate(row.currency, exchangeRate)?.toNumber() ?? null,
					amountCny: orderAmountCny(row.currency, totalAmount, exchangeRate),
					deliveryDate: deliveryDate?.toISOString() ?? null,
					itemCount: _count.items,
					createdAt: createdAt.toISOString(),
					deal: deal && {
						id: deal.id,
						name: deal.name,
						inquiryNo: deal.inquiryNo,
					},
					company,
					owner: row.legacySource ? null : (deal?.owner ?? companyOwner),
				}),
			),
			total,
			facetCounts: {
				status: countsByKey(statuses, "statusOptionId"),
				owner: owners,
				merchandiser: countsByKey(
					merchandisers,
					"merchandiserId",
					FACET_UNASSIGNED,
				),
			},
			totals: totals
				.map((row) => ({
					currency: row.currency,
					valueCents: toCents(row._sum.totalAmount) ?? 0,
				}))
				.filter((row) => row.valueCents !== 0)
				.sort((a, b) => a.currency.localeCompare(b.currency)),
			summary,
			summaryCny,
		} satisfies ListResult<unknown> & {
			totals: { currency: string; valueCents: number }[];
			summaryCny: OrderCnySummary;
			summary: {
				currency: string;
				totalCents: number;
				receivedCents: number;
				outstandingCents: number;
			}[];
		};
	}

	private orderSearchWhere(
		input: OrderListInput,
		scope: Prisma.SalesOrderWhereInput = {
			...orderPoolBoundary(),
			legacySource: null,
		},
	): Prisma.SalesOrderWhereInput {
		const term = input.q.trim();
		const clauses: Prisma.SalesOrderWhereInput[] = [scope];
		if (term) {
			clauses.push({
				OR: [
					{ orderNumber: { contains: term, mode: "insensitive" } },
					...(input.source === "fumeng"
						? [
								{
									legacyNumber: {
										contains: term,
										mode: "insensitive" as const,
									},
								},
							]
						: []),
					{ orderName: { contains: term, mode: "insensitive" } },
					{ deal: { name: { contains: term, mode: "insensitive" } } },
					{ deal: { inquiryNo: { contains: term, mode: "insensitive" } } },
					{ company: { name: { contains: term, mode: "insensitive" } } },
				],
			});
		}
		const customerName = input.customerName.trim();
		if (customerName) {
			clauses.push({
				company: { name: { contains: customerName, mode: "insensitive" } },
			});
		}
		const customerShortName = input.customerShortName.trim();
		if (customerShortName) {
			clauses.push({
				company: {
					shortName: { contains: customerShortName, mode: "insensitive" },
				},
			});
		}
		const orderNumber = input.orderNumber.trim();
		if (orderNumber) {
			clauses.push({
				[input.source === "fumeng" ? "legacyNumber" : "orderNumber"]: {
					contains: orderNumber,
					mode: "insensitive",
				},
			});
		}
		const orderName = input.orderName.trim();
		if (orderName) {
			clauses.push({
				OR: [
					{ orderName: { contains: orderName, mode: "insensitive" } },
					{ deal: { name: { contains: orderName, mode: "insensitive" } } },
				],
			});
		}
		const orderDate = input.orderDate.trim();
		if (orderDate) {
			const start = new Date(`${orderDate}T00:00:00.000Z`);
			if (!Number.isNaN(start.getTime())) {
				clauses.push({
					orderDate: {
						gte: start,
						lt: new Date(start.getTime() + 86_400_000),
					},
				});
			}
		}
		return { AND: clauses };
	}

	private async orderSummary(where: Prisma.SalesOrderWhereInput) {
		const rows = await this.db.salesOrder.findMany({
			where,
			select: {
				currency: true,
				totalAmount: true,
				payments: {
					where: { receivedAt: { not: null } },
					select: { amount: true },
				},
			},
		});
		const byCurrency = new Map<string, { total: number; received: number }>();
		for (const row of rows) {
			const entry = byCurrency.get(row.currency) ?? { total: 0, received: 0 };
			entry.total += toCents(row.totalAmount) ?? 0;
			for (const payment of row.payments ?? [])
				entry.received += toCents(payment.amount) ?? 0;
			byCurrency.set(row.currency, entry);
		}
		return [...byCurrency.entries()]
			.map(([currency, value]) => ({
				currency,
				totalCents: value.total,
				receivedCents: value.received,
				outstandingCents: Math.max(value.total - value.received, 0),
			}))
			.sort((a, b) => a.currency.localeCompare(b.currency));
	}

	private async orderSummaryCny(where: Prisma.SalesOrderWhereInput) {
		const rows = await this.db.salesOrder.findMany({
			where,
			select: {
				currency: true,
				totalAmount: true,
				exchangeRate: true,
				additionCostAmount: true,
				importedReceivedCny: true,
				importedOutstandingCny: true,
				payments: {
					where: { receivedAt: { not: null } },
					select: { amount: true },
				},
			},
		});
		return summarizeOrderCny(
			rows.map(({ payments, ...row }) => ({
				...row,
				receivedPayments: (payments ?? []).map((payment) => payment.amount),
			})),
		);
	}

	async orderStatusOptions() {
		return this.db.salesOrderStatusOption.findMany({
			orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
			select: { id: true, name: true, phase: true, sortOrder: true },
		});
	}

	private async orderOwnerCounts(where: Prisma.SalesOrderWhereInput) {
		const [dealOwners, customerOwners] = await Promise.all([
			this.db.deal.groupBy({
				by: ["ownerId"],
				where: { salesOrders: { some: where } },
			}),
			this.db.company.groupBy({
				by: ["ownerId"],
				where: { salesOrders: { some: { AND: [where, { dealId: null }] } } },
			}),
		]);
		const owners = [
			...new Set(
				[...dealOwners, ...customerOwners].map(({ ownerId }) => ownerId),
			),
		];
		const counts = await Promise.all(
			owners.map((ownerId) =>
				this.db.salesOrder.count({
					where: { AND: [where, salesOrderOwnerWhere(ownerId)] },
				}),
			),
		);
		return Object.fromEntries(
			owners.map((ownerId, index) => [
				ownerId ?? FACET_UNASSIGNED,
				counts[index] ?? 0,
			]),
		);
	}

	async orderDocuments(id: string, userId: string, shipmentId?: string) {
		const order = await this.db.salesOrder.findFirst({
			where: {
				AND: [
					await salesOrderDocumentWhere(this.db, userId, id),
					{ legacySource: null, ...orderPoolBoundary() },
				],
			},
			select: { companyId: true },
		});
		if (!order) return [];
		const shipments = await this.db.shipment.findMany({
			where: {
				AND: [
					await shipmentReadWhere(this.db, userId),
					{
						id: shipmentId,
						companyId: order.companyId,
						orders: { some: { orderId: id } },
					},
				],
			},
			select: { id: true },
		});
		const shipmentIds = shipments.map(({ id }) => id);
		const rows = await this.db.salesOrderDocumentGeneration.findMany({
			where: {
				orderId: id,
				companyId: order.companyId,
				OR: [
					...(shipmentId ? [] : [{ shipmentId: null }]),
					{ shipmentId: { in: shipmentIds } },
				],
			},
			select: {
				id: true,
				format: true,
				kind: true,
				number: true,
				shipmentId: true,
				createdAt: true,
				templateVersion: {
					select: { version: true, template: { select: { name: true } } },
				},
				document: {
					select: {
						id: true,
						name: true,
						contentType: true,
						byteSize: true,
						status: true,
					},
				},
			},
			orderBy: { createdAt: "desc" },
			take: 100,
		});
		return rows.map((row) => ({
			id: row.id,
			format: row.format,
			kind: row.kind,
			number: row.number,
			shipmentId: row.shipmentId,
			createdAt: row.createdAt.toISOString(),
			template: row.templateVersion.template.name,
			version: row.templateVersion.version,
			document: row.document
				? {
						id: row.document.id,
						name: row.document.name,
						contentType: row.document.contentType,
						byteSize: Number(row.document.byteSize),
						status: row.document.status,
					}
				: null,
		}));
	}

	async order(id: string, actingUserId: string) {
		let header = await findSalesOrderReadHeader(this.db, id);
		if (!header) {
			const historical = await historicalSalesOrderScope(this.db, actingUserId);
			const assigned = await assignedSalesOrderWhere(
				this.db,
				actingUserId,
				true,
			);
			const scope = { OR: [historical, ...(assigned ? [assigned] : [])] };
			header = await withAccess(null, () =>
				findSalesOrderReadHeader(this.db, id, scope),
			);
			if (!header) return null;
			const [row] = await withAccess(null, () =>
				this.orderRows({ AND: [{ id }, scope] }, true),
			);
			if (!row) return null;
			return {
				...row,
				...header,
				sourceQuotation: await this.orderSourceQuotation(row, actingUserId),
				payments: [],
				receivedCents: 0,
				fundAccount: null,
				paymentPlan: null,
				cny: null,
				canEdit: false,
				canSubmit: false,
				canReview: await this.canReview(row, actingUserId),
				canTrack: Boolean(
					assigned &&
						!row.legacySource &&
						row.milestones.some((step) => step.ownerId === actingUserId),
				),
			};
		}
		const role = await requireWorkspaceRole(this.db, actingUserId);
		const grants = currentAccess()?.grants ?? [];
		const canUpdateExistingOrders =
			!grantScopes(grants, "sales_order", "read").includes("all") ||
			grantScopes(grants, "company", "update").length > 0;
		const canEdit =
			header.company.poolState === "PRIVATE" &&
			(isWorkspaceAdmin(role) ||
				(header.owner?.id === actingUserId && canUpdateExistingOrders));
		const [order] = await this.orderRows({ id });
		if (!order) return null;
		return {
			...order,
			...header,
			sourceQuotation: await this.orderSourceQuotation(order, actingUserId),
			canEdit: canEdit && order.approvalState !== "SUBMITTED",
			canSubmit:
				canEdit &&
				order.status === "DRAFT" &&
				(order.approvalState == null ||
					order.approvalState === "DRAFT" ||
					order.approvalState === "REJECTED"),
			canReview: await this.canReview(order, actingUserId),
			canTrack:
				order.milestones.some((step) => step.ownerId === actingUserId) &&
				grantScopes(
					(
						await withAccess(null, () =>
							AccessService.effective(this.db, actingUserId),
						)
					).grants,
					"sales_order",
					"track",
				).includes("all"),
		};
	}

	private async orderSourceQuotation(
		order: {
			quotationId: string | null;
			sourceQuotationNumber: string | null;
			sourceQuotationVersion: number | null;
		},
		userId: string,
	) {
		if (!order.sourceQuotationNumber || order.sourceQuotationVersion === null)
			return null;
		const context = await withAccess(null, () =>
			new AccessService(this.db).requestContext(
				userId,
				"quotations.detail",
				false,
			),
		);
		const quote = order.quotationId
			? await withAccess(context, () =>
					this.db.quotation.findUnique({
						where: { id: order.quotationId ?? undefined },
						select: { id: true },
					}),
				)
			: null;
		return {
			id: quote?.id ?? null,
			quoteNumber: order.sourceQuotationNumber,
			version: order.sourceQuotationVersion,
		};
	}

	private async canReview(
		order: {
			approvalState?: string | null;
			submittedById?: string | null;
			approverId?: string | null;
			fallbackApproverId?: string | null;
		},
		userId: string,
	) {
		if (
			order.approvalState !== "SUBMITTED" ||
			order.submittedById === userId ||
			(order.approverId !== userId && order.fallbackApproverId !== userId)
		)
			return false;
		const access = await withAccess(null, () =>
			AccessService.effective(this.db, userId),
		);
		return (
			grantScopes(access.grants, "sales_order", "approve").includes("all") &&
			mayApprove(
				await readApproverRestrictions(this.db, [userId]),
				userId,
				order.submittedById,
			)
		);
	}

	async orders(dealId: string) {
		return this.orderRows({ dealId });
	}

	async directOrders(companyId: string) {
		return this.orderRows({ companyId, dealId: null });
	}

	async orderSampleChoices(id: string, userId: string) {
		const scope = await salesOrderDocumentWhere(this.db, userId, id);
		return withAccess(null, async () => {
			const order = await this.db.salesOrder.findFirst({
				where: { AND: [scope, { legacySource: null }] },
				select: {
					updatedAt: true,
					companyId: true,
					sampleRevisions: {
						select: {
							revision: {
								select: {
									id: true,
									version: true,
									product: true,
									sample: { select: { id: true, companyId: true } },
								},
							},
						},
					},
				},
			});
			if (!order) return null;
			return {
				updatedAt: order.updatedAt.toISOString(),
				revisions: order.sampleRevisions.flatMap(({ revision }) =>
					revision.sample.companyId === order.companyId
						? [
								{
									id: revision.id,
									sampleId: revision.sample.id,
									product: revision.product,
									version: revision.version,
								},
							]
						: [],
				),
				credits: await listOrderSampleCreditRequests(this.db, id),
			};
		});
	}

	async setOrderSampleChoices(
		input: SetOrderSampleChoicesInput,
		userId: string,
	) {
		const { id, expectedUpdatedAt, ...choices } = input;
		await assertWritableSalesOrderAccess(this.db, userId, id);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await this.requireActiveRelatedRecord(tx, "order", id, userId);
					const order = await tx.salesOrder.findUniqueOrThrow({
						where: { id },
						select: {
							companyId: true,
							currency: true,
							status: true,
							approvalState: true,
							updatedAt: true,
						},
					});
					if (
						order.status !== "DRAFT" ||
						order.approvalState === "SUBMITTED" ||
						order.approvalState === "APPROVED"
					)
						throw new ConflictException(
							"只有可编辑的订单草稿可以修改样品和抵扣申请",
						);
					if (order.updatedAt.toISOString() !== expectedUpdatedAt)
						throw new ConflictException("订单已变更，请刷新后重试");
					await tx.salesOrder.update({
						where: { id },
						data: {
							updatedAt: new Date(
								Math.max(Date.now(), order.updatedAt.getTime() + 1),
							),
						},
					});
					await applyOrderSampleChoices(tx, userId, {
						...choices,
						orderId: id,
						companyId: order.companyId,
						currency: order.currency,
					});
					return { id };
				},
				{ isolationLevel: "Serializable" },
			);
		} catch (error) {
			if (isTransactionWriteConflict(error))
				throw new ConflictException("订单已变更，请刷新后重试");
			throw error;
		}
	}

	private async orderRows(
		where: Prisma.SalesOrderWhereInput,
		explicitScope = false,
	) {
		const rows = await this.db.salesOrder.findMany({
			where: explicitScope
				? where
				: { AND: [where, { ...orderPoolBoundary(), legacySource: null }] },
			orderBy: { createdAt: "desc" },
			include: {
				items: {
					orderBy: [{ position: "asc" }, { createdAt: "asc" }, { id: "asc" }],
				},
				payments: {
					orderBy: [{ expectedAt: "asc" }, { createdAt: "asc" }],
					include: {
						receiptAllocation: { select: { sampleFeeCreditRequestId: true } },
					},
				},
				performanceOwner: { select: { id: true, name: true } },
				merchandiser: { select: { id: true, name: true } },
				fumengContract: { select: { id: true, legacyNumber: true } },
				paymentPlan: true,
				fundAccount: true,
				fees: { orderBy: [{ position: "asc" }, { id: "asc" }] },
				statusOption: { select: { id: true, name: true } },
				milestones: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
				approvalEvents: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
				statusHistory: { orderBy: [{ createdAt: "desc" }, { id: "desc" }] },
			},
		});
		return rows.map((row) => {
			const {
				payments: rawPayments,
				items,
				performanceOwner,
				merchandiser,
				fumengContract,
				paymentPlan,
				fundAccount,
				fees,
				totalAmount,
				exchangeRate,
				additionCostAmount,
				importedReceivedCny,
				importedOutstandingCny,
				createdAt,
				updatedAt,
				productionStart,
				productionEnd,
				shipDate,
				deliveryDate,
				orderDate,
				expectedCompletionDate,
				expectedDeliveryDate,
				estimatedCost,
				milestones,
				approvalEvents,
				statusHistory,
				legacyPayload,
				...rest
			} = row;
			const payments = rawPayments.map((payment) => ({
				id: payment.id,
				kind: payment.kind,
				amountCents: toCents(payment.amount) ?? 0,
				expectedAt: payment.expectedAt?.toISOString() ?? null,
				receivedAt: payment.receivedAt?.toISOString() ?? null,
				reference: payment.reference,
				notes: payment.notes,
				receiptSource: payment.receiptAllocation
					? payment.receiptAllocation.sampleFeeCreditRequestId
						? ("SAMPLE_FEE" as const)
						: ("RECEIPT" as const)
					: null,
				createdAt: payment.createdAt.toISOString(),
			}));
			const receivedCents = payments.reduce(
				(total, payment) =>
					total + (payment.receivedAt === null ? 0 : payment.amountCents),
				0,
			);
			const cny = orderCny({
				currency: rest.currency,
				totalAmount,
				exchangeRate,
				additionCostAmount,
				importedReceivedCny,
				importedOutstandingCny,
				receivedPayments: rawPayments
					.filter((payment) => payment.receivedAt !== null)
					.map((payment) => payment.amount),
			});
			return {
				...rest,
				orderNumber: rest.legacyNumber ?? rest.orderNumber,
				legacyFields:
					legacyPayload &&
					typeof legacyPayload === "object" &&
					!Array.isArray(legacyPayload)
						? Object.entries(legacyPayload).flatMap(([field, value]) =>
								value == null
									? []
									: [
											{
												field,
												value:
													typeof value === "object"
														? JSON.stringify(value)
														: String(value),
											},
										],
							)
						: [],
				totalAmount: totalAmount.toString(),
				totalCents: toCents(totalAmount) ?? 0,
				receivedCents,
				fundAccount: projectOrderFundAccount(fundAccount),
				fees: fees.map(projectOrderFee),
				additionCostAmount: additionCostAmount?.toFixed(2) ?? null,
				exchangeRate: exchangeRate === null ? null : exchangeRate.toNumber(),
				cny:
					cny && !rest.legacySource
						? {
								rate: cny.rate.toNumber(),
								totalCents: toCents(cny.amount) ?? 0,
								receivedCents: toCents(cny.received.toDecimalPlaces(2)) ?? 0,
								outstandingCents:
									toCents(cny.outstanding.toDecimalPlaces(2)) ?? 0,
							}
						: null,
				createdAt: createdAt.toISOString(),
				updatedAt: updatedAt.toISOString(),
				productionStart: productionStart?.toISOString() ?? null,
				productionEnd: productionEnd?.toISOString() ?? null,
				shipDate: shipDate?.toISOString() ?? null,
				deliveryDate: deliveryDate?.toISOString() ?? null,
				orderDate: orderDate?.toISOString() ?? null,
				expectedCompletionDate: expectedCompletionDate?.toISOString() ?? null,
				expectedDeliveryDate: expectedDeliveryDate?.toISOString() ?? null,
				estimatedCost: estimatedCost?.toString() ?? null,
				milestones: (milestones ?? []).map(
					({ legacyPayload: _legacyPayload, ...milestone }) => ({
						...milestone,
						plannedDate: milestone.plannedDate?.toISOString() ?? null,
						actualDate: milestone.actualDate?.toISOString() ?? null,
						dueDate: milestone.dueDate?.toISOString() ?? null,
						createdAt: milestone.createdAt.toISOString(),
						updatedAt: milestone.updatedAt.toISOString(),
					}),
				),
				approvalEvents: (approvalEvents ?? []).map(
					({ createdAt, legacyPayload: _legacyPayload, ...event }) => ({
						...event,
						createdAt: createdAt.toISOString(),
					}),
				),
				statusHistory: (statusHistory ?? []).map(
					({ createdAt, legacyPayload: _legacyPayload, ...event }) => ({
						...event,
						createdAt: createdAt.toISOString(),
					}),
				),
				performanceOwner: performanceOwner
					? { id: performanceOwner.id, name: performanceOwner.name }
					: null,
				merchandiser: merchandiser
					? { id: merchandiser.id, name: merchandiser.name }
					: null,
				fumengContract: fumengContract
					? { id: fumengContract.id, number: fumengContract.legacyNumber }
					: null,
				paymentPlan: paymentPlan
					? {
							paymentPlanId: paymentPlan.paymentPlanId,
							templateVersion: paymentPlan.templateVersion,
							name: paymentPlan.name,
							installments: paymentPlanInstallments.parse(
								paymentPlan.installments,
							),
						}
					: null,
				items: items.map(({ legacyPayload: _legacyPayload, ...item }) => ({
					...item,
					quantity: Number(item.quantity),
					unitPrice: Number(item.unitPrice),
					totalPrice: Number(item.totalPrice),
					exactQuantity: item.quantity.toString(),
					exactUnitPrice: item.unitPrice.toString(),
					exactTotalPrice: item.totalPrice.toString(),
					createdAt: item.createdAt.toISOString(),
				})),
				payments,
			};
		});
	}

	async createOrder(input: OrderCreateInput, actingUserId: string) {
		const { dealId, companyId: selectedCompanyId } = input;
		if (dealId) await assertDealAccess(this.db, actingUserId, dealId);
		else if (!selectedCompanyId) throw new BadRequestException("请选择客户");
		const lines = salesOrderLines(input.items);
		const total = salesTotal(lineSum(lines.map((line) => line.totalPrice)));
		const orderNumber = salesOrderNumber();
		const row = await this.db.$transaction(
			async (tx) => {
				if (
					!(await customerTaskIsActive(
						tx,
						{ dealId, companyId: selectedCompanyId },
						true,
					))
				)
					throw new ConflictException(
						"客户已进入回收箱，请先恢复后再操作关联业务",
					);
				const deal = dealId
					? await tx.deal.findUnique({
							where: { id: dealId, company: { is: { poolState: "PRIVATE" } } },
							select: { companyId: true, ownerId: true },
						})
					: null;
				if (dealId && !deal) throw new NotFoundException("商机不存在");
				if (deal && selectedCompanyId && deal.companyId !== selectedCompanyId)
					throw new BadRequestException("所选商机不属于该客户");
				const companyId = deal?.companyId ?? selectedCompanyId;
				if (!companyId) throw new BadRequestException("请选择客户");
				if (!deal) await assertCompanyAccess(tx as Db, actingUserId, companyId);
				const company = await tx.company.findUnique({
					where: {
						id: companyId,
						poolState: "PRIVATE",
						AND: [{ fumengLegacyId: null }],
					},
					select: { address: true, ownerId: true },
				});
				if (!company) throw new NotFoundException("客户不存在或不可建单");
				const ownerId = deal?.ownerId ?? company.ownerId;
				await assertCanMutateOwner(tx as Db, actingUserId, ownerId);
				const performanceOwnerId =
					input.performanceOwnerId ?? ownerId ?? actingUserId;
				await requirePerformanceOwner(tx as Db, performanceOwnerId);
				if (input.merchandiserId)
					await requireMerchandiser(tx as Db, input.merchandiserId);
				const paymentPlan = input.paymentPlanId
					? await paymentPlanSnapshot(
							tx,
							input.paymentPlanId,
							input.expectedPaymentPlanVersion,
						)
					: null;
				const statusOption = await resolveStatusOption(
					tx as Db,
					input.statusOptionId,
					"DRAFT",
				);
				if (input.statusOptionId !== undefined && !statusOption)
					throw new BadRequestException("订单状态不存在，请刷新后重试");
				if (statusOption && statusOption.phase !== "DRAFT")
					throw new BadRequestException("新销售订单须以草稿创建并提交审核");
				const orderDate = parseOrderDate(input.orderDate, new Date());
				const fundAccount = await resolveOrderFundAccount(tx, input);
				const charges = input.fees?.length
					? await resolveOrderFees(tx, input.fees)
					: null;
				const exchangeRate = await snapshotOrderExchangeRate(
					tx,
					input.currency,
					orderDate,
					input.exchangeRate,
				);
				await requireLinkedCatalogProducts(tx, input.items);
				return tx.salesOrder.create({
					data: {
						orderNumber,
						companyId,
						dealId,
						status: "DRAFT",
						approvalState: "DRAFT",
						statusOptionId: statusOption?.id ?? null,
						currency: input.currency,
						exchangeRate,
						incoterm: input.incoterm as Incoterm | undefined,
						paymentTerms: input.paymentTerms?.trim() ?? null,
						notes: input.notes?.trim() ?? null,
						orderName: input.orderName?.trim() ?? null,
						orderDate,
						customerAddress:
							input.customerAddress === undefined
								? (company.address ?? null)
								: input.customerAddress?.trim() || null,
						priceTermsNote: input.priceTermsNote?.trim() || null,
						paymentMethodNote: input.paymentMethodNote?.trim() || null,
						performanceOwnerId,
						merchandiserId: input.merchandiserId ?? null,
						...salesDelivery(input),
						totalAmount: total,
						...(charges
							? {
									additionCostAmount: charges.total,
									feeVersion: 1,
									fees: { createMany: { data: charges.fees } },
								}
							: {}),
						...(paymentPlan ? { paymentPlan: { create: paymentPlan } } : {}),
						...(fundAccount ? { fundAccount: { create: fundAccount } } : {}),
						items: { create: lines },
					},
					select: { id: true, orderNumber: true },
				});
			},
			{
				isolationLevel: PrismaNamespace.TransactionIsolationLevel.Serializable,
			},
		);
		return row;
	}

	async updateOrder(id: string, input: OrderUpdateInput, actingUserId: string) {
		await assertWritableSalesOrderAccess(this.db, actingUserId, id);
		const data: Prisma.SalesOrderUpdateInput = salesDelivery(input);
		if (input.currency !== undefined) data.currency = input.currency.trim();
		if (input.exchangeRate !== undefined)
			data.exchangeRate = input.exchangeRate;
		if (input.incoterm !== undefined)
			data.incoterm = input.incoterm as Incoterm | null | undefined;
		if (input.paymentTerms !== undefined)
			data.paymentTerms = input.paymentTerms?.trim() ?? null;
		if (input.notes !== undefined) data.notes = input.notes?.trim() ?? null;
		if (input.productionStart !== undefined)
			data.productionStart = input.productionStart
				? new Date(input.productionStart)
				: null;
		if (input.productionEnd !== undefined)
			data.productionEnd = input.productionEnd
				? new Date(input.productionEnd)
				: null;
		if (input.shipDate !== undefined)
			data.shipDate = input.shipDate ? new Date(input.shipDate) : null;
		if (input.deliveryDate !== undefined)
			data.deliveryDate = input.deliveryDate
				? new Date(input.deliveryDate)
				: null;
		if (input.orderName !== undefined)
			data.orderName = input.orderName?.trim() || null;
		if (input.orderDate !== undefined)
			data.orderDate = parseOrderDate(input.orderDate, null);
		if (input.customerAddress !== undefined)
			data.customerAddress = input.customerAddress?.trim() || null;
		if (input.priceTermsNote !== undefined)
			data.priceTermsNote = input.priceTermsNote?.trim() || null;
		if (input.paymentMethodNote !== undefined)
			data.paymentMethodNote = input.paymentMethodNote?.trim() || null;
		const changesStatus =
			input.statusOptionId !== undefined || input.status !== undefined;
		const mayChangeToCny =
			input.exchangeRate === undefined &&
			input.currency?.trim().toUpperCase() === "CNY";
		const changesFundAccount =
			input.fundAccountId !== undefined ||
			input.expectedFundAccountVersion !== undefined;
		const update = async (tx: Prisma.TransactionClient) => {
			if (changesStatus || input.currency !== undefined)
				await tx.$queryRaw`SELECT id FROM "salesOrder" WHERE id = ${id} FOR UPDATE`;
			await this.requireActiveRelatedRecord(tx, "order", id, actingUserId);
			const workflow = await tx.salesOrder.findUniqueOrThrow({
				where: { id },
				select: {
					status: true,
					approvalState: true,
					currency: true,
					sourceQuotationRootId: true,
				},
			});
			if (workflow.approvalState === "SUBMITTED")
				throw new ConflictException("审核中的销售订单不可编辑");
			if (
				workflow.approvalState === "APPROVED" &&
				Object.keys(input).some(
					(field) =>
						![
							"status",
							"statusOptionId",
							"productionStart",
							"productionEnd",
							"shipDate",
							"deliveryDate",
							"merchandiserId",
						].includes(field),
				)
			)
				throw new ConflictException("已审核订单的合同条款已锁定");
			if (mayChangeToCny && workflow.currency.trim().toUpperCase() !== "CNY")
				data.exchangeRate = 100;
			if (
				input.currency !== undefined &&
				input.currency.trim().toUpperCase() !==
					workflow.currency.trim().toUpperCase()
			)
				await guardOrderSampleCreditsForChange(tx, actingUserId, {
					orderId: id,
					currency: input.currency,
				});
			if (changesStatus) {
				const option = await resolveStatusOption(
					tx as Db,
					input.statusOptionId,
					input.status,
				);
				if (input.statusOptionId !== undefined && !option)
					throw new BadRequestException("订单状态不存在，请刷新后重试");
				if (option) {
					const existing = await tx.salesOrder.findUniqueOrThrow({
						where: { id },
						select: { statusOption: { select: { id: true, name: true } } },
					});
					const from = existing.statusOption;
					if (from && from.id !== option.id) {
						const blocked = await tx.salesOrderBlockedTransition.findUnique({
							where: { fromId_toId: { fromId: from.id, toId: option.id } },
						});
						if (blocked)
							throw new BadRequestException(
								`订单状态不能从「${from.name}」流转到「${option.name}」`,
							);
					}
				}
				const destination = option?.phase ?? input.status;
				if (destination && destination !== workflow.status) {
					if (workflow.status === "CANCELLED" && workflow.sourceQuotationRootId)
						throw new ConflictException(
							"已取消的报价转单请从新报价版本重新创建",
						);
					if (destination === "CANCELLED")
						await guardOrderSampleCreditsForChange(tx, actingUserId, {
							orderId: id,
							cancel: true,
						});
				}
				if (
					destination &&
					destination !== "DRAFT" &&
					destination !== "CANCELLED" &&
					destination !== workflow.status
				)
					requireSalesOrderOperational(workflow);
				if (destination && destination !== workflow.status)
					data.statusHistory = {
						create: {
							fromStatus: workflow.status,
							toStatus: destination,
							actorId: actingUserId,
						},
					};
				data.status = destination;
				data.statusOption = option
					? { connect: { id: option.id } }
					: { disconnect: true };
			}
			if (input.performanceOwnerId !== undefined) {
				if (input.performanceOwnerId === null)
					data.performanceOwner = { disconnect: true };
				else {
					await requirePerformanceOwner(tx as Db, input.performanceOwnerId);
					data.performanceOwner = { connect: { id: input.performanceOwnerId } };
				}
			}
			if (input.merchandiserId !== undefined) {
				if (input.merchandiserId === null)
					data.merchandiser = { disconnect: true };
				else {
					await requireMerchandiser(tx as Db, input.merchandiserId);
					data.merchandiser = { connect: { id: input.merchandiserId } };
				}
			}
			if (input.paymentPlanId !== undefined) {
				if (input.paymentPlanId === null) data.paymentPlan = { delete: true };
				else {
					const snapshot = await paymentPlanSnapshot(
						tx,
						input.paymentPlanId,
						input.expectedPaymentPlanVersion,
					);
					data.paymentPlan = { upsert: { create: snapshot, update: snapshot } };
				}
			}
			if (changesFundAccount) {
				const snapshot = await resolveOrderFundAccount(tx, input);
				if (snapshot)
					data.fundAccount = { upsert: { create: snapshot, update: snapshot } };
				else {
					const removed = await tx.orderFundAccount.deleteMany({
						where: { orderId: id },
					});
					if (removed.count) data.updatedAt = new Date();
				}
			}
			if (input.items) {
				if (workflow.status !== "DRAFT")
					throw new ConflictException("仅可修改仍处于草稿的销售订单明细");
				const linked = await tx.salesOrderItem.count({
					where: { orderId: id, purchaseItems: { some: {} } },
				});
				if (linked)
					throw new ConflictException("已有采购单关联该销售明细，不能替换");
				await requireLinkedCatalogProducts(tx, input.items);
				const lines = salesOrderLines(input.items);
				data.totalAmount = salesTotal(
					lineSum(lines.map((line) => line.totalPrice)),
				);
				data.items = {
					deleteMany: {},
					create: lines.map((line, position) => ({ ...line, position })),
				};
			}
			if (input.fees) {
				const current = await tx.salesOrder.findUniqueOrThrow({
					where: { id },
					select: { feeVersion: true, currency: true, fees: true },
				});
				if (
					current.feeVersion !== input.fees.version ||
					current.currency !== input.fees.currency ||
					(input.currency !== undefined && input.currency !== current.currency)
				)
					throw new ConflictException(
						"订单费用或币种已变更，请重新读取后再保存",
					);
				const charges = await resolveOrderFees(
					tx,
					input.fees.rows,
					current.fees,
				);
				await tx.salesOrderFee.deleteMany({ where: { orderId: id } });
				if (charges.fees.length)
					data.fees = { createMany: { data: charges.fees } };
				data.additionCostAmount = charges.total;
				data.feeVersion = { increment: 1 };
			}
			return tx.salesOrder.update({
				where: {
					id,
					company: { is: { poolState: "PRIVATE" } },
				},
				data,
				select: { id: true },
			});
		};
		try {
			return await this.db.$transaction(update, {
				isolationLevel: PrismaNamespace.TransactionIsolationLevel.Serializable,
			});
		} catch (error) {
			if (isTransactionWriteConflict(error))
				throw new ConflictException("订单或相关配置已变更，请刷新后重试");
			throw error;
		}
	}

	async paymentPlans() {
		const rows = await this.db.paymentPlanTemplate.findMany({
			orderBy: { name: "asc" },
		});
		return rows.map((row) => ({
			id: row.id,
			name: row.name,
			installments: paymentPlanInstallments.parse(row.installments),
			version: row.version,
		}));
	}

	async savePaymentPlan(input: PaymentPlanTemplateInput, actingUserId: string) {
		const name = input.name.trim();
		return this.db.$transaction(async (tx) => {
			await requireSalesOrderSettingsAccess(tx, actingUserId);
			const clash = await tx.paymentPlanTemplate.findFirst({
				where: { name, ...(input.id ? { id: { not: input.id } } : {}) },
				select: { id: true },
			});
			if (clash) throw new ConflictException("付款计划名称已存在");
			if (input.id) {
				const before = await tx.paymentPlanTemplate.findUnique({
					where: { id: input.id },
				});
				if (!before) throw new NotFoundException("付款计划不存在");
				if (before.version !== input.version)
					throw new ConflictException("付款计划已被修改，请刷新后重试");
				return tx.paymentPlanTemplate.update({
					where: { id: before.id, version: input.version },
					data: {
						name,
						installments: input.installments,
						version: { increment: 1 },
					},
					select: { id: true, name: true, installments: true, version: true },
				});
			}
			return tx.paymentPlanTemplate.create({
				data: { name, installments: input.installments },
				select: { id: true, name: true, installments: true, version: true },
			});
		});
	}

	async deleteOrder(id: string, actingUserId: string) {
		await assertWritableSalesOrderAccess(this.db, actingUserId, id);
		return this.db.$transaction(async (tx) => {
			await tx.$queryRaw`SELECT id FROM "salesOrder" WHERE id = ${id} FOR UPDATE`;
			await this.requireActiveRelatedRecord(tx, "order", id, actingUserId);
			const order = await tx.salesOrder.findUniqueOrThrow({
				where: { id },
				select: { sourceQuotationRootId: true },
			});
			if (
				order.sourceQuotationRootId ||
				(await listOrderSampleCreditRequests(tx, id)).length
			)
				throw new ConflictException(
					"该订单已有报价来源或样品费申请，请取消订单留档",
				);
			return tx.salesOrder.delete({
				where: {
					id,
					legacySource: null,
					OR: [
						{ approvalState: null },
						{ approvalState: { in: ["DRAFT", "REJECTED"] } },
					],
					company: { is: { poolState: "PRIVATE" } },
				},
				select: { id: true },
			});
		});
	}

	async createPayment(input: PaymentCreateInput, actingUserId: string) {
		await assertWritableSalesOrderAccess(this.db, actingUserId, input.orderId);
		const row = await this.db.$transaction(
			async (tx) => {
				await this.requireActiveRelatedRecord(
					tx,
					"order",
					input.orderId,
					actingUserId,
					true,
				);
				return tx.payment.create({
					data: {
						orderId: input.orderId,
						kind: input.kind,
						amount: fromCents(input.amountCents) ?? 0,
						expectedAt: parseDate(input.expectedAt),
						receivedAt: parseDate(input.receivedAt),
						reference: textValue(input.reference),
						notes: textValue(input.notes),
					},
					select: { id: true },
				});
			},
			{
				isolationLevel: PrismaNamespace.TransactionIsolationLevel.Serializable,
			},
		);
		this.logger.log({
			message: "Payment recorded",
			orderId: input.orderId,
			paymentId: row.id,
			kind: input.kind,
		});
		return row;
	}

	async updatePayment(
		id: string,
		input: PaymentUpdateInput,
		actingUserId: string,
	) {
		await assertPaymentAccess(this.db, actingUserId, id);
		const data: Prisma.PaymentUpdateInput = {};
		if (input.kind !== undefined) data.kind = input.kind;
		if (input.amountCents !== undefined) {
			data.amount = fromCents(input.amountCents) ?? 0;
		}
		if (input.expectedAt !== undefined) {
			data.expectedAt = parseDate(input.expectedAt);
		}
		if (input.receivedAt !== undefined) {
			data.receivedAt = parseDate(input.receivedAt);
		}
		if (input.reference !== undefined) {
			data.reference = textValue(input.reference);
		}
		if (input.notes !== undefined) data.notes = textValue(input.notes);
		try {
			return await this.db.$transaction(async (tx) => {
				await this.requireActiveRelatedRecord(tx, "payment", id, actingUserId);
				await this.requireManualPayment(tx, id);
				return tx.payment.update({
					where: {
						id,
						receiptAllocation: { is: null },
						order: {
							is: {
								company: { is: { poolState: "PRIVATE" } },
							},
						},
					},
					data,
					select: { id: true },
				});
			});
		} catch (error) {
			throw this.translatePayment(error, id);
		}
	}

	async deletePayment(id: string, actingUserId: string) {
		await assertPaymentAccess(this.db, actingUserId, id);
		try {
			return await this.db.$transaction(async (tx) => {
				await this.requireActiveRelatedRecord(tx, "payment", id, actingUserId);
				await this.requireManualPayment(tx, id);
				return tx.payment.delete({
					where: {
						id,
						receiptAllocation: { is: null },
						order: {
							is: {
								company: { is: { poolState: "PRIVATE" } },
							},
						},
					},
					select: { id: true },
				});
			});
		} catch (error) {
			throw this.translatePayment(error, id);
		}
	}

	private async requireManualPayment(tx: Prisma.TransactionClient, id: string) {
		const linked = await tx.receiptAllocation.count({
			where: { paymentId: id },
		});
		if (linked)
			throw new ConflictException("这笔回款来自收款核销，请在收款单中作废");
	}

	async setQuotationStatus(
		id: string,
		status: QuotationStatus,
		actingUserId: string,
	) {
		await assertQuotationAccess(this.db, actingUserId, id);
		try {
			return await this.db.$transaction(
				async (tx) => {
					await this.requireActiveQuotation(tx, actingUserId, id);
					const quotation = await tx.quotation.findUnique({
						where: {
							id,
							deal: { is: { company: { is: { poolState: "PRIVATE" } } } },
						},
						select: { id: true, dealId: true, status: true },
					});
					if (!quotation)
						throw new NotFoundException(`No quotation with id ${id}.`);
					const now = new Date();
					const updated = await tx.quotation.update({
						where: {
							id,
							deal: { is: { company: { is: { poolState: "PRIVATE" } } } },
						},
						data: {
							rowVersion: { increment: 1 },
							status,
							sentAt: status === "SENT" ? now : undefined,
						},
						select: { id: true, status: true, dealId: true },
					});
					if (status === "SENT" && quotation.dealId) {
						await tx.deal.updateMany({
							where: {
								id: quotation.dealId,
								company: { is: { poolState: "PRIVATE" } },
								stage: {
									in: ["NEW_INQUIRY", "CONTACTED", "REPLIED", "RFQ_RECEIVED"],
								},
							},
							data: { stage: "QUOTED", stageChangedAt: now, quotedAt: now },
						});
					}
					return updated;
				},
				{
					isolationLevel:
						PrismaNamespace.TransactionIsolationLevel.Serializable,
				},
			);
		} catch (error) {
			throw this.translateQuotation(error, id);
		}
	}

	async delete(
		id: string,
		actingUserId: string,
	): Promise<{ id: string; name: string }> {
		await assertDealAccess(this.db, actingUserId, id);
		let deleted: { targets: StampTargets; name: string };

		try {
			deleted = await this.db.$transaction(
				async (tx) => {
					if (!(await customerTaskIsActive(tx, { dealId: id }, true)))
						throw new ConflictException(
							"客户已进入回收箱，请先恢复后再删除商机",
						);
					await assertDealAccess(tx as Db, actingUserId, id);
					const targets = await this.stamp.targetsOf({ dealId: id }, tx);

					const deal = await tx.deal.delete({
						where: { id, company: { is: { poolState: "PRIVATE" } } },
						select: { name: true },
					});

					return { targets, name: deal.name };
				},
				{
					isolationLevel:
						PrismaNamespace.TransactionIsolationLevel.Serializable,
				},
			);
		} catch (error) {
			throw this.translate(error, id);
		}

		await this.stamp.recomputeAfterDelete(deleted.targets, { dealId: id });

		this.logger.log({
			message: "Inquiry deleted",
			dealId: id,
			name: deleted.name,
		});

		return { id, name: deleted.name };
	}

	async setStage(input: SetStageInput, actingUserId: string) {
		await assertDealAccess(this.db, actingUserId, input.id);
		const result = await this.db.$transaction(
			async (tx) => {
				if (!(await customerTaskIsActive(tx, { dealId: input.id }, true)))
					throw new ConflictException(
						"客户已进入回收箱，请先恢复后再修改商机阶段",
					);
				await assertDealAccess(tx as Db, actingUserId, input.id);
				const deal = await tx.deal.findUnique({
					where: { id: input.id, company: { is: { poolState: "PRIVATE" } } },
					select: { id: true, stage: true, companyId: true },
				});

				if (!deal) {
					throw new NotFoundException(`No inquiry with id ${input.id}.`);
				}

				if (deal.stage === input.stage) {
					return {
						deal,
						updated: { id: deal.id, stage: deal.stage },
						changed: false,
					};
				}

				const closedReason = input.closedReason?.trim();
				if (isLosingInquiryStage(input.stage) && !closedReason) {
					throw new BadRequestException(
						"Say why it was lost — an inquiry with no reason teaches nobody anything.",
					);
				}

				const now = new Date();
				const closed = isClosedInquiryStage(input.stage);

				const updated = await tx.deal.update({
					where: { id: input.id, company: { is: { poolState: "PRIVATE" } } },
					data: {
						stage: input.stage,
						stageChangedAt: now,
						closedAt: closed ? now : null,
						closedReason: closed ? (closedReason ?? null) : null,
					},
					select: { id: true, stage: true },
				});
				await tx.activity.create({
					data: {
						type: ActivityType.STAGE_CHANGE,
						subject: "Inquiry stage changed",
						body: closedReason ?? null,
						occurredAt: now,
						companyId: deal.companyId,
						dealId: deal.id,
						createdById: actingUserId,
						meta: { from: deal.stage, to: input.stage },
					},
				});
				await this.stamp.touch(
					{ companyId: deal.companyId, dealId: deal.id },
					now,
					tx,
				);
				return { deal, updated, changed: true };
			},
			{
				isolationLevel: PrismaNamespace.TransactionIsolationLevel.Serializable,
			},
		);
		const { deal, updated } = result;
		if (!result.changed) return { ...updated, changed: false };

		this.logger.log({
			message: "Inquiry stage changed",
			dealId: deal.id,
			from: deal.stage,
			to: input.stage,
		});

		await this.agent.inquiryChanged(
			deal.id,
			`Stage changed from ${deal.stage} to ${input.stage}`,
		);

		return { ...updated, changed: true };
	}

	private async requireActiveDeal(
		tx: Prisma.TransactionClient,
		dealId: string,
	) {
		if (!(await customerTaskIsActive(tx, { dealId }, true)))
			throw new ConflictException("客户已进入回收箱，请先恢复后再操作关联业务");
	}

	private async requireActiveRelatedRecord(
		tx: Prisma.TransactionClient,
		kind: "sample" | "order" | "payment",
		id: string,
		actingUserId: string,
		operational = false,
	) {
		if (kind === "sample") {
			const sample = await assertSampleAccess(tx as Db, actingUserId, id);
			return this.requireActiveDeal(tx, sample.dealId);
		}
		const orderId =
			kind === "payment"
				? (await assertPaymentAccess(tx as Db, actingUserId, id)).orderId
				: id;
		const order = await assertWritableSalesOrderAccess(
			tx as Db,
			actingUserId,
			orderId,
		);
		if (operational || kind === "payment") requireSalesOrderOperational(order);
		if (!(await customerTaskIsActive(tx, { companyId: order.companyId }, true)))
			throw new ConflictException("客户已进入回收箱，请先恢复后再操作关联业务");
	}

	private async requireActiveQuotation(
		tx: Prisma.TransactionClient,
		actingUserId: string,
		id: string,
	) {
		const quotation = await assertQuotationAccess(tx as Db, actingUserId, id);
		if (
			!(await customerTaskIsActive(
				tx,
				{ companyId: quotation.companyId, dealId: quotation.dealId },
				true,
			))
		)
			throw new ConflictException("客户已进入回收箱，请先恢复后再操作报价");
		return quotation;
	}

	private searchFilter(q: string): Prisma.DealWhereInput {
		const term = q.trim();
		if (!term) return {};

		return {
			OR: [
				{ name: { contains: term, mode: "insensitive" } },
				{ inquiryNo: { contains: term, mode: "insensitive" } },
				{ productSummary: { contains: term, mode: "insensitive" } },
				{ company: { name: { contains: term, mode: "insensitive" } } },
			],
		};
	}

	private buildWhere(input: DealListInput): Prisma.DealWhereInput {
		const clauses: Prisma.DealWhereInput[] = [
			dealPoolBoundary(),
			this.searchFilter(input.q),
		];

		if (input.companyId) {
			clauses.push({ companyId: input.companyId });
		}

		if (input.owner !== FACET_ALL) {
			clauses.push({
				ownerId: input.owner === FACET_UNASSIGNED ? { in: [] } : input.owner,
			});
		}

		if (input.status === "open") {
			clauses.push({ stage: { in: [...OPEN_INQUIRY_STAGES] } });
		} else if (input.status === "closed") {
			clauses.push({ stage: { in: [...CLOSED_INQUIRY_STAGES] } });
		}

		if (input.stage !== FACET_ALL) {
			clauses.push({ stage: input.stage as DealStage });
		}

		if (input.closing !== FACET_ALL) {
			clauses.push(closingFilter(input.closing as ClosingWindow));
		}

		return { AND: clauses };
	}

	private async facetCounts(input: DealListInput) {
		const where: Prisma.DealWhereInput = {
			AND: [dealPoolBoundary(), this.searchFilter(input.q)],
		};

		const [owners, stages, ...closingCounts] = await Promise.all([
			this.db.deal.groupBy({ by: ["ownerId"], where, _count: { _all: true } }),
			this.db.deal.groupBy({ by: ["stage"], where, _count: { _all: true } }),
			...CLOSING_WINDOWS.map((window) =>
				this.db.deal.count({ where: { ...where, ...closingFilter(window) } }),
			),
		]);

		const stageCounts = countsByKey(stages, "stage");
		const openCount = OPEN_INQUIRY_STAGES.reduce(
			(total, stage) => total + (stageCounts[stage] ?? 0),
			0,
		);
		const closedCount = CLOSED_INQUIRY_STAGES.reduce(
			(total, stage) => total + (stageCounts[stage] ?? 0),
			0,
		);

		return {
			status: { open: openCount, closed: closedCount },
			owner: countsByKey(owners, "ownerId", FACET_UNASSIGNED),
			stage: stageCounts,
			closing: Object.fromEntries(
				CLOSING_WINDOWS.map((window, index) => [
					window,
					closingCounts[index] ?? 0,
				]),
			),
		};
	}

	private translateQuotation(error: unknown, id: string): unknown {
		if (
			error instanceof PrismaNamespace.PrismaClientKnownRequestError &&
			error.code === "P2025"
		) {
			return new NotFoundException(`No quotation with id ${id}.`);
		}
		return error;
	}

	private translatePayment(error: unknown, id: string): unknown {
		if (
			error instanceof PrismaNamespace.PrismaClientKnownRequestError &&
			error.code === "P2025"
		) {
			return new NotFoundException(`No payment with id ${id}.`);
		}
		return error;
	}

	private translate(error: unknown, id: string): unknown {
		if (
			error instanceof PrismaNamespace.PrismaClientKnownRequestError &&
			error.code === "P2025"
		) {
			return new NotFoundException(`No deal with id ${id}.`);
		}
		return this.translateRelations(error);
	}

	private translateRelations(error: unknown): unknown {
		if (
			error instanceof PrismaNamespace.PrismaClientKnownRequestError &&
			(error.code === "P2003" || error.code === "P2025")
		) {
			return new BadRequestException(
				"That company or owner does not exist any more.",
			);
		}
		return error;
	}
}

function closingFilter(window: ClosingWindow): Prisma.DealWhereInput {
	const now = new Date();
	const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
	const startOfNextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
	const startOfMonthAfter = new Date(now.getFullYear(), now.getMonth() + 2, 1);

	switch (window) {
		case "overdue":
			return {
				expectedOrderDate: { lt: now },
				stage: { in: [...OPEN_INQUIRY_STAGES] },
			};
		case "this-month":
			return {
				expectedOrderDate: { gte: startOfMonth, lt: startOfNextMonth },
			};
		case "next-month":
			return {
				expectedOrderDate: { gte: startOfNextMonth, lt: startOfMonthAfter },
			};
		case "later":
			return { expectedOrderDate: { gte: startOfMonthAfter } };
		case "none":
			return { expectedOrderDate: null };
	}
}

function parseDate(value: string | null | undefined): Date | null {
	if (value === null || value === undefined || value === "") return null;
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) {
		throw new BadRequestException(`"${value}" is not a date.`);
	}
	return date;
}

function textValue(value: string | null | undefined): string | null {
	return value === null || value === undefined ? null : blankToNull(value);
}

function inquiryNumber(receivedAt: Date): string {
	const stamp = receivedAt
		.toISOString()
		.replace(/[-:TZ.]/g, "")
		.slice(0, 14);
	return `INQ-${stamp}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
}

function proformaNumber(): string {
	const now = new Date();
	const stamp = now
		.toISOString()
		.replace(/[-:TZ.]/g, "")
		.slice(0, 14);
	return `PI-${stamp}-${crypto.randomUUID().slice(0, 4).toUpperCase()}`;
}

function quotationLines(items: QuotationCreateInput["items"]) {
	return items.map(
		({ unitPriceCents, unitPrice, quantity, ...item }, sortOrder) => {
			const price = new PrismaNamespace.Decimal(
				unitPrice ?? fromCents(unitPriceCents) ?? 0,
			);
			return {
				...item,
				quantity,
				sortOrder,
				unitPrice: price,
				lineTotal: new PrismaNamespace.Decimal(
					quoteLineTotal(
						String(quantity),
						price.toString(),
						unitPrice === undefined ? 2 : 4,
					),
				),
			};
		},
	);
}

function salesOrderNumber() {
	return `SO-${Date.now().toString(36)}-${randomUUID().slice(0, 8)}`.toUpperCase();
}

function salesOrderLines(items: OrderCreateInput["items"]) {
	return items.map(({ unitPriceDecimal, unitPrice, quantity, ...item }) => {
		const price = new PrismaNamespace.Decimal(unitPriceDecimal ?? unitPrice);
		return {
			...item,
			quantity,
			unitPrice: price,
			totalPrice: price.times(quantity).toDecimalPlaces(4),
		};
	});
}

function lineSum(values: Prisma.Decimal[]) {
	const sum = values.reduce(
		(total, value) => total.plus(value),
		new PrismaNamespace.Decimal(0),
	);
	if (sum.gte(100_000_000_000_000))
		throw new BadRequestException("订单或报价金额超出可用范围");
	return sum;
}

function quotationGrossProfit(
	total: Prisma.Decimal,
	currency: string,
	items: { costAmount: Prisma.Decimal | null; costCurrency: string | null }[],
) {
	if (
		!items.length ||
		items.some(
			({ costAmount, costCurrency }) =>
				!costAmount || costCurrency !== currency,
		)
	)
		return null;
	const cost = items.reduce(
		(amount, item) => amount.plus(item.costAmount ?? 0),
		new PrismaNamespace.Decimal(0),
	);
	return total.minus(cost).toString();
}

async function requireLinkedCatalogProducts(
	tx: Prisma.TransactionClient,
	lines?: readonly { productId?: string | null }[],
) {
	const ids = [
		...new Set(
			(lines ?? []).flatMap((line) => (line.productId ? [line.productId] : [])),
		),
	];
	if (
		ids.length &&
		(await tx.productCatalogEntry.count({
			where: { id: { in: ids }, organizationId: WORKSPACE_ID },
		})) !== ids.length
	)
		throw new BadRequestException("关联产品不存在或不属于当前工作区");
}

function deliveryTerms(
	input: Pick<OrderCreateInput, "deliveryTerms" | "packingRequirements">,
) {
	return {
		deliveryTerms: input.deliveryTerms,
		packingRequirements: input.packingRequirements,
	};
}

function structuredDate(value?: string | null) {
	return value === undefined ? undefined : parseDate(value);
}

function salesDelivery(input: OrderCreateInput | OrderUpdateInput) {
	return {
		...deliveryTerms(input),
		portOfLoading: input.portOfLoading,
		portOfDischarge: input.portOfDischarge,
		expectedCompletionDate: structuredDate(input.expectedCompletionDate),
		expectedDeliveryDate: structuredDate(input.expectedDeliveryDate),
		estimatedCost: input.estimatedCost,
	};
}

function quotationDelivery(input: QuotationUpdateInput) {
	return {
		...deliveryTerms(input),
		customerReference: input.customerReference,
		quotationDate: structuredDate(input.quotationDate),
		paymentNetDays: input.paymentNetDays,
	};
}

function sampleTerms(input: SampleUpdateInput) {
	return {
		sampleDate: structuredDate(input.sampleDate),
		freightPayer: input.freightPayer,
		sampleCost: input.sampleCost,
		currency: input.currency,
		customerFeedback: input.customerFeedback,
		feedbackDate: structuredDate(input.feedbackDate),
	};
}

function sampleLines(items: NonNullable<SampleCreateInput["items"]>) {
	return items.map((item, index) => ({ ...item, lineNo: index + 1 }));
}

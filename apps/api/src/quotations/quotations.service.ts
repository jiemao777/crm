import { randomUUID } from "node:crypto";
import { type Db, Prisma } from "@crm/db";
import { customerTaskIsActive } from "@crm/db/customer-task-lifecycle";
import { quoteLineTotal } from "@crm/db/quotation-pricing";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import {
	BadRequestException,
	ConflictException,
	ForbiddenException,
	Injectable,
	NotFoundException,
} from "@nestjs/common";
import type { z } from "zod";
import { assertQuotationAccess } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import {
	DEFAULT_APPRECIATION_THRESHOLD_PERCENT,
	ORDER_EXCHANGE_RATE_RULE_ID,
} from "../deals/order-exchange-rate";
import { salesTotal } from "../deals/sales-order-pricing";
import {
	assertQuoteOrderCustomer,
	existingQuotationOrder,
} from "./quotation-conversion";
import { quotationChanges } from "./quotation-diff";
import { quotationNumber } from "./quotation-number";
import {
	lockQuotationExchangeRate,
	quotationRate,
	shanghaiDay,
} from "./quotation-rate";
import { nextQuotationVersion } from "./quotation-version";
import type {
	quotationList,
	quotationLookup,
	RevisionInput,
} from "./quotations.contracts";
import { quotationLocation, revisionDiff } from "./quotations.contracts";

const summary = {
	id: true,
	companyId: true,
	company: { select: { name: true } },
	dealId: true,
	quoteNumber: true,
	originalQuoteNumber: true,
	sourceType: true,
	sourceSummary: true,
	version: true,
	rowVersion: true,
	updatedAt: true,
	currency: true,
	exchangeRate: true,
	quotationDate: true,
	createdAt: true,
	total: true,
} satisfies Prisma.QuotationSelect;
type Summary = Prisma.QuotationGetPayload<{ select: typeof summary }>;
type Item = Prisma.QuotationItemGetPayload<object>;
type Rates = Parameters<typeof quotationRate>[1];
function editableItem(item: Item) {
	return {
		productName: item.productName,
		sku: item.sku,
		unit: item.unit,
		specification: item.specification,
		quantity: item.quantity.toString(),
		unitPrice: item.unitPrice.toString(),
		lineTotal: item.lineTotal.toString(),
	};
}
function itemSearch(q: string): Prisma.QuotationItemWhereInput {
	if (!q) return {};
	const term = { contains: q, mode: "insensitive" as const };
	return {
		OR: [{ sku: term }, { productName: term }, { specification: term }],
	};
}

@Injectable()
export class QuotationsService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	private async ratesByCurrency(currencies?: string[]) {
		const rates =
			currencies?.length === 0
				? []
				: await this.db.orderExchangeRate.findMany({
						where: {
							currency: currencies ? { in: currencies } : { not: "CNY" },
						},
						orderBy: { effectiveDate: "desc" },
						select: { currency: true, effectiveDate: true, rate: true },
					});
		const byCurrency = new Map<string, Rates>();
		for (const rate of rates) {
			const entries = byCurrency.get(rate.currency);
			if (entries) entries.push(rate);
			else byCurrency.set(rate.currency, [rate]);
		}
		return byCurrency;
	}

	private async summaries(
		rows: Summary[],
		now: Date,
		ratesByCurrency?: ReadonlyMap<string, Rates>,
	) {
		const rates =
			ratesByCurrency ??
			(await this.ratesByCurrency([
				...new Set(rows.map((row) => row.currency).filter((c) => c !== "CNY")),
			]));
		return rows.map((row) => ({
			...row,
			total: row.total.toString(),
			exchangeRate: row.exchangeRate?.toString() ?? null,
			quotationDate: row.quotationDate?.toISOString().slice(0, 10) ?? null,
			createdAt: row.createdAt.toISOString(),
			rate: quotationRate(row, rates.get(row.currency) ?? [], now),
		}));
	}

	async list(input: z.infer<typeof quotationList>) {
		const term = { contains: input.q, mode: "insensitive" as const };
		const where: Prisma.QuotationWhereInput = {
			companyId: input.companyId,
			sourceType: input.sourceType,
			...(input.q
				? {
						OR: [
							{ quoteNumber: term },
							{ originalQuoteNumber: term },
							{ company: { name: term } },
							{ items: { some: itemSearch(input.q) } },
						],
					}
				: {}),
			quotationDate: {
				gte: input.dateFrom ? new Date(input.dateFrom) : undefined,
				lte: input.dateTo ? new Date(input.dateTo) : undefined,
			},
		};
		const skip = (input.page - 1) * input.pageSize;
		const orderBy = [
			{ createdAt: "desc" },
			{ id: "desc" },
		] satisfies Prisma.QuotationOrderByWithRelationInput[];
		const now = new Date();
		if (!input.status) {
			const [rows, total] = await Promise.all([
				this.db.quotation.findMany({
					where,
					orderBy,
					skip,
					take: input.pageSize,
					select: summary,
				}),
				this.db.quotation.count({ where }),
			]);
			return { rows: await this.summaries(rows, now), total };
		}
		const rates = await this.ratesByCurrency();
		const rows: Awaited<ReturnType<typeof this.summaries>> = [];
		let total = 0;
		let cursor: string | undefined;
		do {
			const batch: Summary[] = await this.db.quotation.findMany({
				where,
				orderBy,
				take: 200,
				...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
				select: summary,
			});
			for (const row of await this.summaries(batch, now, rates)) {
				if (row.rate.status !== input.status) continue;
				if (total >= skip && rows.length < input.pageSize) rows.push(row);
				total++;
			}
			cursor = batch.length === 200 ? batch.at(-1)?.id : undefined;
		} while (cursor);
		return { rows, total };
	}

	async lookupItems(input: z.infer<typeof quotationLookup>) {
		const items = await this.db.quotationItem.findMany({
			where: {
				quotation: { companyId: input.companyId },
				...itemSearch(input.q),
			},
			orderBy: [
				{ quotation: { createdAt: "desc" } },
				{ sortOrder: "asc" },
				{ id: "asc" },
			],
			take: input.limit,
			include: { quotation: { select: summary } },
		});
		const summaries = await this.summaries(
			items.map((item) => item.quotation),
			new Date(),
		);
		return items.map((item, i) => {
			const quotation = summaries[i];
			if (!quotation) throw new Error("报价明细缺少对应的报价摘要");
			return {
				id: item.id,
				...editableItem(item),
				sourceLocation:
					quotationLocation.safeParse(item.sourceLocation).data ?? null,
				quotation,
			};
		});
	}

	async detail(id: string, userId: string) {
		const row = await this.db.quotation.findUnique({
			where: { id },
			include: {
				company: {
					select: {
						name: true,
						poolState: true,
						recycleEntry: { select: { companyId: true } },
					},
				},
				items: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
				sourceDocument: { select: { id: true, name: true } },
			},
		});
		if (!row) throw new NotFoundException("报价不存在或无读取权限");
		let canRevise = false;
		if (row.company.poolState === "PRIVATE" && !row.company.recycleEntry) {
			try {
				await assertQuotationAccess(this.db, userId, id);
				canRevise = true;
			} catch (error) {
				if (
					!(
						error instanceof ForbiddenException ||
						error instanceof NotFoundException
					)
				)
					throw error;
			}
		}
		const root = row.rootQuotationId ?? row.id;
		const [head] = await this.summaries([row], new Date());
		if (!head) throw new NotFoundException("报价不存在或无读取权限");
		const versions = await this.db.quotation.findMany({
			where: {
				companyId: row.companyId,
				OR: [{ id: root }, { rootQuotationId: root }],
			},
			orderBy: { version: "asc" },
			select: { id: true, version: true, quoteNumber: true },
		});
		const conversion = row.dealId
			? null
			: await this.conversion(row, userId, head.rate, versions.at(-1)?.id);
		return {
			...head,
			updatedAt: row.updatedAt.toISOString(),
			canRevise,
			conversion,
			incoterm: row.incoterm,
			originPort: row.originPort,
			destinationPort: row.destinationPort,
			validUntil: row.validUntil?.toISOString().slice(0, 10) ?? null,
			sourceDocument: row.sourceDocument,
			sourceEmailMessageId: row.sourceEmailMessageId,
			revisionDiff: revisionDiff.safeParse(row.revisionDiff).data ?? null,
			versions,
			items: row.items.map((item) => ({
				id: item.id,
				...editableItem(item),
				sourceLocation:
					quotationLocation.safeParse(item.sourceLocation).data ?? null,
			})),
		};
	}

	private async conversion(
		row: Summary & {
			status: string;
			rootQuotationId: string | null;
			paymentTerms: string | null;
			deliveryTerms: string | null;
			packingRequirements: string | null;
			validUntil: Date | null;
			items: Item[];
			company: { poolState: string };
		},
		userId: string,
		rate: ReturnType<typeof quotationRate>,
		latestId: string | undefined,
	) {
		const [existing, rule] = await Promise.all([
			row.company.poolState === "PRIVATE"
				? existingQuotationOrder(this.db, userId, row)
				: { hasOrder: false, order: null },
			this.db.orderExchangeRateRule.findUnique({
				where: { id: ORDER_EXCHANGE_RATE_RULE_ID },
				select: { appreciationThresholdPercent: true },
			}),
		]);
		let canConvert = false;
		let total: string | null = null;
		let needsRevision = row.sourceType !== "CRM" || row.status === "DECLINED";
		try {
			await assertQuoteOrderCustomer(this.db, userId, row.companyId);
			if (row.items.length) total = salesTotal(row.total).toFixed(2);
			needsRevision ||= total === null;
			canConvert = !existing.hasOrder && !needsRevision;
		} catch (error) {
			if (error instanceof BadRequestException) needsRevision = true;
			if (
				!(
					error instanceof ForbiddenException ||
					error instanceof NotFoundException ||
					error instanceof ConflictException ||
					error instanceof BadRequestException
				)
			)
				throw error;
		}
		const now = new Date();
		const day =
			row.quotationDate?.toISOString().slice(0, 10) ??
			shanghaiDay(row.createdAt);
		const threshold =
			rule?.appreciationThresholdPercent ??
			DEFAULT_APPRECIATION_THRESHOLD_PERCENT;
		const appreciation =
			rate.deviationPercent &&
			rate.currentRateDate &&
			rate.currentRateDate >= day
				? new Prisma.Decimal(rate.deviationPercent).negated()
				: null;
		return {
			...existing,
			canConvert,
			needsRevision,
			total,
			paymentTerms: row.paymentTerms,
			deliveryTerms: row.deliveryTerms,
			packingRequirements: row.packingRequirements,
			isOlderVersion: !!latestId && latestId !== row.id,
			expired:
				row.status === "EXPIRED" ||
				rate.daysElapsed > 30 ||
				(row.validUntil !== null &&
					row.validUntil.toISOString().slice(0, 10) < shanghaiDay(now)),
			appreciation: appreciation?.gt(threshold)
				? appreciation.toFixed(2)
				: null,
		};
	}

	async createRevision(userId: string, input: RevisionInput) {
		try {
			return await this.db.$transaction(
				async (tx) => {
					const id = input.parentQuotationId;
					const access = await assertQuotationAccess(tx as Db, userId, id);
					if (
						!(await customerTaskIsActive(
							tx,
							{ companyId: access.companyId },
							true,
						))
					)
						throw new ConflictException("客户已进入回收箱");
					const parent = await tx.quotation.findUniqueOrThrow({
						where: { id },
						include: { items: true },
					});
					const root = parent.rootQuotationId ?? id;
					const lock = await tx.quotation.updateMany({
						where: { id, rowVersion: input.expectedRowVersion },
						data: { rootQuotationId: root, rowVersion: { increment: 1 } },
					});
					if (!lock.count)
						throw new ConflictException("报价已修改，请刷新后重试");
					const version = await nextQuotationVersion(tx, parent.dealId, root);
					const originals = new Map(
						parent.items.map((item) => [item.id, item]),
					);
					const lineChanges = [];
					const lines: Prisma.QuotationItemCreateWithoutQuotationInput[] = [];
					let total = new Prisma.Decimal(0);
					for (const [sortOrder, item] of input.items.entries()) {
						const old = item.id ? originals.get(item.id) : undefined;
						if (item.id && !old)
							throw new BadRequestException("报价行重复或不属于原报价");
						if (old) originals.delete(old.id);
						const lineTotal = new Prisma.Decimal(
							quoteLineTotal(item.quantity, item.unitPrice),
						);
						total = total.plus(lineTotal);
						const before = old ? editableItem(old) : null;
						const { id: oldId, ...fields } = item;
						const after = { ...fields, lineTotal: lineTotal.toString() };
						const changes = quotationChanges(before ?? {}, after);
						if (!old || changes.length)
							lineChanges.push({
								id: oldId ?? null,
								sortOrder,
								action: old ? "update" : "add",
								changes,
							});
						lines.push({
							...fields,
							lineTotal,
							sortOrder,
							previousSnapshot: before ?? Prisma.DbNull,
							sourceLocation:
								(old?.sourceLocation as Prisma.InputJsonValue) ?? Prisma.DbNull,
							...(old?.productId
								? { product: { connect: { id: old.productId } } }
								: {}),
							costAmount: old?.costAmount,
							costCurrency: old?.costCurrency,
							notes: old?.notes,
						});
					}
					if (total.gte("100000000000000"))
						throw new BadRequestException("报价金额超过上限");
					for (const old of originals.values())
						lineChanges.push({
							id: old.id,
							action: "delete",
							before: editableItem(old),
						});
					const {
						currency,
						incoterm,
						originPort,
						destinationPort,
						validUntil,
					} = input;
					const quoteDay = shanghaiDay(new Date());
					const exchangeRate = await lockQuotationExchangeRate(
						tx,
						currency,
						quoteDay,
						input.exchangeRate,
					);
					const header = quotationChanges(
						{
							currency: parent.currency,
							incoterm: parent.incoterm,
							originPort: parent.originPort,
							destinationPort: parent.destinationPort,
							validUntil: parent.validUntil?.toISOString().slice(0, 10) ?? null,
							exchangeRate: parent.exchangeRate?.toString() ?? null,
						},
						{
							currency,
							incoterm,
							originPort,
							destinationPort,
							validUntil,
							exchangeRate,
						},
					);
					return tx.quotation.create({
						data: {
							id: randomUUID(),
							companyId: parent.companyId,
							dealId: parent.dealId,
							parentQuotationId: id,
							rootQuotationId: root,
							version,
							quoteNumber: quotationNumber(),
							originalQuoteNumber: parent.originalQuoteNumber,
							sourceDocumentId: parent.sourceDocumentId,
							sourceEmailMessageId: parent.sourceEmailMessageId,
							sourceSummary: parent.sourceSummary,
							sourceType: "CRM",
							createdById: userId,
							quotationDate: new Date(quoteDay),
							exchangeRate,
							currency,
							incoterm,
							originPort,
							destinationPort,
							validUntil: validUntil ? new Date(validUntil) : null,
							paymentTerms: parent.paymentTerms,
							customerReference: parent.customerReference,
							paymentNetDays: parent.paymentNetDays,
							deliveryTerms: parent.deliveryTerms,
							packingRequirements: parent.packingRequirements,
							leadTimeDays: parent.leadTimeDays,
							notes: parent.notes,
							revisionDiff: { header, items: lineChanges },
							subtotal: total,
							total,
							items: { create: lines },
						},
						select: { id: true, version: true, quoteNumber: true },
					});
				},
				{ isolationLevel: "Serializable" },
			);
		} catch (error) {
			if (
				isTransactionWriteConflict(error) ||
				(error instanceof Prisma.PrismaClientKnownRequestError &&
					error.code === "P2002")
			)
				throw new ConflictException("报价版本冲突，请刷新后重试");
			throw error;
		}
	}
}

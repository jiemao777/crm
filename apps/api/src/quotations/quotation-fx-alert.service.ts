import { createHash } from "node:crypto";
import { isWorkspaceRole, WORKSPACE_ID } from "@crm/auth";
import { type Db, Prisma } from "@crm/db";
import { ForbiddenException, Injectable } from "@nestjs/common";
import { AccessService } from "../access/access.service";
import { withAccess } from "../access/access-context";
import { InjectDatabase } from "../database/database.constants";
import { OPEN_INQUIRY_STAGES } from "../deals/deal-stage";
import {
	DEFAULT_APPRECIATION_THRESHOLD_PERCENT,
	ORDER_EXCHANGE_RATE_RULE_ID,
} from "../deals/order-exchange-rate";
import { quotationRate, shanghaiDay } from "./quotation-rate";

const DAY_MS = 86_400_000;
const FX_TASK_PREFIX = "quotation-fx:";

const select = {
	id: true,
	quoteNumber: true,
	rootQuotationId: true,
	dealId: true,
	companyId: true,
	currency: true,
	exchangeRate: true,
	quotationDate: true,
	createdAt: true,
	deal: { select: { ownerId: true } },
	company: { select: { ownerId: true } },
} satisfies Prisma.QuotationSelect;

type Series = {
	id: string;
	dealId: string | null;
	rootQuotationId: string | null;
};
type FxTask = Prisma.ActivityCreateManyInput & {
	id: string;
	meta: { reminder: "quotation-fx"; quotationId: string };
};

function seriesOf(row: Series) {
	return row.dealId
		? `deal:${row.dealId}`
		: `quote:${row.rootQuotationId ?? row.id}`;
}

export function quotationFxTaskId(quotationId: string, ownerId: string) {
	return (
		FX_TASK_PREFIX +
		createHash("sha256")
			.update(JSON.stringify([quotationId, ownerId]))
			.digest("hex")
	);
}

export function quotationFxTaskQuotationId(id: string, meta: Prisma.JsonValue) {
	return id.startsWith(FX_TASK_PREFIX) &&
		meta &&
		typeof meta === "object" &&
		!Array.isArray(meta) &&
		meta.reminder === "quotation-fx" &&
		typeof meta.quotationId === "string"
		? meta.quotationId
		: null;
}

@Injectable()
export class QuotationFxAlertService {
	constructor(@InjectDatabase() private readonly db: Db) {}

	scan(now = new Date()) {
		return withAccess(null, () =>
			this.db.$transaction(
				async (tx) => {
					const day = shanghaiDay(now);
					const today = new Date(day);
					const start = new Date(today.getTime() - 30 * DAY_MS);
					const startShanghai = new Date(
						`${start.toISOString().slice(0, 10)}T00:00:00+08:00`,
					);
					const dueAt = new Date(`${day}T23:59:59.999+08:00`);
					const [rule, candidates] = await Promise.all([
						tx.orderExchangeRateRule.findUnique({
							where: { id: ORDER_EXCHANGE_RATE_RULE_ID },
							select: { appreciationThresholdPercent: true },
						}),
						tx.quotation.findMany({
							where: {
								status: { in: ["DRAFT", "SENT", "ACCEPTED"] },
								currency: { not: "CNY" },
								company: {
									is: { poolState: "PRIVATE", recycleEntry: { is: null } },
								},
								AND: [
									{
										OR: [
											{ salesOrder: { is: null } },
											{
												dealId: null,
												salesOrder: { is: { status: "CANCELLED" } },
											},
										],
									},
									{
										OR: [
											{ quotationDate: { gte: start, lte: today } },
											{
												quotationDate: null,
												createdAt: { gte: startShanghai, lte: now },
											},
										],
									},
									{
										OR: [{ validUntil: null }, { validUntil: { gte: today } }],
									},
									{
										OR: [
											{ dealId: null },
											{
												deal: {
													is: {
														stage: { in: [...OPEN_INQUIRY_STAGES] },
														salesOrders: { none: {} },
													},
												},
											},
										],
									},
								],
							},
							select,
						}),
					]);
					const tasks: FxTask[] = [];
					if (candidates.length) {
						const dealIds = [
							...new Set(candidates.flatMap((row) => row.dealId ?? [])),
						];
						const roots = [
							...new Set(
								candidates.flatMap((row) =>
									row.dealId ? [] : [row.rootQuotationId ?? row.id],
								),
							),
						];
						const owners = [
							...new Set(
								candidates.flatMap(
									(row) => row.deal?.ownerId ?? row.company.ownerId ?? [],
								),
							),
						];
						const currencies = [
							...new Set(candidates.map((row) => row.currency)),
						];
						const [rates, versions, members] = await Promise.all([
							tx.orderExchangeRate.findMany({
								where: {
									currency: { in: currencies },
									effectiveDate: { lte: today },
								},
								orderBy: { effectiveDate: "desc" },
								select: { currency: true, effectiveDate: true, rate: true },
							}),
							tx.quotation.findMany({
								where: {
									OR: [
										{ dealId: { in: dealIds } },
										{
											dealId: null,
											OR: [
												{ rootQuotationId: { in: roots } },
												{ id: { in: roots } },
											],
										},
									],
								},
								orderBy: [{ version: "desc" }, { id: "asc" }],
								select: {
									id: true,
									rootQuotationId: true,
									dealId: true,
									salesOrder: { select: { status: true } },
								},
							}),
							tx.member.findMany({
								where: {
									organizationId: WORKSPACE_ID,
									userId: { in: owners },
									user: { is: { disabledAt: null } },
								},
								select: { userId: true, role: true },
							}),
						]);
						const latest = new Map<string, string>();
						const ordered = new Set<string>();
						for (const row of versions) {
							const series = seriesOf(row);
							if (!latest.has(series)) latest.set(series, row.id);
							if (
								row.salesOrder &&
								(row.dealId !== null || row.salesOrder.status !== "CANCELLED")
							)
								ordered.add(series);
						}
						const activeOwners = new Set(
							members
								.filter(({ role }) => isWorkspaceRole(role))
								.map(({ userId }) => userId),
						);
						const threshold =
							rule?.appreciationThresholdPercent ??
							new Prisma.Decimal(DEFAULT_APPRECIATION_THRESHOLD_PERCENT);
						for (const row of candidates) {
							const series = seriesOf(row);
							const owner = row.deal?.ownerId ?? row.company.ownerId;
							if (
								!owner ||
								!activeOwners.has(owner) ||
								latest.get(series) !== row.id ||
								ordered.has(series)
							)
								continue;
							const fx = quotationRate(row, rates, now);
							const date =
								row.quotationDate?.toISOString().slice(0, 10) ??
								shanghaiDay(row.createdAt);
							if (
								!fx.deviationPercent ||
								!fx.currentRateDate ||
								fx.currentRateDate < date
							)
								continue;
							const decline = new Prisma.Decimal(fx.deviationPercent).negated();
							if (!decline.gt(threshold)) continue;
							tasks.push({
								id: quotationFxTaskId(row.id, owner),
								type: "TASK",
								subject: `汇率预警：报价 ${row.quoteNumber} 的 ${row.currency} 折人民币汇率下跌 ${decline.toFixed(2)}%，请复核报价`,
								body: `${fx.currentRateDate} 的汇率为 ${fx.currentRate}，报价汇率为 ${fx.quotedRate}（每 100 外币折合人民币）。`,
								dueAt,
								createdById: owner,
								companyId: row.companyId,
								dealId: row.dealId,
								meta: { reminder: "quotation-fx", quotationId: row.id },
							});
						}
					}
					const visibleTasks = await this.readableTasks(tx, tasks);
					return this.applyTasks(tx, visibleTasks, now);
				},
				{
					isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
					timeout: 30_000,
				},
			),
		);
	}

	private async applyTasks(
		tx: Prisma.TransactionClient,
		tasks: FxTask[],
		now: Date,
	) {
		const desired = new Map(tasks.map((task) => [task.id, task]));
		const autoResolved = { path: ["autoResolved"], equals: true };
		const existing = await tx.activity.findMany({
			where: {
				type: "TASK",
				id: { startsWith: FX_TASK_PREFIX },
				OR: [
					{ completedAt: null },
					{ id: { in: [...desired.keys()] }, meta: autoResolved },
				],
			},
			select: {
				id: true,
				completedAt: true,
				subject: true,
				body: true,
				meta: true,
			},
		});
		let created = 0;
		for (const row of existing) {
			const task = desired.get(row.id);
			desired.delete(row.id);
			if (!task) {
				const quotationId = quotationFxTaskQuotationId(row.id, row.meta);
				if (quotationId)
					await tx.activity.updateMany({
						where: { id: row.id, completedAt: null },
						data: {
							completedAt: now,
							meta: {
								reminder: "quotation-fx",
								quotationId,
								autoResolved: true,
							},
						},
					});
			} else if (row.completedAt) {
				const reopened = await tx.activity.updateMany({
					where: {
						id: row.id,
						completedAt: row.completedAt,
						meta: autoResolved,
					},
					data: {
						completedAt: null,
						dueAt: task.dueAt,
						subject: task.subject,
						body: task.body,
						meta: task.meta,
					},
				});
				created += reopened.count;
			} else if (row.subject !== task.subject || row.body !== task.body)
				await tx.activity.updateMany({
					where: { id: row.id, completedAt: null },
					data: { subject: task.subject, body: task.body },
				});
		}
		if (desired.size) {
			const inserted = await tx.activity.createMany({
				data: [...desired.values()],
				skipDuplicates: true,
			});
			created += inserted.count;
		}
		return { created };
	}

	private async readableTasks(tx: Prisma.TransactionClient, tasks: FxTask[]) {
		const byOwner = new Map<string, FxTask[]>();
		for (const task of tasks) {
			const ownerTasks = byOwner.get(task.createdById) ?? [];
			ownerTasks.push(task);
			byOwner.set(task.createdById, ownerTasks);
		}
		const access = new AccessService(tx as Db);
		const visible: FxTask[] = [];
		for (const [ownerId, ownerTasks] of byOwner) {
			const context = await access
				.requestContext(ownerId, "quotations.detail", false)
				.catch((error: unknown) => {
					if (error instanceof ForbiddenException) return null;
					throw error;
				});
			const scope = context?.scopes.Quotation as
				| Prisma.QuotationWhereInput
				| undefined;
			if (!scope) continue;
			const rows = await tx.quotation.findMany({
				where: {
					id: { in: ownerTasks.map((task) => task.meta.quotationId) },
					AND: scope,
				},
				select: { id: true },
			});
			const allowed = new Set(rows.map((row) => row.id));
			visible.push(
				...ownerTasks.filter((task) => allowed.has(task.meta.quotationId)),
			);
		}
		return visible;
	}
}

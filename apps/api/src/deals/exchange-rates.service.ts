import { type Db, Prisma } from "@crm/db";
import { isTransactionWriteConflict } from "@crm/db/transaction-conflict";
import {
	ConflictException,
	Injectable,
	Logger,
	Optional,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { z } from "zod";
import type { EnvironmentVariables } from "../config/env.validation";
import { requireWorkspaceAdmin, requireWorkspaceRole } from "../crm/access";
import { InjectDatabase } from "../database/database.constants";
import { QuotationFxAlertService } from "../quotations/quotation-fx-alert.service";
import { shanghaiDay } from "../quotations/quotation-rate";
import { paginate } from "../trpc/list-input";
import type {
	orderExchangeRateInput,
	saveExchangeRateInput,
	setExchangeRateAutomationInput,
	setExchangeRateRuleInput,
} from "./exchange-rates.contracts";
import {
	DEFAULT_APPRECIATION_THRESHOLD_PERCENT,
	exchangeRateDay,
	findEffectiveExchangeRate,
	ORDER_EXCHANGE_RATE_RULE_ID,
	readOrderExchangeRateRule,
	resolveOrderExchangeRate,
} from "./order-exchange-rate";

const pageSize = 20;
const rateAction = "orderExchangeRate.save";
const ruleAction = "orderExchangeRate.rule";
const automationAction = "orderExchangeRate.automation";
const auditValue = z.union([
	z.object({
		currency: z.string(),
		effectiveDate: z.string(),
		rate: z.string(),
		version: z.number(),
	}),
	z.object({ enabled: z.boolean(), version: z.number() }),
	z.object({
		autoSyncEnabled: z.boolean(),
		appreciationThresholdPercent: z.string(),
		version: z.number(),
	}),
]);

const automationSelect = {
	autoSyncEnabled: true,
	appreciationThresholdPercent: true,
	version: true,
} as const;
const defaultAutomation = {
	autoSyncEnabled: true,
	appreciationThresholdPercent: DEFAULT_APPRECIATION_THRESHOLD_PERCENT,
	version: 0,
};
function automationSnapshot(
	row: {
		autoSyncEnabled: boolean;
		appreciationThresholdPercent: Prisma.Decimal;
		version: number;
	} | null,
) {
	return row
		? {
				...row,
				appreciationThresholdPercent:
					row.appreciationThresholdPercent.toString(),
			}
		: defaultAutomation;
}

function rateSnapshot(row: {
	currency: string;
	effectiveDate: Date;
	rate: Prisma.Decimal;
	version: number;
}) {
	return {
		currency: row.currency,
		effectiveDate: exchangeRateDay(row.effectiveDate),
		rate: row.rate.toFixed(4),
		version: row.version,
	};
}

@Injectable()
export class ExchangeRatesService {
	private readonly logger = new Logger(ExchangeRatesService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		@Optional()
		private readonly config?: ConfigService<EnvironmentVariables, true>,
		@Optional() private readonly alerts?: QuotationFxAlertService,
	) {}

	async list(userId: string, page: number) {
		const role = await requireWorkspaceRole(this.db, userId);
		const date = shanghaiDay(new Date());
		const [rows, total, rule, confirmedCurrencies, usd, eur] =
			await Promise.all([
				this.db.orderExchangeRate.findMany({
					...paginate({ page, pageSize }),
					orderBy: [{ effectiveDate: "desc" }, { currency: "asc" }],
					include: { updatedBy: { select: { name: true } } },
				}),
				this.db.orderExchangeRate.count(),
				this.db.orderExchangeRateRule.findUnique({
					where: { id: ORDER_EXCHANGE_RATE_RULE_ID },
					select: { ...automationSelect, enabled: true },
				}),
				this.db.orderExchangeRate.count({
					where: { effectiveDate: new Date(date) },
				}),
				findEffectiveExchangeRate(this.db, "USD", date),
				findEffectiveExchangeRate(this.db, "EUR", date),
			]);
		return {
			rows: rows.map((row) => ({
				...rateSnapshot(row),
				updatedBy: row.updatedBy?.name ?? null,
				updatedAt: row.updatedAt.toISOString(),
				source: row.source,
				sourcePublishedAt: row.sourcePublishedAt?.toISOString() ?? null,
			})),
			total,
			pageSize,
			latest: {
				USD: usd?.rate.toFixed(4) ?? null,
				EUR: eur?.rate.toFixed(4) ?? null,
			},
			rule: { ...automationSnapshot(rule), enabled: rule?.enabled ?? true },
			sync: {
				date,
				confirmedCurrencies,
				autoSyncAvailable:
					this.config?.get("NODE_ENV", { infer: true }) !== "test" &&
					this.config?.get("EXCHANGE_RATE_AUTO_SYNC_ENABLED", {
						infer: true,
					}) !== "false",
			},
			canManage: role === "owner" || role === "admin",
		};
	}

	requireManager(userId: string) {
		return requireWorkspaceAdmin(this.db, userId);
	}

	async history(userId: string, page: number) {
		await requireWorkspaceRole(this.db, userId);
		const where = {
			action: { in: [rateAction, ruleAction, automationAction] },
		};
		const [rows, total] = await Promise.all([
			this.db.accessAudit.findMany({
				...paginate({ page, pageSize }),
				where,
				orderBy: [{ createdAt: "desc" }, { id: "desc" }],
			}),
			this.db.accessAudit.count({ where }),
		]);
		const actors = rows.length
			? await this.db.user.findMany({
					where: {
						id: { in: [...new Set(rows.map(({ actorId }) => actorId))] },
					},
					select: { id: true, name: true },
				})
			: [];
		const names = new Map(actors.map(({ id, name }) => [id, name]));
		return {
			rows: rows.map((row) => ({
				id: row.id,
				actor: names.get(row.actorId) ?? null,
				createdAt: row.createdAt.toISOString(),
				operation:
					row.action === automationAction
						? ("automation" as const)
						: row.action === ruleAction
							? ("rule" as const)
							: row.before === null
								? ("create" as const)
								: ("update" as const),
				before: auditValue.safeParse(row.before).data ?? null,
				after: auditValue.safeParse(row.after).data ?? null,
			})),
			total,
			pageSize,
		};
	}

	async preview(userId: string, input: z.infer<typeof orderExchangeRateInput>) {
		await requireWorkspaceRole(this.db, userId);
		return resolveOrderExchangeRate(
			this.db,
			input.currency,
			new Date(input.orderDate ?? shanghaiDay(new Date())),
		);
	}

	async save(userId: string, input: z.infer<typeof saveExchangeRateInput>) {
		const { currency, version } = input;
		const effectiveDate = new Date(input.effectiveDate);
		const rate = new Prisma.Decimal(input.rate);
		const where = { currency_effectiveDate: { currency, effectiveDate } };
		const snapshot = await this.write(userId, async (tx) => {
			const current = await tx.orderExchangeRate.findUnique({ where });
			if ((current?.version ?? 0) !== version)
				throw new ConflictException(
					version === 0 ? "此币种和生效日已有汇率" : "汇率已变更，请刷新后重试",
				);
			if (current?.source === "MANUAL" && current.rate.equals(rate))
				return rateSnapshot(current);
			const row = current
				? await tx.orderExchangeRate.update({
						where: { ...where, version },
						data: {
							rate,
							source: "MANUAL",
							sourcePublishedAt: null,
							updatedById: userId,
							version: { increment: 1 },
						},
					})
				: await tx.orderExchangeRate.create({
						data: { currency, effectiveDate, rate, updatedById: userId },
					});
			const after = rateSnapshot(row);
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: rateAction,
					targetId: `${currency}:${input.effectiveDate}`,
					before: current ? rateSnapshot(current) : Prisma.DbNull,
					after,
				},
			});
			return after;
		});
		await this.scanAlerts();
		return snapshot;
	}

	async setAutomation(
		userId: string,
		input: z.infer<typeof setExchangeRateAutomationInput>,
	) {
		const { autoSyncEnabled, appreciationThresholdPercent, version } = input;
		const threshold = new Prisma.Decimal(appreciationThresholdPercent);
		const id = ORDER_EXCHANGE_RATE_RULE_ID;
		const snapshot = await this.write(userId, async (tx) => {
			const before = automationSnapshot(
				await tx.orderExchangeRateRule.findUnique({
					where: { id },
					select: automationSelect,
				}),
			);
			if (before.version !== version)
				throw new ConflictException("汇率设置已变更，请刷新后重试");
			if (
				before.autoSyncEnabled === autoSyncEnabled &&
				threshold.equals(before.appreciationThresholdPercent)
			)
				return before;
			const data = { autoSyncEnabled, appreciationThresholdPercent: threshold };
			const row =
				version === 0
					? await tx.orderExchangeRateRule.create({
							data: { id, ...data },
							select: automationSelect,
						})
					: await tx.orderExchangeRateRule.update({
							where: { id, version },
							data: { ...data, version: { increment: 1 } },
							select: automationSelect,
						});
			const after = automationSnapshot(row);
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: automationAction,
					targetId: id,
					before,
					after,
				},
			});
			return after;
		});
		await this.scanAlerts();
		return snapshot;
	}

	setRule(
		userId: string,
		{ enabled, version }: z.infer<typeof setExchangeRateRuleInput>,
	) {
		return this.write(userId, async (tx) => {
			const before = await readOrderExchangeRateRule(tx);
			if (before.version !== version)
				throw new ConflictException("取值规则已变更，请刷新后重试");
			if (before.enabled === enabled) return before;
			const id = ORDER_EXCHANGE_RATE_RULE_ID;
			const select = { enabled: true, version: true } as const;
			const after =
				version === 0
					? await tx.orderExchangeRateRule.create({
							data: { id, enabled },
							select,
						})
					: await tx.orderExchangeRateRule.update({
							where: { id, version },
							data: { enabled, version: { increment: 1 } },
							select,
						});
			await tx.accessAudit.create({
				data: {
					actorId: userId,
					action: ruleAction,
					targetId: id,
					before,
					after,
				},
			});
			return after;
		});
	}

	private async scanAlerts() {
		try {
			await this.alerts?.scan();
		} catch {
			this.logger.warn("Quotation appreciation alert scan failed");
		}
	}

	private async write<T>(
		userId: string,
		action: (tx: Prisma.TransactionClient) => Promise<T>,
	) {
		try {
			return await this.db.$transaction(
				async (tx) => {
					await requireWorkspaceAdmin(tx, userId);
					return action(tx);
				},
				{ isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
			);
		} catch (error) {
			if (
				isTransactionWriteConflict(error) ||
				(error instanceof Prisma.PrismaClientKnownRequestError &&
					["P2002", "P2025"].includes(error.code))
			)
				throw new ConflictException("汇率设置已变更，请刷新后重试");
			throw error;
		}
	}
}

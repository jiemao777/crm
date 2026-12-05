import type { Db } from "@crm/db";
import {
	Injectable,
	Logger,
	type OnApplicationBootstrap,
	type OnApplicationShutdown,
	ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { withAccess } from "../access/access-context";
import type { EnvironmentVariables } from "../config/env.validation";
import { InjectDatabase } from "../database/database.constants";
import { QuotationFxAlertService } from "../quotations/quotation-fx-alert.service";
import {
	BOC_SPOT_BUY_SOURCE,
	BOC_SPOT_BUY_URL,
	exchangeRateShanghaiTime,
	parseBocSpotBuyingRates,
} from "./boc-spot-buying";
import { ORDER_EXCHANGE_RATE_RULE_ID } from "./order-exchange-rate";

const RETRY_INTERVAL_MS = 30 * 60_000;
const FETCH_TIMEOUT_MS = 15_000;
const START_HOUR = 10;
const MINIMUM_RATE_COUNT = 3;

@Injectable()
export class ExchangeRateSyncService {
	private readonly logger = new Logger(ExchangeRateSyncService.name);

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly alerts: QuotationFxAlertService,
	) {}

	async syncToday(now = new Date(), notify = true) {
		const { date } = exchangeRateShanghaiTime(now);
		try {
			const response = await fetch(BOC_SPOT_BUY_URL, {
				cache: "no-store",
				redirect: "error",
				signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
			});
			if (!response.ok)
				throw new Error(`Bank of China returned HTTP ${response.status}`);
			const rates = parseBocSpotBuyingRates(await response.text(), date);
			if (!rates.length)
				return {
					date,
					inserted: 0,
					available: 0,
					status: "unpublished" as const,
				};
			if (
				rates.length < MINIMUM_RATE_COUNT ||
				!rates.some(({ currency }) => currency === "USD")
			)
				throw new Error("Bank of China spot buying rate table is incomplete");

			const { count } = await withAccess(null, () =>
				this.db.orderExchangeRate.createMany({
					data: rates.map(({ currency, rate, publishedAt }) => ({
						currency,
						effectiveDate: new Date(date),
						rate,
						source: BOC_SPOT_BUY_SOURCE,
						sourcePublishedAt: publishedAt,
					})),
					skipDuplicates: true,
				}),
			);
			if (notify) void this.scanAlerts(now);
			return {
				date,
				inserted: count,
				available: rates.length,
				status: "synced" as const,
			};
		} catch (error) {
			this.logger.warn(
				error instanceof Error ? error.message : "Rate sync failed",
			);
			throw new ServiceUnavailableException(
				"暂时无法同步中国银行现汇买入价，请重试或手动录入汇率。",
			);
		}
	}

	async scanAlerts(now: Date) {
		try {
			await this.alerts.scan(now);
		} catch {
			this.logger.warn("Quotation exchange rate alert scan failed");
		}
	}
}

@Injectable()
export class ExchangeRateSyncScheduler
	implements OnApplicationBootstrap, OnApplicationShutdown
{
	private readonly logger = new Logger(ExchangeRateSyncScheduler.name);
	private timer: ReturnType<typeof setInterval> | null = null;
	private running: Promise<void> | null = null;
	private completedDate: string | null = null;

	constructor(
		@InjectDatabase() private readonly db: Db,
		private readonly sync: ExchangeRateSyncService,
		private readonly config: ConfigService<EnvironmentVariables, true>,
	) {}

	onApplicationBootstrap() {
		const environment = this.config.get("NODE_ENV", { infer: true });
		const explicit = this.config.get("EXCHANGE_RATE_AUTO_SYNC_ENABLED", {
			infer: true,
		});
		if (
			environment === "test" ||
			(environment !== "production" &&
				environment !== "development" &&
				explicit !== "true")
		)
			return;
		this.timer = setInterval(() => this.schedule(), RETRY_INTERVAL_MS);
		this.timer.unref();
		this.schedule();
	}

	async onApplicationShutdown() {
		if (this.timer) clearInterval(this.timer);
		await this.running;
	}

	private schedule() {
		if (this.running) return;
		this.running = this.runDue().finally(() => {
			this.running = null;
		});
	}

	async runDue(now = new Date()) {
		const { date, hour } = exchangeRateShanghaiTime(now);
		if (hour < START_HOUR) return;
		try {
			if (
				this.completedDate !== date &&
				this.config.get("EXCHANGE_RATE_AUTO_SYNC_ENABLED", { infer: true }) !==
					"false"
			) {
				const rule = await this.db.orderExchangeRateRule.findUnique({
					where: { id: ORDER_EXCHANGE_RATE_RULE_ID },
					select: { autoSyncEnabled: true },
				});
				if (rule?.autoSyncEnabled !== false) {
					const existing = await this.db.orderExchangeRate.findFirst({
						where: {
							effectiveDate: new Date(date),
							source: BOC_SPOT_BUY_SOURCE,
						},
						select: { currency: true },
					});
					if (
						existing ||
						(await this.sync.syncToday(now, false)).status === "synced"
					)
						this.completedDate = date;
				}
			}
		} catch {
			this.logger.warn("Daily exchange rate sync will retry");
		}
		await this.sync.scanAlerts(now);
	}
}

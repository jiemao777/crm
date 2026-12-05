import { Inject } from "@nestjs/common";
import {
	Ctx,
	Input,
	Mutation,
	Query,
	Router,
	UseMiddlewares,
} from "nestjs-trpc";
import type { z } from "zod";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import { ExchangeRateSyncService } from "./exchange-rate-sync.service";
import {
	exchangeRatePageInput,
	orderExchangeRateInput,
	saveExchangeRateInput,
	setExchangeRateAutomationInput,
	setExchangeRateRuleInput,
} from "./exchange-rates.contracts";
import { ExchangeRatesService } from "./exchange-rates.service";

@Router({ alias: "exchangeRates" })
@UseMiddlewares(AuthMiddleware)
export class ExchangeRatesRouter {
	constructor(
		@Inject(ExchangeRatesService) private readonly rates: ExchangeRatesService,
		@Inject(ExchangeRateSyncService)
		private readonly sync: ExchangeRateSyncService,
	) {}

	@Query({ input: exchangeRatePageInput })
	list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof exchangeRatePageInput>,
	) {
		return this.rates.list(ctx.user.id, input.page);
	}

	@Query({ input: exchangeRatePageInput })
	history(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof exchangeRatePageInput>,
	) {
		return this.rates.history(ctx.user.id, input.page);
	}

	@Query({ input: orderExchangeRateInput })
	orderDefault(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof orderExchangeRateInput>,
	) {
		return this.rates.preview(ctx.user.id, input);
	}

	@Mutation({ input: saveExchangeRateInput })
	saveRate(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof saveExchangeRateInput>,
	) {
		return this.rates.save(ctx.user.id, input);
	}

	@Mutation({ input: setExchangeRateRuleInput })
	setRule(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof setExchangeRateRuleInput>,
	) {
		return this.rates.setRule(ctx.user.id, input);
	}

	@Mutation({ input: setExchangeRateAutomationInput })
	setAutomation(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof setExchangeRateAutomationInput>,
	) {
		return this.rates.setAutomation(ctx.user.id, input);
	}

	@Mutation()
	async syncToday(@Ctx() ctx: AuthedTrpcContext) {
		await this.rates.requireManager(ctx.user.id);
		return this.sync.syncToday();
	}
}

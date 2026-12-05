import { Inject } from "@nestjs/common";
import { Ctx, Input, Query, Router, UseMiddlewares } from "nestjs-trpc";
import type { z } from "zod";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import {
	payablesInput,
	profitInput,
	receivablesInput,
} from "./finance.contracts";
import { FinanceService } from "./finance.service";

@Router({ alias: "finance" })
@UseMiddlewares(AuthMiddleware)
export class FinanceRouter {
	constructor(
		@Inject(FinanceService) private readonly finance: FinanceService,
	) {}

	@Query({ input: receivablesInput })
	receivables(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof receivablesInput>,
	) {
		return this.finance.receivables(ctx.user.id, input);
	}

	@Query({ input: payablesInput })
	payables(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof payablesInput>,
	) {
		return this.finance.payables(ctx.user.id, input);
	}

	@Query({ input: profitInput })
	profit(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof profitInput>,
	) {
		return this.finance.profit(ctx.user.id, input);
	}
}

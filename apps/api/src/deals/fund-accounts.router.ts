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
import {
	fundAccountListInput,
	fundAccountSaveInput,
} from "./fund-accounts.contracts";
import { FundAccountsService } from "./fund-accounts.service";

@Router({ alias: "fundAccounts" })
@UseMiddlewares(AuthMiddleware)
export class FundAccountsRouter {
	constructor(
		@Inject(FundAccountsService) private readonly accounts: FundAccountsService,
	) {}

	@Query({ input: fundAccountListInput })
	list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof fundAccountListInput>,
	) {
		return this.accounts.list(ctx.user.id, input.page);
	}

	@Query()
	options(@Ctx() ctx: AuthedTrpcContext) {
		return this.accounts.options(ctx.user.id);
	}

	@Mutation({ input: fundAccountSaveInput })
	save(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof fundAccountSaveInput>,
	) {
		return this.accounts.save(ctx.user.id, input);
	}
}

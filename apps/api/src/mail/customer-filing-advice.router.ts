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
	adviceAcceptInput,
	adviceListInput,
	advicePreferenceInput,
	adviceRejectInput,
} from "./customer-filing-advice.contracts";
import { CustomerFilingAdviceService } from "./customer-filing-advice.service";

@Router({ alias: "customerFilingAdvice" })
@UseMiddlewares(AuthMiddleware)
export class CustomerFilingAdviceRouter {
	constructor(
		@Inject(CustomerFilingAdviceService)
		private readonly service: CustomerFilingAdviceService,
	) {}
	@Query() owners(@Ctx() ctx: AuthedTrpcContext) {
		return this.service.owners(ctx.user.id);
	}
	@Query({ input: adviceListInput }) list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof adviceListInput>,
	) {
		return this.service.list(ctx.user.id, input);
	}
	@Mutation({ input: adviceRejectInput }) reject(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof adviceRejectInput>,
	) {
		return this.service.reject(ctx.user.id, input);
	}
	@Mutation({ input: adviceAcceptInput }) accept(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof adviceAcceptInput>,
	) {
		return this.service.accept(ctx.user.id, input);
	}
	@Query() preferences(@Ctx() ctx: AuthedTrpcContext) {
		return this.service.preferences(ctx.user.id);
	}
	@Mutation({ input: advicePreferenceInput }) savePreferences(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof advicePreferenceInput>,
	) {
		return this.service.savePreferences(ctx.user.id, input);
	}
}

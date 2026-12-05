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
	deleteOrderStatusInput,
	saveOrderStatusInput,
	setOrderTransitionInput,
} from "./sales-order-settings.contracts";
import { SalesOrderSettingsService } from "./sales-order-settings.service";

@Router({ alias: "salesOrderSettings" })
@UseMiddlewares(AuthMiddleware)
export class SalesOrderSettingsRouter {
	constructor(
		@Inject(SalesOrderSettingsService)
		private readonly settings: SalesOrderSettingsService,
	) {}

	@Query()
	get(@Ctx() ctx: AuthedTrpcContext) {
		return this.settings.get(ctx.user.id);
	}

	@Mutation({ input: saveOrderStatusInput })
	saveStatus(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof saveOrderStatusInput>,
	) {
		return this.settings.save(ctx.user.id, input);
	}

	@Mutation({ input: deleteOrderStatusInput })
	deleteStatus(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof deleteOrderStatusInput>,
	) {
		return this.settings.remove(ctx.user.id, input);
	}

	@Mutation({ input: setOrderTransitionInput })
	setTransition(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof setOrderTransitionInput>,
	) {
		return this.settings.setTransition(ctx.user.id, input);
	}
}

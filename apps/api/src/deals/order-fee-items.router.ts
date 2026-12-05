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
import { OrderFeeItemsService } from "./order-fee-items.service";
import {
	orderFeeItemListInput,
	orderFeeItemSaveInput,
} from "./order-fees.contracts";

@Router({ alias: "orderFeeItems" })
@UseMiddlewares(AuthMiddleware)
export class OrderFeeItemsRouter {
	constructor(
		@Inject(OrderFeeItemsService) private readonly fees: OrderFeeItemsService,
	) {}

	@Query({ input: orderFeeItemListInput })
	list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof orderFeeItemListInput>,
	) {
		return this.fees.list(ctx.user.id, input.page);
	}

	@Query()
	options(@Ctx() ctx: AuthedTrpcContext) {
		return this.fees.options(ctx.user.id);
	}

	@Mutation({ input: orderFeeItemSaveInput })
	save(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof orderFeeItemSaveInput>,
	) {
		return this.fees.save(ctx.user.id, input);
	}
}

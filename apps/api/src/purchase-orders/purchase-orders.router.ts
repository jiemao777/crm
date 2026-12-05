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
	purchaseOrderDetailInput,
	purchaseOrderListInput,
	purchaseOrderOptionsInput,
	purchaseOrderSaveInput,
	purchaseOrderSubmitInput,
	purchaseOrderTransitionInput,
} from "./purchase-orders.contracts";
import { PurchaseOrdersService } from "./purchase-orders.service";

@Router({ alias: "purchaseOrders" })
@UseMiddlewares(AuthMiddleware)
export class PurchaseOrdersRouter {
	constructor(
		@Inject(PurchaseOrdersService)
		private readonly orders: PurchaseOrdersService,
	) {}

	@Query({ input: purchaseOrderListInput })
	list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof purchaseOrderListInput>,
	) {
		return this.orders.list(ctx.user.id, input);
	}

	@Query({ input: purchaseOrderDetailInput })
	detail(@Ctx() ctx: AuthedTrpcContext, @Input("id") id: string) {
		return this.orders.detail(ctx.user.id, id);
	}

	@Query({ input: purchaseOrderOptionsInput })
	options(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof purchaseOrderOptionsInput>,
	) {
		return this.orders.options(ctx.user.id, input);
	}

	@Mutation({ input: purchaseOrderSaveInput })
	save(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof purchaseOrderSaveInput>,
	) {
		return this.orders.save(ctx.user.id, input);
	}

	@Mutation({ input: purchaseOrderSubmitInput })
	submit(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof purchaseOrderSubmitInput>,
	) {
		return this.orders.submit(ctx.user.id, input);
	}

	@Mutation({ input: purchaseOrderTransitionInput })
	transition(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof purchaseOrderTransitionInput>,
	) {
		return this.orders.transition(ctx.user.id, input);
	}
}

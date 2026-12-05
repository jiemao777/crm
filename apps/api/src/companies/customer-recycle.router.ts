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
	customerRecycleListInput,
	customerRecyclePrepareInput,
	customerRecycleRestoreManyInput,
	customerRecycleTransitionInput,
} from "./customer-recycle.contracts";
import { CustomerRecycleService } from "./customer-recycle.service";

@Router({ alias: "customerRecycle" })
@UseMiddlewares(AuthMiddleware)
export class CustomerRecycleRouter {
	constructor(
		@Inject(CustomerRecycleService)
		private readonly service: CustomerRecycleService,
	) {}

	@Query({ input: customerRecycleListInput })
	list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerRecycleListInput>,
	) {
		return this.service.list(ctx.user.id, input);
	}

	@Query({ input: customerRecyclePrepareInput })
	deletionImpact(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerRecyclePrepareInput>,
	) {
		return this.service.deletionImpact(ctx.user.id, input);
	}

	@Query({ input: customerRecyclePrepareInput })
	prepare(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerRecyclePrepareInput>,
	) {
		return this.service.prepare(ctx.user.id, input);
	}

	@Mutation({ input: customerRecycleTransitionInput })
	recycle(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerRecycleTransitionInput>,
	) {
		return this.service.transition(ctx.user.id, "RECYCLE", input);
	}

	@Mutation({ input: customerRecycleTransitionInput })
	restore(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerRecycleTransitionInput>,
	) {
		return this.service.transition(ctx.user.id, "RESTORE", input);
	}

	@Mutation({ input: customerRecycleRestoreManyInput })
	restoreMany(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerRecycleRestoreManyInput>,
	) {
		return this.service.restoreMany(ctx.user.id, input);
	}
}

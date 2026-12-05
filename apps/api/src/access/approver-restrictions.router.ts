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
	approverRestrictionRemoveInput,
	approverRestrictionSaveInput,
} from "./approver-restrictions.contracts";
import { ApproverRestrictionsService } from "./approver-restrictions.service";

@Router({ alias: "approverRestrictions" })
@UseMiddlewares(AuthMiddleware)
export class ApproverRestrictionsRouter {
	constructor(
		@Inject(ApproverRestrictionsService)
		private readonly restrictions: ApproverRestrictionsService,
	) {}

	@Query()
	list(@Ctx() ctx: AuthedTrpcContext) {
		return this.restrictions.list(ctx.user.id);
	}

	@Mutation({ input: approverRestrictionSaveInput })
	save(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof approverRestrictionSaveInput>,
	) {
		return this.restrictions.save(ctx.user.id, input);
	}

	@Mutation({ input: approverRestrictionRemoveInput })
	remove(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof approverRestrictionRemoveInput>,
	) {
		return this.restrictions.remove(ctx.user.id, input);
	}
}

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
import { customerMatchingSaveInput } from "./customer-matching.contracts";
import { CustomerMatchingService } from "./customer-matching.service";

@Router({ alias: "customerMatching" })
@UseMiddlewares(AuthMiddleware)
export class CustomerMatchingRouter {
	constructor(
		@Inject(CustomerMatchingService)
		private readonly service: CustomerMatchingService,
	) {}

	@Query()
	settings(@Ctx() ctx: AuthedTrpcContext) {
		return this.service.read(ctx.user.id);
	}

	@Query()
	catalog(@Ctx() ctx: AuthedTrpcContext) {
		return this.service.catalog(ctx.user.id);
	}

	@Mutation({ input: customerMatchingSaveInput })
	save(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof customerMatchingSaveInput>,
	) {
		return this.service.save(ctx.user.id, input);
	}
}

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
	CustomerResourceSharingService,
	customerResourceRevokeInput,
	customerResourceShareListInput,
} from "./customer-resource-sharing.service";

@Router({ alias: "customerSharing" })
@UseMiddlewares(AuthMiddleware)
export class CustomerResourceSharingRouter {
	constructor(
		@Inject(CustomerResourceSharingService)
		private readonly sharing: CustomerResourceSharingService,
	) {}

	@Query({ input: customerResourceShareListInput })
	list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerResourceShareListInput>,
	) {
		return this.sharing.list(ctx.user.id, input);
	}

	@Mutation({ input: customerResourceRevokeInput })
	revoke(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerResourceRevokeInput>,
	) {
		return this.sharing.revoke(ctx.user.id, input);
	}
}

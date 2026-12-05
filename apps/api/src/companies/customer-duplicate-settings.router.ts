import { customerDuplicatePolicy } from "@crm/db/customer-duplicate-policy";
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
import { CustomerDuplicateSettingsService } from "./customer-duplicate-settings.service";

@Router({ alias: "customerDuplicate" })
@UseMiddlewares(AuthMiddleware)
export class CustomerDuplicateSettingsRouter {
	constructor(
		@Inject(CustomerDuplicateSettingsService)
		private readonly service: CustomerDuplicateSettingsService,
	) {}

	@Query()
	settings(@Ctx() ctx: AuthedTrpcContext) {
		return this.service.read(ctx.user.id);
	}

	@Mutation({ input: customerDuplicatePolicy })
	save(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof customerDuplicatePolicy>,
	) {
		return this.service.save(ctx.user.id, input);
	}
}

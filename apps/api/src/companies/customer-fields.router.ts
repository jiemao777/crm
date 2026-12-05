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
	customerFieldDeleteInput,
	customerFieldGridInput,
	customerFieldListInput,
	customerFieldSaveInput,
	customerFieldValuesInput,
	customerFieldValuesLookupInput,
} from "./customer-fields.contracts";
import { CustomerFieldsService } from "./customer-fields.service";

@Router({ alias: "customerFields" })
@UseMiddlewares(AuthMiddleware)
export class CustomerFieldsRouter {
	constructor(
		@Inject(CustomerFieldsService)
		private readonly fields: CustomerFieldsService,
	) {}

	@Query({ input: customerFieldListInput })
	async list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof customerFieldListInput>,
	) {
		return this.fields.list(ctx.user.id, input);
	}

	@Query()
	createOptions(@Ctx() ctx: AuthedTrpcContext) {
		return this.fields.createOptions(ctx.user.id);
	}

	@Mutation({ input: customerFieldSaveInput })
	async save(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof customerFieldSaveInput>,
	) {
		return this.fields.save(ctx.user.id, input);
	}

	@Query({ input: customerFieldGridInput })
	async grid(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof customerFieldGridInput>,
	) {
		return this.fields.grid(ctx.user.id, input);
	}

	@Query({ input: customerFieldValuesLookupInput })
	async values(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof customerFieldValuesLookupInput>,
	) {
		return this.fields.values(ctx.user.id, input);
	}

	@Mutation({ input: customerFieldValuesInput })
	async setValues(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof customerFieldValuesInput>,
	) {
		return this.fields.setValues(ctx.user.id, input);
	}

	@Mutation({ input: customerFieldDeleteInput })
	async delete(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.input<typeof customerFieldDeleteInput>,
	) {
		return this.fields.delete(ctx.user.id, input);
	}
}

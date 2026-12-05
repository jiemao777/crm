import { Inject } from "@nestjs/common";
import { Ctx, Input, Query, Router, UseMiddlewares } from "nestjs-trpc";
import type { z } from "zod";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import {
	type AccessQueryInput,
	accessQueryInput,
	accessQueryMembersInput,
	accessQueryOptions,
	accessQueryOutput,
	accessQueryRecordsInput,
} from "./access-query.contracts";
import { AccessQueryService } from "./access-query.service";

@Router({ alias: "accessQuery" })
@UseMiddlewares(AuthMiddleware)
export class AccessQueryRouter {
	constructor(
		@Inject(AccessQueryService) private readonly query: AccessQueryService,
	) {}

	@Query({ input: accessQueryMembersInput, output: accessQueryOptions })
	members(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessQueryMembersInput>,
	) {
		return this.query.members(ctx.user.id, input.q);
	}

	@Query({ input: accessQueryRecordsInput, output: accessQueryOptions })
	records(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof accessQueryRecordsInput>,
	) {
		return this.query.records(ctx.user.id, input.object, input.q);
	}

	@Query({ input: accessQueryInput, output: accessQueryOutput })
	check(@Ctx() ctx: AuthedTrpcContext, @Input() input: AccessQueryInput) {
		return this.query.check(ctx.user.id, input);
	}
}

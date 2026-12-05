import { Inject } from "@nestjs/common";
import {
	Ctx,
	Input,
	Mutation,
	Query,
	Router,
	UseMiddlewares,
} from "nestjs-trpc";
import { z } from "zod";
import type { AuthedTrpcContext } from "../trpc/context.types";
import { AuthMiddleware } from "../trpc/middlewares/auth.middleware";
import { customerMailTipsInput } from "./customer-mail-tips";
import { CustomerMailTrailService } from "./customer-mail-trail.service";

const identity = z.object({ companyId: z.string().min(1) });
const listInput = identity.extend({
	page: z.number().int().min(1).default(1),
	pageSize: z.number().int().min(1).max(100).default(30),
});
@Router({ alias: "customerMailTrail" })
@UseMiddlewares(AuthMiddleware)
export class CustomerMailTrailRouter {
	constructor(
		@Inject(CustomerMailTrailService)
		private readonly service: CustomerMailTrailService,
	) {}
	@Query({ input: customerMailTipsInput }) tips(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerMailTipsInput>,
	) {
		return this.service.tips(input.companyId, ctx.user.id, input.cursor);
	}
	@Query({ input: customerMailTipsInput }) unopenedTips(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof customerMailTipsInput>,
	) {
		return this.service.unopenedTips(
			input.companyId,
			ctx.user.id,
			input.cursor,
		);
	}
	@Query({ input: identity }) status(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof identity>,
	) {
		return this.service.status(input.companyId, ctx.user.id);
	}
	@Mutation({ input: identity }) rebuild(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() input: z.infer<typeof identity>,
	) {
		return this.service.rebuild(input.companyId, ctx.user.id);
	}
	@Query({ input: listInput }) list(
		@Ctx() ctx: AuthedTrpcContext,
		@Input() raw: z.input<typeof listInput>,
	) {
		const input = listInput.parse(raw);
		return this.service.list(
			input.companyId,
			ctx.user.id,
			input.page,
			input.pageSize,
		);
	}
}
